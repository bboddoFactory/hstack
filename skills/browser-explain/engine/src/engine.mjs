import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec = promisify(execFile);

export function errorResult(error) {
  return {ok: false, error: {
    code: error.code || 'EXECUTION_FAILED',
    stage: error.stage || 'execution',
    target: error.target || 'invocation',
    message: error.message,
    unchecked: error.unchecked || ['입력', '측정', '배치', '최종 SVG', '저장'],
  }};
}

// The caller supplies the input and execution; this layer only returns data and never saves it.
export async function runEngine(input, execute) {
  const started = performance.now();
  const time = new Date().toISOString();
  let result, layout, failureDetail;
  try {
    const {layout: details, ...output} = await execute();
    layout = details;
    result = output;
  } catch (error) {
    if (error.code === 'ENGINE_FAILED') {
      failureDetail = error.detail;
      result = {ok: false, error: {code: error.code, message: error.message}};
    } else result = errorResult(error);
  }
  const durationMs = performance.now() - started;
  let engine = null;
  try {
    const {stdout} = await exec('git', ['rev-parse', 'HEAD'], {cwd: import.meta.dirname, timeout: 2000});
    if (/^[0-9a-f]{40,64}$/.test(stdout.trim())) engine = stdout.trim();
  } catch {}
  const diagnostic = {time, engine, diagram: input?.diagram ?? null, input, ok: result.ok, durationMs,
    ...(!result.ok ? {error: failureDetail ? {...result.error, detail: failureDetail} : result.error} : {}), ...(layout ? {layout} : {})};
  return {result, diagnostic};
}
