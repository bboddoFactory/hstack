import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import puppeteer from 'puppeteer-core';
import {sandbox, run, json, clean} from './helpers/component.mjs';
import {context, container, macmic} from './fixtures/c4-cases.mjs';

const compact = s => s.replace(/\s/g, '');
async function inspect(file, input) {
  const browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true});
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    return await page.evaluate(async input => {
      await document.fonts.ready;
      const svg=document.documentElement, v=svg.viewBox.baseVal;
      const box=e=>{const b=e.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height};};
      const nodes=[...svg.querySelectorAll('[data-node-id]')];
      const labels=[...svg.querySelectorAll('[data-edge-label-index]')];
      const edges=[...svg.querySelectorAll('path[data-edge-index]')];
      const boundary=svg.querySelector('rect[data-boundary-id]');
      const issues=[];
      const hit=(p,b,pad=0)=>p.x>b.x-pad&&p.x<b.x+b.w+pad&&p.y>b.y-pad&&p.y<b.y+b.h+pad;
      const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
      const text=[...svg.querySelectorAll('text')];
      for(const e of [...nodes,...labels,...text,boundary].filter(Boolean)){
        const b=box(e);if(b.x<0||b.y<0||b.x+b.w>v.width+.1||b.y+b.h>v.height+.1)issues.push('clipped '+e.textContent);
      }
      for(const t of text)if(parseFloat(getComputedStyle(t).fontSize)<13)issues.push('shrunk '+t.textContent);
      for(let i=0;i<nodes.length;i++)for(const n of nodes.slice(i+1))if(overlap(box(nodes[i]),box(n)))issues.push('cards overlap');
      for(let i=0;i<labels.length;i++){
        for(const l of labels.slice(i+1))if(overlap(box(labels[i]),box(l)))issues.push('labels overlap');
        for(const n of nodes)if(overlap(box(labels[i]),box(n)))issues.push('label covers card '+labels[i].textContent);
      }
      // Check every drawn wire/border, including dashed boundary and cylinder rim.
      const strokes=[...svg.querySelectorAll('path,rect,line,polyline,ellipse')].filter(e=>!e.closest('defs')&&getComputedStyle(e).stroke!=='none');
      for(const shape of strokes){
        if(typeof shape.getTotalLength!=='function')continue;
        const length=shape.getTotalLength();
        for(const t of text){
          const b=box(t);let collided=false;
          for(let d=0;d<=length;d+=2){if(hit(shape.getPointAtLength(d),b,2)){collided=true;break;}}
          if(collided)issues.push('line covers text '+t.textContent);
        }
      }
      for(const e of edges){
        const length=e.getTotalLength();
        for(const n of nodes){
          if([e.dataset.from,e.dataset.to].includes(n.dataset.nodeId))continue;
          const b=box(n);
          for(let d=2;d<length-2;d+=2)if(hit(e.getPointAtLength(d),b,-1)){issues.push('wire crosses unrelated card '+n.dataset.nodeId);break;}
        }
      }
      return {title:svg.querySelector('title')?.textContent,text:svg.textContent,width:v.width,height:v.height,issues,boundary:boundary&&{id:boundary.dataset.boundaryId,box:box(boundary),dash:getComputedStyle(boundary).strokeDasharray},
        nodes:nodes.map(n=>({id:n.dataset.nodeId,text:n.textContent,box:box(n),cylinder:!!n.querySelector('ellipse')||[...n.querySelectorAll('path')].some(p=>/[CcAa]/.test(p.getAttribute('d')))})),
        edges:edges.map(e=>({index:Number(e.dataset.edgeIndex),from:e.dataset.from,to:e.dataset.to,arrow:(()=>{const id=e.getAttribute('marker-end')?.match(/#([^)'"\s]+)/)?.[1];return !!(id&&svg.getElementById(id)?.querySelector('path,polygon,polyline'));})(),points:[0,e.getTotalLength()].map((d,i)=>{
          const p=e.getPointAtLength(d),node=nodes.find(n=>n.dataset.nodeId===[e.dataset.from,e.dataset.to][i]);
          let distance=Infinity;
          for(const shape of node.querySelectorAll('rect,path,ellipse')){
            if(getComputedStyle(shape).stroke==='none')continue;
            const length=shape.getTotalLength();
            for(let at=0;at<=length;at+=1){const q=shape.getPointAtLength(at);distance=Math.min(distance,Math.hypot(q.x-p.x,q.y-p.y));}
          }
          return{x:p.x,y:p.y,distance};
        })})),
        labels:labels.map(l=>({index:Number(l.dataset.edgeLabelIndex),text:l.textContent})),
      };
    },input);
  } finally {await browser.close();}
}

