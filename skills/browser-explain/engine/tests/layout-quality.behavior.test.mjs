import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {sandbox,run,json,clean} from './helpers/component.mjs';
const fixture=JSON.parse(await readFile(new URL('./fixtures/book-container.json',import.meta.url),'utf8'));
// The reported example has 4,572px of caller wires and 14 bends before improvement.
// A 15% reduction makes a material difference beyond measurement jitter; 10 bends
// requires eliminating unnecessary turns, not merely shrinking every gap.
function metrics(svg, ids){
 let length=0,bends=0,count=0;
 for(const tag of svg.matchAll(/<path\b[^>]*data-edge-index="\d+"[^>]*>/g)){
  const a=tag[0].match(/data-from="([^"]+)"/)[1],b=tag[0].match(/data-to="([^"]+)"/)[1];
  if(!ids.includes(a)&&!ids.includes(b))continue;
  const pts=[...tag[0].match(/\sd="([^"]+)"/)[1].matchAll(/[ML]\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  assert.ok(pts.length>=2);count++;bends+=pts.length-2;
  for(let i=1;i<pts.length;i++)length+=Math.abs(pts[i][0]-pts[i-1][0])+Math.abs(pts[i][1]-pts[i-1][1]);
 }
 return {length,bends,count};
}
for(const variant of ['original','renamed-reordered'])test('C4 CLI reduces unnecessary caller detours: '+variant,async()=>{
 await sandbox(async(d,t)=>{
  const input=structuredClone(fixture);let ids=['agent','browser'];
  if(variant==='renamed-reordered'){
   const map=new Map(input.nodes.map((n,i)=>[n.id,'node-'+i]));
   input.nodes.forEach((n,i)=>{n.id=map.get(n.id);n.name='구성 요소 '+i;});
   input.edges.forEach(e=>{e.from=map.get(e.from);e.to=map.get(e.to);});
   ids=ids.map(i=>map.get(i));input.nodes.reverse();input.edges.reverse();
  }
  const src=join(d,'in.json'),out=join(d,'out.svg');await writeFile(src,JSON.stringify(input));
  const result=await run(src,out,t);assert.equal(result.code,0,result.stderr);assert.equal(json(result).ok,true);
  const svg=await readFile(out,'utf8'),m=metrics(svg,ids);
  assert.equal(m.count,4);assert.ok(m.length<=3886,JSON.stringify(m));assert.ok(m.bends<=10,JSON.stringify(m));
  assert.equal((svg.match(/data-edge-label-index=/g)||[]).length,input.edges.length);
  await clean(t);
 });
});
