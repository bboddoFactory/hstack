import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { sandbox, run, json, clean } from './helpers/component.mjs';
import { baseline } from './fixtures/l2-cases.mjs';

const inputPending = ['측정', '배치', '최종 SVG', '저장'];

function diagnostic(result, { code, stage, target, includes = [], pending = [] }) {
  assert.notEqual(result.code, 0, 'Failure was reported as success');
  assert.equal(result.stdout, '', 'Failure published a success report');
  const report = json(result);
  assert.equal(report.ok, false);
  const error = report.error;
  assert.equal(error.code, code);
  if (stage) assert.equal(error.stage, stage);
  if (target) assert.equal(error.target, target);
  assert.ok(typeof error.message === 'string' && error.message.trim());
  for (const value of includes) assert.ok(error.message.includes(value), `Reason lost ${value}: ${error.message}`);
  assert.ok(Array.isArray(error.unchecked));
  for (const value of pending) assert.ok(error.unchecked.includes(value), `Unverified work ${value} was omitted`);
  return error;
}

async function inputFile(dir, value, name = 'input.json') {
  const path = join(dir, name);
  await writeFile(path, typeof value === 'string' ? value : JSON.stringify(value));
  return path;
}

test('unreadable and malformed input identify the file and do not imply drawing checks ran', async () => {
  await sandbox(async (dir, temp) => {
    const output = join(dir, 'previous.svg');
    for (const [source, code] of [
      [join(dir, 'missing.json'), 'INPUT_READ_FAILED'],
      [await inputFile(dir, '{invalid'), 'INVALID_INPUT'],
    ]) {
      await writeFile(output, 'previous success');
      diagnostic(await run(source, output, temp), { code, stage: 'input', target: source, pending: inputPending });
      assert.equal(await readFile(output, 'utf8'), 'previous success');
      await clean(temp);
    }
  });
});

test('input diagnostics identify the exact node or edge field rather than a generic list', async () => {
  await sandbox(async (dir, temp) => {
    const cases = [
      [x => x.edges[0].to = 'missing-target', 'edges[0].to', ['missing-target']],
      [x => x.edges[0].direction = 'sideways', 'edges[0].direction', []],
      [x => x.nodes[1].id = x.nodes[0].id, 'nodes[1].id', ['ui']],
      [x => x.nodes[0].role = 'manager', 'nodes[0].role', []],
    ];
    for (const [change, target, includes] of cases) {
      const value = structuredClone(baseline); change(value);
      const source = await inputFile(dir, value), output = join(dir, 'previous.svg');
      await writeFile(output, 'previous success');
      diagnostic(await run(source, output, temp), { code: 'INVALID_INPUT', stage: 'input', target, includes, pending: inputPending });
      assert.equal(await readFile(output, 'utf8'), 'previous success'); await clean(temp);
    }
  });
});

test('unsupported layout and shared external target explain the unsupported object', async () => {
  await sandbox(async (dir, temp) => {
    const cases = [
      [x => x.layout = 'unknown-layout', 'layout', []],
      [x => x.edges.push({from:'server',to:'controller',direction:'forward',label:'직접 요청'}), 'edges[7]', ['server','controller']],
      [x => x.edges.push({from:'recorder',to:'server',direction:'both',label:'공유 외부'}), 'edges[7]', ['server']],
    ];
    for (const [change,target,includes] of cases) {
      const value = structuredClone(baseline);change(value);
      const source = await inputFile(dir,value),output=join(dir,'out.svg');
      diagnostic(await run(source,output,temp),{code:'UNSUPPORTED_LAYOUT',stage:'input',target,includes,pending:inputPending});
      await assert.rejects(readFile(output),{code:'ENOENT'});await clean(temp);
    }
  });
});

test('file, node-count and string limits return the actual exceeded limit and target', async () => {
  await sandbox(async (dir,temp)=>{
    const tooMany=structuredClone(baseline);
    while(tooMany.nodes.length<=100)tooMany.nodes.push({...structuredClone(baseline.nodes[2]),id:`extra-${tooMany.nodes.length}`});
    const longName=structuredClone(baseline);longName.nodes[0].name='가'.repeat(4001);
    const cases=[
      [' '.repeat(1024*1024)+JSON.stringify(baseline),null,['1048576']],
      [tooMany,'nodes',['100','101']],
      [longName,'nodes[0].name',['4000','4001']],
    ];
    for(const [value,target,includes] of cases){
      const source=await inputFile(dir,value),output=join(dir,'previous.svg');await writeFile(output,'previous success');
      diagnostic(await run(source,output,temp),{code:'LIMIT_EXCEEDED',stage:'input',target:target||source,includes,pending:inputPending});
      assert.equal(await readFile(output,'utf8'),'previous success');await clean(temp);
    }
  });
});

