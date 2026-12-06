import {createCard, cardCss} from "./card.mjs";
import {main} from "./runtime.mjs";
import {colors} from "./colors.mjs";
import { spawn } from "node:child_process";
import {
  mkdtemp,
  readFile,
  writeFile,
  rm,
  rename,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import cdp from "../../scripts/cdp.cjs";

const fail = (code, message) => Object.assign(new Error(message), { code });
const args = process.argv.slice(2);

async function worker() {
  const [inputPath, font, profile, stage] = args.slice(1);
  const input = JSON.parse(await readFile(inputPath, "utf8"));
  const { card, relationLabel } = input ?? {};
  if (
    !card ||
    ![card.name, card.kind, card.implementation, relationLabel].every(
      (x) => typeof x === "string" && x.length > 0 && x.length <= 4000,
    ) ||
    !Array.isArray(card.description) ||
    !card.description.length ||
    card.description.length > 100 ||
    !card.description.every(
      (x) => typeof x === "string" && x.length > 0 && x.length <= 4000,
    )
  )
    throw fail(
      "INVALID_INPUT",
      "입력 카드와 관계 라벨의 형식이 올바르지 않습니다.",
    );
  const chrome = spawn(
    process.env.CHROME_PATH || cdp.findChrome() ||
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    [
      "--headless=new",
      "--disable-gpu",
      "--force-device-scale-factor=2",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let browser;
  try {
    const endpoint = await new Promise((ok, bad) => {
      let stderr = "";
      chrome.stderr.on("data", (chunk) => {
        stderr += chunk;
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) ok(match[1]);
      });
      chrome.once("error", bad);
      chrome.once("exit", (code) =>
        bad(fail("BROWSER_FAILED", `Chrome이 시작되지 않았습니다 (${code}).`)),
      );
    });
    browser = await cdp.connect(endpoint);
    const page = await browser.newPage();
    await page.setViewport({ width: 800, height: 600, deviceScaleFactor: 2 });
    await page.setContent("<!doctype html><html><body></body></html>");
    const result = await page.evaluate(
      async ({ input, font, css, factorySource, colors }) => {
        const ns = "http://www.w3.org/2000/svg",
          html = "http://www.w3.org/1999/xhtml";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("xmlns", ns);
        svg.setAttribute("width", "280");
        svg.setAttribute("class", colors.root);
        const foreign = (id, y) => {
          const x = document.createElementNS(ns, "foreignObject");
          x.setAttribute("id", id);
          x.setAttribute("x", "0");
          x.setAttribute("y", String(y));
          x.setAttribute("width", "280");
          x.setAttribute("height", "10000");
          svg.append(x);
          return x;
        };
        const cardFo = foreign("card-box", 0),
          labelFo = foreign("label-box", 0);
        const container = document.createElementNS(html, "div");
        container.setAttribute("xmlns", html);
        cardFo.append(container);
        const style = document.createElementNS(html, "style");
        style.textContent = colors.style + css + ` .label{width:280px;font-size:15px;font-weight:550;line-height:1.45;color:${colors.C.ink};word-break:keep-all;overflow-wrap:anywhere}`;
        container.append(style);
        const factory = (0, eval)(`(${factorySource})`);
        const div = factory(document, { ...input.card, inside: 'inside', responsibility: input.card.description, implementation: [input.card.implementation] }, font);
        container.append(div);
        function add(parent, tag, cls, text) {
          const el = document.createElementNS(html, tag);
          el.className = cls;
          el.textContent = text;
          parent.append(el);
          return el;
        }
        const lc = document.createElementNS(html, "div");
        lc.setAttribute("xmlns", html);
        labelFo.append(lc);
        const ls = style.cloneNode(true);
        lc.append(ls);
        const label = add(lc, "div", "label", input.relationLabel);
        label.style.fontFamily = JSON.stringify(font);
        document.body.append(svg);
        await document.fonts.ready;
        const height = Math.ceil(div.getBoundingClientRect().height);
        const labelHeight = Math.ceil(label.getBoundingClientRect().height);
        cardFo.setAttribute("height", String(height));
        labelFo.setAttribute("y", String(height + 24));
        labelFo.setAttribute("height", String(labelHeight));
        svg.setAttribute("height", String(height + 24 + labelHeight));
        svg.setAttribute("viewBox", `0 0 280 ${height + 24 + labelHeight}`);
        return {
          svg: new XMLSerializer().serializeToString(svg),
          height,
          labelHeight,
        };
      },
      { input, font, css: cardCss, factorySource: createCard.toString(), colors },
    );
    async function verifyFont() {
      const session = await page.createCDPSession();
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument", {
        depth: -1,
        pierce: true,
      });
      for (const selector of [
        ".kind",
        "h3",
        ".description",
        ".code",
        ".label",
      ]) {
        const { nodeId } = await session.send("DOM.querySelector", {
          nodeId: root.nodeId,
          selector,
        });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", {
          nodeId,
        });
        if (
          !fonts.length ||
          fonts.some((f) => f.familyName.toLowerCase() !== font.toLowerCase())
        )
          throw fail(
            "FONT_UNAVAILABLE",
            `요청한 글꼴 ${font}을 실제 문구에 사용할 수 없습니다: ${fonts.map((f) => f.familyName).join(", ") || "없음"}`,
          );
      }
      await session.detach();
    }
    await verifyFont();
    await page.goto(
      "data:image/svg+xml;charset=utf-8," + encodeURIComponent(result.svg),
      { waitUntil: "load" },
    );
    await page.evaluate(() => document.fonts.ready);
    await verifyFont();
    const checks = await page.evaluate(
      ({ input, result }) => {
        const card = document.querySelector(".card"),
          label = document.querySelector(".label"),
          cardBox = document.querySelector("#card-box"),
          labelBox = document.querySelector("#label-box");
        const actual = [
          document.querySelector(".kind")?.textContent,
          document.querySelector("h3")?.textContent,
          ...Array.from(
            document.querySelector(".description")?.childNodes || [],
          )
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent),
          document.querySelector(".code")?.textContent,
          label?.textContent,
        ];
        const expected = [
          input.card.kind,
          input.card.name,
          ...input.card.description,
          input.card.implementation,
          input.relationLabel,
        ];
        const fits = (outer, inner) => {
          const a = outer.getBoundingClientRect(),
            b = inner.getBoundingClientRect();
          return (
            b.left >= a.left - 0.1 &&
            b.right <= a.right + 0.1 &&
            b.top >= a.top - 0.1 &&
            b.bottom <= a.bottom + 0.1 &&
            inner.scrollWidth <= inner.clientWidth + 1 &&
            inner.scrollHeight <= inner.clientHeight + 1
          );
        };
        const childrenFit = [...card.querySelectorAll("p,h3")].every((el) =>
          fits(card, el),
        );
        return {
          reopenedSvg: document.documentElement.localName === "svg",
          contentPreserved: JSON.stringify(actual) === JSON.stringify(expected),
          noOverflow:
            fits(cardBox, card) &&
            fits(labelBox, label) &&
            childrenFit &&
            Math.abs(card.getBoundingClientRect().height - result.height) <=
              1 &&
            Math.abs(
              label.getBoundingClientRect().height - result.labelHeight,
            ) <= 1,
          fontVerified: true,
        };
      },
      { input, result },
    );
    if (Object.values(checks).some((x) => !x))
      throw fail(
        "VERIFICATION_FAILED",
        `SVG 재표시 검사에 실패했습니다: ${JSON.stringify(checks)}`,
      );
    await writeFile(stage, result.svg, { flag: "wx" });
    return {
      ok: true,
      measurements: {
        card: { width: 280, height: result.height },
        relationLabel: { width: 280, height: result.labelHeight },
      },
      checks,
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGTERM");
      await new Promise((resolve) => chrome.once("exit", resolve));
    }
  }
}


try {
  const result = args[0] === "--worker" ? await worker() : await main(args, import.meta.filename);
  process.stdout.write(JSON.stringify(result) + "\n");
} catch (error) {
  process.stderr.write(
    JSON.stringify({
      ok: false,
      error: { code: error.code || "EXECUTION_FAILED", message: error.message },
    }) + "\n",
  );
  process.exitCode = 1;
}
