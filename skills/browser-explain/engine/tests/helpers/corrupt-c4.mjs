// Producer fault injection: final SVG must be checked after serialization.
import cdp from '../../../scripts/cdp.cjs';
import {appendFile} from 'node:fs/promises';
const connect=cdp.connect.bind(cdp);
cdp.connect=async(...args)=>{
  const browser=await connect(...args),newPage=browser.newPage.bind(browser);
  browser.newPage=async(...args)=>{
    const page=await newPage(...args),evaluate=page.evaluate.bind(page);let injected=false;
    page.evaluate=async(fn,...values)=>{
      const result=await evaluate(fn,...values);
      if(injected||typeof result!=='string'||!result.startsWith('<svg'))return result;
      const mode=process.env.DIAGRAM_C4_FAULT;
      const damaged=await evaluate(({svg,mode})=>{
        const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
        const label=doc.querySelector('[data-edge-label-index]');
        let targets=[...label.querySelectorAll('tspan')];
        if(!targets.length)targets=[...label.querySelectorAll('text')];
        if(!targets.length)targets=[label];
        let x,y;
        if(mode==='label-wire'){
          const raw=doc.querySelector('path[data-edge-index]').getAttribute('d');
          const ns='http://www.w3.org/2000/svg',live=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
          path.setAttribute('d',raw);live.append(path);document.body.append(live);
          const p=path.getPointAtLength(path.getTotalLength()/2);x=p.x;y=p.y+4;live.remove();
        }else if(mode==='label-boundary'){
          const b=doc.querySelector('rect[data-boundary-id]');x=Number(b.getAttribute('x'));y=Number(b.getAttribute('y'))+Number(b.getAttribute('height'))/2;
        }else if(mode==='cylinder-rim'){
          const n=doc.querySelector('[data-node-id="store"]');
          const ellipse=n.querySelector('ellipse');
          const text=n.querySelector('text');targets=[...text.querySelectorAll('tspan')];if(!targets.length)targets=[text];
          if(ellipse){x=Number(ellipse.getAttribute('cx'));y=Number(ellipse.getAttribute('cy'))+Number(ellipse.getAttribute('ry'))+3;}
          else{
            const raw=n.querySelector('path').getAttribute('d').match(/[-+]?\d*\.?\d+/g).map(Number);x=raw[0]+100;y=raw[1]+10;
          }
        }else throw new Error('Unknown C4 producer fault');
        for(const t of targets){t.setAttribute('x',x);t.setAttribute('y',y);}
        return new XMLSerializer().serializeToString(doc.documentElement);
      },{svg:result,mode});
      injected=true;await appendFile(process.env.DIAGRAM_C4_FAULT_LOG,JSON.stringify({mode,changed:damaged!==result})+'\n');return damaged;
    };return page;
  };return browser;
};