async function generate(input, directory, temp, name='result'){
  const source=join(directory,name+'.json'), output=join(directory,name+'.svg');
  await writeFile(source,JSON.stringify(input));
  const result=await run(source,output,temp);
  assert.equal(result.code,0,result.stderr);
  assert.equal(json(result).ok,true);
  const drawing=await inspect(output,input);
  assert.equal(drawing.title,input.title);
  assert.deepEqual(drawing.issues,[]);
  assert.deepEqual(drawing.nodes.map(n=>n.id).sort(),input.nodes.map(n=>n.id).sort());
  assert.equal(drawing.edges.length,input.edges.length);assert.equal(drawing.labels.length,input.edges.length);
  assert.equal(drawing.boundary?.id,input.boundary.id);assert.notEqual(drawing.boundary.dash,'none');
  for(const n of input.nodes){
    const got=drawing.nodes.find(x=>x.id===n.id);
    for(const s of [n.name,...n.description,...(n.technology?[n.technology]:[])])assert.ok(compact(got.text).includes(compact(s)),s);
    const b=drawing.boundary.box,q=got.box;
    const contained=q.x>b.x&&q.y>b.y&&q.x+q.w<b.x+b.w&&q.y+q.h<b.y+b.h;
    assert.equal(contained,['system','app','store'].includes(n.role),'boundary '+n.id);
    if(['person','external'].includes(n.role))assert.ok(q.x+q.w<=b.x||q.x>=b.x+b.w||q.y+q.h<=b.y||q.y>=b.y+b.h,'External node crosses boundary '+n.id);
    if(n.role==='store')assert.ok(got.cylinder,'Store must use cylinder');
    if(['app','store'].includes(n.role)&&!n.technology)assert.ok(got.text.includes('미정'),'Unknown technology must stay undecided');
  }
  for(const [i,e]of input.edges.entries()){
    const got=drawing.edges.find(x=>x.index===i),label=drawing.labels.find(x=>x.index===i);
    assert.deepEqual([got.from,got.to],[e.from,e.to]);assert.ok(got.arrow);
    assert.equal(compact(label.text),compact(e.label+(e.technology||'')));
    for(const [k,id]of [e.from,e.to].entries()){
      const p=got.points[k],b=drawing.nodes.find(n=>n.id===id).box;
      assert.ok(p.x>=b.x-1&&p.x<=b.x+b.w+1&&p.y>=b.y-1&&p.y<=b.y+b.h+1,'Endpoint reaches '+id);
      assert.ok(p.distance<2,'Endpoint lies on actual shape edge '+id+' distance='+p.distance);
    }
  }
  await clean(temp);return{output,drawing};
}

for(const [name,make]of [['context',context],['container',container],['second project',macmic]])test('C4 CLI generates '+name+' without coordinate input or overlapping text',async()=>{
  await sandbox(async(d,t)=>{await generate(make(),d,t);});
});

