import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
const root = resolve(import.meta.dirname, '../..');
export async function sandbox(work) {
  const dir = await mkdtemp(join(tmpdir(), 'diagram-l1-test-'));
  const temp = join(dir, 'runtime');
  await mkdir(temp);
  try { await work(dir, temp); }
  finally { await rm(dir, { recursive: true, force: true }); }
}

export async function run(input, output, temp, extra = [], env = {}) {
  return await new Promise((done, reject) => {
    const child = spawn(process.execPath, [join(root, 'src/cli.mjs'),
      '--input', input, '--output', output, ...extra], {
      cwd: root, env: { ...process.env, ...env, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => stdout += chunk);
    child.stderr.on('data', chunk => stderr += chunk);
    child.once('error', reject);
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI exceeded 30s')); }, 30000);
    child.once('close', code => { clearTimeout(timer); done({ code, stdout, stderr }); });
  });
}

export function json(result) {
  const text = result.code === 0 ? result.stdout : result.stderr;
  try { return JSON.parse(text.trim()); }
  catch { assert.fail(`Expected CLI JSON: ${text}`); }
}

export async function clean(temp) {
  const ps = execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8' });
  assert.equal(ps.split('\n').filter(line => line.includes(temp)).length, 0, 'Invocation Chrome remains');
  assert.deepEqual(await readdir(temp), [], 'Invocation temporary resources remain');
}

export async function inspect(output, dir) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--force-device-scale-factor=2'],
    userDataDir: join(dir, 'independent-audit'),
    defaultViewport: { width: 1600, height: 1100, deviceScaleFactor: 2 },
  });
  try {
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);   // the values asserted are the light ones
    await page.goto(pathToFileURL(output).href);
    await page.evaluate(() => document.fonts.ready);
    return await page.evaluate(() => {
      const box = e => { const r = e.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; };
      return {
        title: document.querySelector('title')?.textContent,
        viewport: box(document.documentElement),
        boundary: box(document.querySelector('[data-boundary-id]')),
        nodes: [...document.querySelectorAll('[data-node-id]')].map(e => ({
          id: e.getAttribute('data-node-id'), inside: e.getAttribute('data-inside'), box: box(e),
          kind: e.querySelector('.kind')?.textContent,
          name: e.querySelector('h3')?.textContent,
          description: e.querySelector('.description')?.textContent,
          implementation: e.querySelector('.code')?.textContent,
          color: getComputedStyle(e.querySelector('.card')).backgroundColor,
          fontSizes: ['.kind', 'h3', '.description', '.code'].map(s=>getComputedStyle(e.querySelector(s)).fontSize),
        })),
        edges: [...document.querySelectorAll('path[data-edge-index]')].map(e => ({
          index: Number(e.getAttribute('data-edge-index')), from:e.getAttribute('data-from'), to:e.getAttribute('data-to'),
          d:e.getAttribute('d'), start:e.getAttribute('marker-start'), end:e.getAttribute('marker-end'),
          markersExist:['marker-start','marker-end'].every(a=>{
            const value=e.getAttribute(a);if(!value || value==='none')return true;
            const id=value.match(/#([^)'"\s]+)/)?.[1],marker=id&&document.getElementById(id);
            return marker?.localName==='marker' && !!marker.querySelector('path,polygon,polyline');
          }),
        })),
        labels: [...document.querySelectorAll('[data-edge-label-index]')].map(e => {
          const range=document.createRange();range.selectNodeContents(e);
          return {index:Number(e.getAttribute('data-edge-label-index')), text:e.textContent,
            box:box(e),textWidth:range.getBoundingClientRect().width,lineHeight:parseFloat(getComputedStyle(e).lineHeight)};
        }),
        boundaryLabel: (()=>{const e=document.querySelector('[data-boundary-label]');return {text:e.textContent,box:box(e)};})(),
        clipping: [...document.querySelectorAll('foreignObject')].flatMap(e => {
          const outer = e.getBoundingClientRect();
          return [...e.children].filter(c => c.localName !== 'style').flatMap(c => {
            const inner = c.getBoundingClientRect();
            return inner.left < outer.left-.1 || inner.top < outer.top-.1 || inner.right > outer.right+.1 || inner.bottom > outer.bottom+.1 ? [e.outerHTML.slice(0,120)] : [];
          });
        }),
        scrolling: [...document.querySelectorAll('.card,.kind,h3,.description,.code')]
          .filter(e=>e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1).length,
        text:document.documentElement.textContent,
      };
    });
  } finally { await browser.close(); }
}

function points(d) {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g) || [];
  const result = [];
  let i=0, x=0, y=0;
  while (i<tokens.length) {
    const command = tokens[i++];
    if (command==='M' || command==='L') {x=Number(tokens[i++]);y=Number(tokens[i++]);}
    else if (command==='m' || command==='l') {x+=Number(tokens[i++]);y+=Number(tokens[i++]);}
    else if (command==='H') x=Number(tokens[i++]);
    else if (command==='V') y=Number(tokens[i++]);
    else if (command==='h') x+=Number(tokens[i++]);
    else if (command==='v') y+=Number(tokens[i++]);
    else assert.fail(`Expected orthogonal absolute SVG path, got ${d}`);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    result.push({x,y});
  }
  return result;
}

