import {spawn} from 'node:child_process';
import {mkdtemp, rm, rename, mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname, resolve} from 'node:path';
const fail = (code, message) => Object.assign(new Error(message), {code});
export async function main(args, filename) {
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!['--input', '--output', '--font', '--timeout-ms'].includes(key) || !args[i + 1] ||
        options[key])
      throw fail('INVALID_ARGUMENT', '명령 인수를 확인해 주세요.');
    options[key] = args[i + 1];
  }
  if (!options['--input'] || !options['--output'])
    throw fail('INVALID_ARGUMENT', '--input과 --output이 필요합니다.');
  const timeout = options['--timeout-ms'] ?? '15000';
  if (!/^[1-9]\d*$/.test(timeout) || Number(timeout) > 2147483647)
    throw fail('INVALID_ARGUMENT', '시간 한도는 양의 정수여야 합니다.');
  const output = resolve(options['--output']);
  const timeoutError = () => Object.assign(fail('TIMEOUT', '시간 한도를 넘었습니다.'), {stage: 'execution', target: '--timeout-ms', unchecked: ['입력', '측정', '배치', '최종 SVG', '저장']});
  const saveError = (error, unchecked = ['저장'], preparing = false) => {
    const reason = preparing && ['EEXIST', 'ENOTDIR', 'EISDIR'].includes(error.code) ?
      '출력 폴더를 준비할 수 없습니다. 경로에 파일이 있는지 확인해 주세요.' :
      ['EISDIR', 'EEXIST', 'ENOTEMPTY'].includes(error.code) ?
      '출력 경로에 폴더가 있어 파일로 저장할 수 없습니다.' :
      `파일 시스템 오류${error.code ? ` (${error.code})` : ''}로 저장할 수 없습니다.`;
    return Object.assign(new Error(reason), {code: 'SAVE_FAILED', stage: 'save', target: output, unchecked});
  };
  const deadline = Date.now() + Number(timeout);
  const profile = await mkdtemp(join(tmpdir(), 'hstack-diagram-'));
  let stage;
  try {
    let stagingDir;
    try {
      await mkdir(dirname(output), {recursive: true});
      stagingDir = await mkdtemp(join(dirname(output), '.hstack-diagram-'));
    } catch (error) { throw saveError(error, ['입력', '측정', '배치', '최종 SVG', '저장'], true); }
    stage = join(stagingDir, 'result.svg');
    try {
      if (Date.now() >= deadline) throw timeoutError();
      const child = spawn(
          process.execPath,
          [
            filename,
            '--worker',
            resolve(options['--input']),
            options['--font'] || 'Apple SD Gothic Neo',
            profile,
            stage,
          ],
          {detached: true, stdio: ['ignore', 'pipe', 'pipe']},
      );
      let stdout = '', stderr = '', timedOut = false;
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.stderr.on('data', (chunk) => (stderr += chunk));
      const timer = setTimeout(
          () => {
            timedOut = true;
            try {
              process.kill(-child.pid, 'SIGKILL');
            } catch {
            }
          },
          Math.max(0, deadline - Date.now()),
      );
      const exit = await new Promise((done, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => done({code, signal}));
      });
      clearTimeout(timer);
      if (timedOut || Date.now() >= deadline) throw timeoutError();
      if (exit.code !== 0) {
        let error;
        try {
          error = JSON.parse(stderr).error;
        } catch {
        }
        if (error?.code === 'SAVE_FAILED') error.target = output;
        throw Object.assign(
            fail(
                error?.code || 'WORKER_FAILED',
                error?.message || stderr || '그림 생성에 실패했습니다.'),
            error || {});
      }
      const report = JSON.parse(stdout);
      try { await rename(stage, output); } catch (error) { throw saveError(error); }
      return report;
    } finally {
      await rm(stagingDir, {recursive: true, force: true});
    }
  } finally {
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
}