test('C4 preserves long text, cycle, split/join, reverse and duplicate-name relations deterministically',async()=>{
  await sandbox(async(d,t)=>{
    const input=container();input.boundary.name='수집한 추천 피드와 사용자가 확정한 글을 관리하는 시스템의 책임 범위 '.repeat(3).trim();
    input.nodes[1].description.push('실행 결과를 확인하고 확정한 내용을 보관하는 책임 설명 '.repeat(6).trim());
    input.nodes[3].name=input.nodes[1].name;
    input.edges.push({from:'store',to:'collect',label:'확정된 글 읽기',technology:'SQLite'},{from:'mcp',to:'collect',label:'저장 상태 전달'},{from:'collect',to:'mcp',label:'저장 준비 요청'});
    for(const e of input.edges)e.label+=' · 처음 선택한 대상과 처리 결과를 확인하는 관계 이름 '.repeat(3).trim();
    const a=await generate(input,d,t,'long-a'),b=await generate(input,d,t,'long-b');
    assert.equal(await readFile(a.output,'utf8'),await readFile(b.output,'utf8'));
  });
});

test('C4 malformed targets, roles, boundaries and layout injection fail without replacing prior output',async()=>{
  await sandbox(async(d,t)=>{
    for(const [i,alter]of [x=>x.edges[0].to='missing',x=>x.nodes[1].role='system',x=>x.nodes[2].id=x.nodes[1].id,x=>x.edges[0].to=x.boundary.id,x=>x.nodes[0].x=123].entries()){
      const input=container();alter(input);const source=join(d,'bad.json'),output=join(d,'old.svg');
      await writeFile(source,JSON.stringify(input));await writeFile(output,'old verified SVG');
      const result=await run(source,output,t);assert.notEqual(result.code,0,'case '+i);
      const error=json(result).error;assert.equal(error.code,'INVALID_INPUT');assert.ok(error.target);assert.ok(error.unchecked.length);
      assert.equal(await readFile(output,'utf8'),'old verified SVG');await clean(t);
    }
    const input=context();input.nodes.push({...input.nodes[1],id:'second-system'});
    await writeFile(join(d,'bad.json'),JSON.stringify(input));
    assert.notEqual((await run(join(d,'bad.json'),join(d,'bad.svg'),t)).code,0);
  });
});

test('C4 browser/font failure preserves existing output and releases invocation resources',async()=>{
  await sandbox(async(d,t)=>{
    const source=join(d,'input.json'),output=join(d,'existing.svg');await writeFile(source,JSON.stringify(container()));await writeFile(output,'old verified SVG');
    const result=await run(source,output,t,['--font','HstackFontThatDoesNotExist']);
    assert.notEqual(result.code,0);assert.equal(json(result).error.code,'FONT_UNAVAILABLE');
    assert.equal(await readFile(output,'utf8'),'old verified SVG');await clean(t);
  });
});

for(const mode of ['label-wire','label-boundary','cylinder-rim'])test('C4 detects serialized SVG text collision: '+mode,async()=>{
  await sandbox(async(d,t)=>{
    const source=join(d,'input.json'),output=join(d,'existing.svg'),log=join(d,'injected.jsonl');
    await writeFile(source,JSON.stringify(container()));await writeFile(output,'old verified SVG');
    const hook=new URL('./helpers/corrupt-c4.mjs',import.meta.url).href;
    const result=await run(source,output,t,[],{NODE_OPTIONS:`--import=${hook}`,DIAGRAM_C4_FAULT:mode,DIAGRAM_C4_FAULT_LOG:log});
    const injections=(await readFile(log,'utf8')).trim().split('\n').map(s=>JSON.parse(s));
    assert.deepEqual(injections,[{mode,changed:true}]);
    assert.notEqual(result.code,0,'Damaged text placement was accepted');
    const error=json(result).error;assert.ok(['LAYOUT_FAILED','VERIFICATION_FAILED'].includes(error.code));
    assert.ok(error.target);assert.ok(error.unchecked.includes('저장'));
    assert.equal(await readFile(output,'utf8'),'old verified SVG');await clean(t);
  });
});