const right = b => b.x+b.width;
const bottom = b => b.y+b.height;
const overlap = (a,b) => Math.min(right(a),right(b))>Math.max(a.x,b.x)+.1 && Math.min(bottom(a),bottom(b))>Math.max(a.y,b.y)+.1;
const contains = (a,b) => b.x>=a.x-.1 && b.y>=a.y-.1 && right(b)<=right(a)+.1 && bottom(b)<=bottom(a)+.1;
function crosses(a,b,r) {
  return a.x===b.x ? a.x>r.x+.1 && a.x<right(r)-.1 && Math.max(a.y,b.y)>r.y+.1 && Math.min(a.y,b.y)<bottom(r)-.1 :
    a.y>r.y+.1 && a.y<bottom(r)-.1 && Math.max(a.x,b.x)>r.x+.1 && Math.min(a.x,b.x)<right(r)-.1;
}
function onBorder(p,b) {
  return ((Math.abs(p.x-b.x)<1 || Math.abs(p.x-right(b))<1) && p.y>=b.y && p.y<=bottom(b)) ||
    ((Math.abs(p.y-b.y)<1 || Math.abs(p.y-bottom(b))<1) && p.x>=b.x && p.x<=right(b));
}

export function assertDiagram(result, expected) {
  assert.equal(result.title, expected.title);
  assert.equal(result.nodes.length, expected.nodes.length);
  assert.equal(result.edges.length, expected.edges.length);
  assert.equal(result.labels.length, expected.edges.length);
  assert.deepEqual(result.clipping, []);
  assert.equal(result.scrolling, 0);
  assert.ok(result.text.includes(expected.boundary.name));
  const nodes = new Map(result.nodes.map(n=>[n.id,n]));
  for (const n of expected.nodes) {
    const got = nodes.get(n.id);
    assert.ok(got, `Missing node ${n.id}`);
    assert.equal(got.name,n.name); assert.equal(got.kind,n.kind);
    assert.equal(got.description,n.description.join(''));
    assert.equal(got.implementation,n.implementation.join(', '));
    assert.ok(contains(result.viewport,got.box),`Node outside SVG ${n.id}`);
    if (n.inside) {
      assert.equal(got.inside,expected.boundary.id);
      assert.ok(contains(result.boundary,got.box),`Internal node outside boundary ${n.id}`);
      assert.equal(got.color,'rgb(255, 255, 255)');
    } else {
      assert.ok(!overlap(result.boundary,got.box),`External node inside boundary ${n.id}`);
      assert.equal(got.color,'rgb(237, 241, 245)');
      const relation=expected.edges.find(e=>e.from===n.id || e.to===n.id);
      const partner=nodes.get(relation.from===n.id?relation.to:relation.from).box;
      assert.ok(got.box.x>right(partner),'External partner must be right of its executor');
      assert.ok(Math.abs(got.box.y+got.box.height/2-partner.y-partner.height/2)<1,'External partner is in wrong row');
    }
  }
  for (let i=0;i<result.nodes.length;i++) for (const b of result.nodes.slice(i+1)) assert.ok(!overlap(result.nodes[i].box,b.box),'Cards overlap');
  const coord=nodes.get(expected.nodes.find(n=>n.role==='coordinator').id).box;
  const ui=nodes.get(expected.nodes.find(n=>n.role==='interface').id).box;
  assert.ok(right(ui)<coord.x,'Interface must be left of coordinator');
  let previousY=-Infinity;
  for (const n of expected.nodes.filter(n=>n.role==='executor')) {
    const b=nodes.get(n.id).box;
    assert.ok(b.x>right(coord),'Executor must be right of coordinator');
    assert.ok(b.y>previousY,'Executor input order must determine vertical order');previousY=b.y;
  }
  for (const [index,e] of expected.edges.entries()) {
    const path=result.edges.find(x=>x.index===index), label=result.labels.find(x=>x.index===index);
    assert.ok(path && label,`Missing edge/label ${index}`);
    assert.equal(path.from,e.from);assert.equal(path.to,e.to);assert.equal(label.text,e.label);
    assert.ok(path.markersExist,'Arrowhead marker is missing from saved SVG');
    if(label.box.height<=Math.ceil(label.lineHeight)+1)
      assert.ok(label.box.width<=Math.ceil(label.textWidth)+1,'Short label uses an oversized fixed measurement box');
    assert.ok(path.end && path.end!=='none');
    assert.equal(Boolean(path.start && path.start!=='none'),e.direction==='both');
    const route=points(path.d);assert.ok(route.length>=2);
    assert.ok(onBorder(route[0],nodes.get(e.from).box),`Wrong source attachment ${index}`);
    assert.ok(onBorder(route.at(-1),nodes.get(e.to).box),`Wrong target attachment ${index}`);
    assert.ok(contains(result.viewport,label.box),'Label outside SVG');
    for (const n of result.nodes) assert.ok(!overlap(label.box,n.box),`Label ${index} overlaps ${n.id}`);
    for (let i=1;i<route.length;i++) {
      const a=route[i-1],b=route[i];assert.ok(a.x===b.x || a.y===b.y,'Non-orthogonal wire');
      assert.ok(contains(result.viewport,{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)}));
      for (const n of result.nodes) {
        assert.ok(!crosses(a,b,n.box),`Wire ${index} crosses card ${n.id}`);
      }
      for(const label of result.labels)assert.ok(!crosses(a,b,label.box),`Wire ${index} obscures label ${label.index}`);
    }
  }
  for(let i=0;i<result.labels.length;i++)for(const b of result.labels.slice(i+1))assert.ok(!overlap(result.labels[i].box,b.box),'Labels overlap');
}