test('an unresolved geometry failure identifies its relationship without publishing an invalid SVG', async () => {
  await sandbox(async(dir,temp)=>{
    const value=structuredClone(baseline);value.edges[0].label='음성 요청과 처리 결과를 전달합니다. '.repeat(100).trim();
    const source=await inputFile(dir,value),output=join(dir,'previous.svg');await writeFile(output,'previous success');
    const error=diagnostic(await run(source,output,temp),{code:'VERIFICATION_FAILED',target:'edges[0]',pending:['최종 SVG','저장']});
    assert.ok(['layout','verify'].includes(error.stage));
    assert.ok(!error.message.includes('"noOverlap"'),'Reason is only an internal boolean dump');
    assert.ok((error.message.match(/카드 테두리 밖/g)||[]).length<=1,'Geometry reason repeats the same cause');
    assert.equal(await readFile(output,'utf8'),'previous success');await clean(temp);
  });
});

test('missing Chrome and timeout after real Chrome starts identify environment failure and clean resources', async () => {
  await sandbox(async(dir,temp)=>{
    const source=await inputFile(dir,baseline),output=join(dir,'previous.svg'),missing=join(dir,'missing-chrome');
    await writeFile(output,'previous success');
    diagnostic(await run(source,output,temp,[],{CHROME_PATH:missing}),{code:'BROWSER_FAILED',stage:'browser',target:'CHROME_PATH',includes:[missing],pending:inputPending});
    await clean(temp);
    const wrapper=join(dir,'delayed-chrome.mjs'),marker=join(dir,'started');
    await writeFile(wrapper,`#!${process.execPath}\nimport {spawn} from 'node:child_process';\nimport {writeFileSync} from 'node:fs';\nconst child=spawn(process.env.REAL_CHROME,process.argv.slice(2).filter(x=>!x.startsWith('--remote-debugging-port=')),{stdio:'inherit'});\nchild.once('spawn',()=>writeFileSync(process.env.START_MARKER,String(child.pid)));\nchild.once('exit',code=>process.exitCode=code||0);\n`);
    await chmod(wrapper,0o700);
    const result=await run(source,output,temp,['--timeout-ms','1500'],{CHROME_PATH:wrapper,REAL_CHROME:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',START_MARKER:marker});
    diagnostic(result,{code:'TIMEOUT',stage:'execution',target:'--timeout-ms',pending:inputPending});
    const pid=Number(await readFile(marker,'utf8'));assert.ok(pid>0);assert.throws(()=>process.kill(pid,0),/ESRCH/);
    assert.equal(await readFile(output,'utf8'),'previous success');await clean(temp);
  });
});

test('save failure names the output path and preserves existing directory contents',async()=>{
  await sandbox(async(dir,temp)=>{
    const source=await inputFile(dir,baseline),output=join(dir,'output.svg');await mkdir(output);
    const sentinel=join(output,'keep.txt');await writeFile(sentinel,'preserve me');
    const error=diagnostic(await run(source,output,temp),{code:'SAVE_FAILED',stage:'save',target:output,pending:['저장']});
    assert.ok(error.message.includes('폴더'),'Directory conflict needs a Korean reason');
    assert.ok(!error.message.includes('.hstack-diagram-'),'Internal temporary path obscures the save reason');
    assert.equal(await readFile(sentinel,'utf8'),'preserve me');await clean(temp);
  });
});

test('output preparation failure does not imply input and SVG checks already completed',async()=>{
  await sandbox(async(dir,temp)=>{
    const source=await inputFile(dir,baseline),blocked=join(dir,'blocked-parent');
    await writeFile(blocked,'preserve parent file');
    const output=join(blocked,'output.svg');
    const error=diagnostic(await run(source,output,temp),{code:'SAVE_FAILED',stage:'save',target:output,pending:['입력',...inputPending]});
    assert.ok(error.message.includes('폴더'),'Output folder preparation needs a Korean reason');
    assert.equal(await readFile(blocked,'utf8'),'preserve parent file');await clean(temp);
  });
});

test('parallel success and font failure preserve separate outputs and browser lifetimes',async()=>{
  await sandbox(async(dir,temp)=>{
    const a=join(temp,'a'),b=join(temp,'b');await mkdir(a);await mkdir(b);
    const source=await inputFile(dir,baseline),success=join(dir,'success.svg'),failed=join(dir,'failed.svg');
    await writeFile(failed,'previous success');
    const [ok,bad]=await Promise.all([run(source,success,a),run(source,failed,b,['--font','HstackDefinitelyMissingFont987654'])]);
    assert.equal(ok.code,0,ok.stderr);assert.equal(json(ok).ok,true);
    const error=diagnostic(bad,{code:'FONT_UNAVAILABLE',pending:['최종 SVG','저장']});
    assert.notEqual(error.target,'invocation');
    assert.ok(error.message.includes('HstackDefinitelyMissingFont987654'));
    assert.ok((await readFile(success,'utf8')).includes('MacMic'));
    assert.equal(await readFile(failed,'utf8'),'previous success');await clean(a);await clean(b);
  });
});
