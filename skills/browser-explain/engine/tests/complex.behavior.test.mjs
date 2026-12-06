import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sandbox, run, json, clean, inspect, assertDiagram} from './helpers/component.mjs';
import {baseline, countCase, longCards, longRelations, longBoundary} from './fixtures/l2-cases.mjs';

async function proof(name, input, result, output, drawing) {
  const dir = process.env.DIAGRAM_COMPLEX_PROOF_DIR;
  if (!dir) return;
  await mkdir(dir, {recursive:true});
  await writeFile(join(dir, `${name}.input.json`), JSON.stringify(input, null, 2));
  await writeFile(join(dir, `${name}.result.json`), JSON.stringify({exit:result.code, stdout:result.stdout, stderr:result.stderr, drawing}, null, 2));
  try { await copyFile(output, join(dir, `${name}.svg`)); } catch(error) { if(error.code !== 'ENOENT') throw error; }
}

function noWireCrossings(drawing) {
  const parts = drawing.edges.flatMap(edge => {
    assert.match(edge.d, /^[ML\d\s.eE+\-]+$/);
    const v = edge.d.match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g).map(Number);
    const p=[];
    for(let i=0;i<v.length;i+=2)p.push({x:v[i],y:v[i+1]});
    return p.slice(1).flatMap((b,i)=>p[i].x===b.x&&p[i].y===b.y?[]:[{a:p[i],b,id:edge.index}]);
  });
  const between=(x,a,b)=>x>=Math.min(a,b)-.1&&x<=Math.max(a,b)+.1;
  for(let i=0;i<parts.length;i++)for(const t of parts.slice(i+1)) {
    const s=parts[i];if(s.id===t.id)continue;
    const sh=s.a.y===s.b.y,th=t.a.y===t.b.y;
    let hit=false;
    if(sh!==th) {const h=sh?s:t,v=sh?t:s;hit=between(v.a.x,h.a.x,h.b.x)&&between(h.a.y,v.a.y,v.b.y);}
    else if(sh&&s.a.y===t.a.y)hit=Math.min(Math.max(s.a.x,s.b.x),Math.max(t.a.x,t.b.x))>Math.max(Math.min(s.a.x,s.b.x),Math.min(t.a.x,t.b.x))+.1;
    else if(!sh&&s.a.x===t.a.x)hit=Math.min(Math.max(s.a.y,s.b.y),Math.max(t.a.y,t.b.y))>Math.max(Math.min(s.a.y,s.b.y),Math.min(t.a.y,t.b.y))+.1;
    assert.ok(!hit, `Wire crossing between ${s.id} and ${t.id}`);
  }
}

async function generate(input, name, repeat=false) {
  await sandbox(async(dir,temp)=>{
    const source=join(dir,'input.json'),output=join(dir,'drawing.svg');
    await writeFile(source,JSON.stringify(input));
    const result=await run(source,output,temp);
    await proof(name,input,result,output);
    assert.equal(result.code,0,result.stderr);
    assert.equal(json(result).ok,true);
    await clean(temp);
    const drawing=await inspect(output,dir);
    await proof(name,input,result,output,drawing);
    assertDiagram(drawing,input);
    noWireCrossings(drawing);
    assert.deepEqual([...drawing.edges.map(e=>e.index)].sort((a,b)=>a-b),input.edges.map((_,i)=>i));
    assert.deepEqual([...drawing.labels.map(e=>e.index)].sort((a,b)=>a-b),input.edges.map((_,i)=>i));
    if(repeat) {
      const before=await readFile(output);
      const rerun=await run(source,output,temp);
      assert.equal(rerun.code,0,rerun.stderr);
      assert.deepEqual(await readFile(output),before);
      await clean(temp);
    }
  });
}

for(const count of [12,24,49])test(`large coordinator: ${count} executors with external partners`,async()=>{
  await generate(countCase(count),`count-${count}`,count===24);
});

test('twelve executors combine long relationships, boundary text and varied card heights',async()=>{
  const input=longBoundary(longRelations(countCase(12)));
  const tall=longCards(input);
  input.nodes=input.nodes.map((n,i)=>i%3===0?tall.nodes[i]:n);
  await generate(input,'mixed-12',true);
});

test('very tall interface and coordinator retain short executor rows and all endpoints',async()=>{
  const input=countCase(5);
  for(const n of input.nodes.filter(n=>['interface','coordinator'].includes(n.role))) {
    n.description=Array.from({length:40},(_,i)=>`상태 기록 ${i+1}: 원래 대상과 현재 작업의 결과를 유지하며 다음 처리에 전달한다.`);
  }
  await generate(input,'tall-center');
});

test('repeated names and labels remain distinct by identity rather than visible text',async()=>{
  const input=countCase(12);
  for(const n of input.nodes)n.name='같은 이름';
  for(const e of input.edges)e.label='같은 관계';
  await generate(input,'repeated-text');
});

test('extra executor-to-executor relation is rejected without overwriting the prior result',async()=>{
  await sandbox(async(dir,temp)=>{
    const input=countCase(12);
    input.edges.push({from:'executor-1',to:'executor-2',direction:'forward',label:'담당 사이 직접 전달'});
    const source=join(dir,'input.json'),output=join(dir,'drawing.svg');
    await writeFile(source,JSON.stringify(input));await writeFile(output,'previous result');
    const result=await run(source,output,temp);
    await proof('unsupported-topology',input,result,output);
    assert.notEqual(result.code,0);
    assert.equal(json(result).error.code,'UNSUPPORTED_LAYOUT');
    assert.equal(json(result).error.target,`edges[${input.edges.length-1}]`);
    assert.equal(await readFile(output,'utf8'),'previous result');
    await clean(temp);
  });
});

for(const mode of ['duplicate-edge','duplicate-label','empty-arrow'])test(`final SVG corruption is rejected: ${mode}`,async()=>{
  await sandbox(async(dir,temp)=>{
    const source=join(dir,'input.json'),output=join(dir,'drawing.svg'),log=join(dir,'injected.jsonl');
    await writeFile(source,JSON.stringify(baseline));await writeFile(output,'previous result');
    const hook=pathToFileURL(new URL('./helpers/corrupt-svg.mjs',import.meta.url).pathname).href;
    const result=await run(source,output,temp,[],{
      NODE_OPTIONS:`--import=${hook}`,DIAGRAM_TEST_CORRUPTION:mode,DIAGRAM_TEST_CORRUPTION_LOG:log,
    });
    await proof(`corrupt-${mode}`,baseline,result,output);
    const injections=(await readFile(log,'utf8')).trim().split('\n').map(s=>JSON.parse(s));
    assert.equal(injections.length,1);assert.equal(injections[0].changed,true);
    assert.notEqual(result.code,0,'Damaged SVG was accepted and saved');
    assert.equal(json(result).error.code,'VERIFICATION_FAILED');
    assert.equal(await readFile(output,'utf8'),'previous result');
    await clean(temp);
  });
});
