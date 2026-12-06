import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sandbox, run, json, clean, inspect, assertDiagram } from './helpers/component.mjs';
const root = resolve(import.meta.dirname, '..');
const original = JSON.parse(await readFile(join(root, 'tests/fixtures/macmic.json'), 'utf8'));

test('MacMic semantic input generates the selected component arrangement and deterministic standalone SVG',async()=>{
  await sandbox(async(dir,temp)=>{
    const input=join(root,'tests/fixtures/macmic.json'),output=join(dir,'macmic.svg');
    const first=await run(input,output,temp);assert.equal(first.code,0,first.stderr);assert.equal(json(first).ok,true);
    await clean(temp);const bytes=await readFile(output);
    assertDiagram(await inspect(output,dir),original);
    const second=await run(input,output,temp);assert.equal(second.code,0,second.stderr);
    assert.deepEqual(await readFile(output),bytes,'Same input changed the SVG');await clean(temp);
  });
});

test('renaming every ID and displayed name keeps roles and relationships instead of MacMic constants',async()=>{
  await sandbox(async(dir,temp)=>{
    const input=structuredClone(original),ids=new Map(input.nodes.map((n,i)=>[n.id,i===0?'__proto__':`item-${i}`]));
    input.title='구성 시험';input.boundary={id:'scope',name:'시험 범위'};
    input.nodes.forEach((n,i)=>{n.id=ids.get(n.id);n.name=`시험 요소 ${i+1}`;n.inside=n.inside?'scope':null;});
    input.edges.forEach(e=>{e.from=ids.get(e.from);e.to=ids.get(e.to);});
    const source=join(dir,'renamed.json'),output=join(dir,'out.svg');await writeFile(source,JSON.stringify(input));
    const result=await run(source,output,temp);assert.equal(result.code,0,result.stderr);
    assertDiagram(await inspect(output,dir),input);await clean(temp);
  });
});

test('invalid references, duplicate IDs and boundary membership fail with a target and preserve prior output',async()=>{
  await sandbox(async(dir,temp)=>{
    const changes=[
      x=>x.edges[0].to='missing-target',
      x=>x.nodes[1].id=x.nodes[0].id,
      x=>x.nodes[0].inside='missing-boundary',
      x=>x.edges[0].direction='backwards',
    ];
    for(const change of changes){
      const input=structuredClone(original);change(input);
      const source=join(dir,'invalid.json'),output=join(dir,'existing.svg');
      await writeFile(source,JSON.stringify(input));await writeFile(output,'previous success');
      const result=await run(source,output,temp);assert.notEqual(result.code,0);
      const value=json(result);assert.equal(value.ok,false);assert.equal(value.error.code,'INVALID_INPUT');
      assert.ok(value.error.stage);assert.ok(value.error.target);assert.ok(value.error.message);
      assert.ok(Array.isArray(value.error.unchecked));
      assert.equal(await readFile(output,'utf8'),'previous success');await clean(temp);
    }
  });
});

test('unsupported external-to-coordinator relationship is reported instead of moved or omitted',async()=>{
  await sandbox(async(dir,temp)=>{
    const input=structuredClone(original);input.edges.push({from:'server',to:'controller',direction:'forward',label:'미지원 관계'});
    const source=join(dir,'unsupported.json'),output=join(dir,'out.svg');await writeFile(source,JSON.stringify(input));
    const result=await run(source,output,temp);assert.notEqual(result.code,0);
    assert.equal(json(result).error.code,'UNSUPPORTED_LAYOUT');assert.ok(json(result).error.target);
    await assert.rejects(readFile(output),{code:'ENOENT'});await clean(temp);
  });
});

test('full diagram font failure and timeout preserve successful output and clean owned browser',async()=>{
  await sandbox(async(dir,temp)=>{
    const output=join(dir,'existing.svg');
    for(const [args,code] of [[['--font','HstackDefinitelyMissingFont987654'],'FONT_UNAVAILABLE'],[['--timeout-ms','1'],'TIMEOUT']]){
      await writeFile(output,'previous success');
      const result=await run(join(root,'tests/fixtures/macmic.json'),output,temp,args);assert.notEqual(result.code,0);
      assert.equal(json(result).error.code,code);assert.equal(await readFile(output,'utf8'),'previous success');await clean(temp);
    }
  });
});
