import {generalHelp, kindHelp, kinds} from './help.mjs';
import {main} from './runtime.mjs';
import {validate} from './validate.mjs';
import {render} from './render.mjs';
import {renderDataFlow} from './data-flow.mjs';
import {renderSequence} from './sequence.mjs';
import {renderC4} from './c4.mjs';
import {renderErd} from './erd.mjs';
import {renderState} from './state.mjs';
import {renderFlowchart} from './flowchart.mjs';
import {runEngine, errorResult} from './engine.mjs';
import {spawn} from 'node:child_process';
import {stat, readFile, writeFile, appendFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
import cdp from '../../scripts/cdp.cjs';

const fail = (code, message) => Object.assign(new Error(message), {code});
const args = process.argv.slice(2);

async function worker() {
  const [inputPath, font, profile, stage] = args.slice(1);
  const pending = ['측정', '배치', '최종 SVG', '저장'];
  let bytes;
  try {
    const size = (await stat(inputPath)).size;
    if (size > 1048576)
      throw Object.assign(new Error(`입력 파일 한도 1048576바이트 초과: 실제 ${size}바이트입니다.`),
          {code: 'LIMIT_EXCEEDED', stage: 'input', target: inputPath, unchecked: pending});
    bytes = await readFile(inputPath);
  } catch (error) {
    if (error.code === 'LIMIT_EXCEEDED') throw error;
    throw Object.assign(new Error(`입력 파일을 읽을 수 없습니다: ${inputPath} (${error.message})`),
        {code: 'INPUT_READ_FAILED', stage: 'input', target: inputPath, unchecked: pending});
  }
  if (bytes.length > 1048576)
    throw Object.assign(new Error(`입력 파일 한도 1048576바이트 초과: 실제 ${bytes.length}바이트입니다.`),
        {code: 'LIMIT_EXCEEDED', stage: 'input', target: inputPath, unchecked: pending});
  let data;
  try { data = JSON.parse(bytes.toString('utf8')); }
  catch (error) {
    throw Object.assign(new Error(`JSON을 읽을 수 없습니다: ${error.message}`),
        {code: 'INVALID_INPUT', stage: 'input', target: inputPath, unchecked: pending});
  }
  const input = validate(data);
  const chromePath = process.env.CHROME_PATH || cdp.findChrome() || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const chrome = spawn(
      chromePath,
      [
        '--headless=new', '--disable-gpu', '--force-device-scale-factor=2', '--no-first-run',
        '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
        'about:blank'
      ],
      {stdio: ['ignore', 'ignore', 'pipe']});
  let browser;
  try {
    const endpoint = await new Promise((ok, bad) => {
      let stderr = '';
      chrome.stderr.on('data', chunk => {
        stderr += chunk;
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) ok(match[1]);
      });
      chrome.once('error', bad);
      chrome.once('exit', code => bad(fail('BROWSER_FAILED', `Chrome 시작 실패 (${code})`)));
    });
    browser = await cdp.connect(endpoint);
    const page = await browser.newPage();
    const result = input.diagram === 'state-machine' ? await renderState(page, input, font) : input.diagram === 'flowchart' ? await renderFlowchart(page, input, font) : input.diagram === 'erd' ? await renderErd(page, input, font) : input.diagram === 'sequence' ? await renderSequence(page, input, font) : input.diagram === 'data-flow' ? await renderDataFlow(page, input, font) :
        input.diagram === 'system-context' || input.diagram === 'container' ? await renderC4(page, input, font) : await render(page, input, font);
    try { await writeFile(stage, result.svg, {flag: 'wx'}); }
    catch (error) { throw Object.assign(new Error(`임시 출력 저장에 실패했습니다: ${error.message}`), {code: 'SAVE_FAILED', stage: 'save', target: stage, unchecked: ['저장']}); }
    const notices = [];
    if (input.diagram === 'system-context' || input.diagram === 'container') {
      input.edges.forEach((edge, i) => {
        if (edge.result) return;
        input.edges.slice(i + 1).forEach((other, offset) => {
          if (!other.result && edge.from === other.to && edge.to === other.from)
            notices.push({code: 'UNPAIRED_OPPOSITE', target: `edges[${i}],edges[${i + 1 + offset}]`, message: '반대 방향 관계가 result로 묶이지 않았습니다.'});
        });
      });
    }
    return {ok: true, checks: result.checks, ...(notices.length ? {notices} : {}), ...(result.layout ? {layout: result.layout} : {})};
  } catch (error) {
    if (!browser && !error.stage) Object.assign(error, {code: 'BROWSER_FAILED', stage: 'browser', target: 'CHROME_PATH', message: `Chrome을 실행할 수 없습니다: ${chromePath} (${error.message})`, unchecked: pending});
    throw error;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill('SIGTERM');
      await new Promise(resolve => chrome.once('exit', resolve));
    }
  }
}


try {
  if (args[0] === '--help') {
    if (args.length === 1) process.stdout.write(generalHelp);
    else if (args.length === 2 && kinds.includes(args[1])) process.stdout.write(kindHelp(args[1]));
    else { process.stderr.write(`알 수 없는 그림 종류: ${args[1] || ''}\n그림 종류: ${kinds.join(', ')}\n`); process.exitCode = 1; }
  } else {
    if (args[0] === '--worker') {
      process.stdout.write(JSON.stringify(await worker()) + '\n');
    } else {
      const callArgs = [...args];
      const logIndex = callArgs.indexOf('--log');
      let log;
      if (logIndex >= 0 && logIndex % 2 === 0 && callArgs[logIndex + 1] && !callArgs[logIndex + 1].startsWith('--') && callArgs.lastIndexOf('--log') === logIndex) {
        log = callArgs[logIndex + 1];
        callArgs.splice(logIndex, 2);
      }
      const inputIndex = callArgs.indexOf('--input');
      let input = null;
      if (inputIndex >= 0 && callArgs[inputIndex + 1]) {
        try {
          const raw = await readFile(callArgs[inputIndex + 1], 'utf8');
          try { input = JSON.parse(raw); } catch { input = raw; }
        } catch {}
      }
      const {result, diagnostic} = await runEngine(input, () => main(callArgs, import.meta.filename));
      if (log) {
        try { await appendFile(log, JSON.stringify(diagnostic) + '\n'); }
        catch {
          if (result.ok) (result.notices ||= []).push({code: 'LOG_FAILED', target: '--log', message: '진단 기록을 파일에 쓸 수 없습니다.'});
        }
      }
      if (result.ok) process.stdout.write(JSON.stringify(result) + '\n');
      else { process.stderr.write(JSON.stringify(result) + '\n'); process.exitCode = 1; }
    }
  }
} catch (error) {
  process.stderr.write(JSON.stringify(error.code === 'ENGINE_FAILED' ? {ok: false, error: {code: error.code, message: error.message, detail: error.detail}} : errorResult(error)) + '\n');
  process.exitCode = 1;
}
