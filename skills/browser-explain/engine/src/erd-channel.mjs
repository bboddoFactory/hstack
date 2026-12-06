// Channel items represent one pair, passing line or shared-end trunk.
export function gutters({columns, depth, tables, pins, relations, input, measured, spend}) {
  const gutters = Array.from({length:columns.length + 1}, (_, i) => ({index:i - 1, items:[], stubs:[]}));
  const channel = pin => depth[pin.table] + (pin.side < 0 ? -1 : 0);
  const bank = pin => pin.side > 0 ? 'L' : 'R';
  const groups = new Map();
  const itemFor = (g, kind, ids) => {
    spend('gutters');
    const item = {kind, ids, L:[], R:[], g}; g.items.push(item); return item;
  };
  const add = (item, side, y, ids) => { const pin={y,ids}; item[side].push(pin); item.g.stubs.push({side,y,ids}); return pin; };
  for (const pin of pins.values()) if (pin.entries.length > 1) {
    const ids = pin.entries.map(e => relations[e.ri].id), g = gutters[channel(pin) + 1];
    const item = itemFor(g, 'trunk', ids); item.pin = pin; item.root=add(item, bank(pin), pin.y, ids); groups.set(pin.key, item);
  }
  const plans = [];
  for (const r of relations) {
    const a = groups.get(r.from.key), b = groups.get(r.to.key);
    if (a && b) {
      const left=a.g.index !== b.g.index ? (a.g.index < b.g.index ? a : b) : bank(a.pin) === 'L' && bank(b.pin) === 'R' ? a : bank(b.pin) === 'L' && bank(a.pin) === 'R' ? b : a;
      const right=left === a ? b : a;
      plans.push({r,a,b,item:left,rung:{left,right,g:left.g}});
      continue;
    }
    const anchor = a || b, g = anchor?.g || gutters[channel(r.from) + 1];
    const firstChannel=channel(r.from), lastChannel=channel(r.to);
    if (firstChannel !== lastChannel) {
      const remote=channel(r.from) === g.index ? r.to : r.from;
      const target=channel(remote), direction=Math.sign(target-g.index);
      for (let c=g.index+direction; direction > 0 ? c<=target : c>=target; c+=direction) {
        const pass=itemFor(gutters[c+1], 'pass', [r.id]);
        add(pass,'L',remote.y,[r.id]); add(pass,'R',remote.y,[r.id]);
      }
    }
    const item = anchor || itemFor(g, 'pair', [r.id]);
    if (!a) add(item, bank(r.from), r.from.y, [r.id]);
    if (!b) add(item, bank(r.to), r.to.y, [r.id]);
    plans.push({r, item, a, b});
  }
  function jogHeight(desired, intervals) {
    spend('jogHeight');
    return [desired,...intervals.flat()].filter(v => intervals.every(([lo,hi]) => v <= lo || v >= hi))
      .sort((a,b) => Math.abs(a-desired)-Math.abs(b-desired) || b-a)[0];
  }
  function carriers() {
    // Both shared ends are joined by a separate rung for each relation.
    for (const [i, plan] of plans.entries()) if (plan.rung) {
      const {g,left,right}=plan.rung, m=measured.labels[i], change=input.relations[i].change;
      const width=(m ? Math.ceil(m.width)+16 : 0)+(m && change ? 8 : 0)+(change ? measured.badges[change] : 0);
      const height=Math.max(m ? m.rows*18+4+(m.pill ? 6 : 0) : 0,change ? 24 : 0);
      const radius=height ? height/2+4 : 8, desired=(left.pin.y+right.pin.y)/2;
      const involved=gutters.filter(ch => ch.index >= left.g.index && ch.index <= right.g.index);
      const intervals=involved.flatMap(ch => ch.stubs).filter(p => !p.ids.includes(plan.r.id)).map(p => [p.y-radius,p.y+radius]);
      for (const prev of g.jogs || []) { const d=height && prev.height ? (height+prev.height)/2+4 : radius+prev.height/2; intervals.push([prev.y-d,prev.y+d]); }
      const y=jogHeight(desired,intervals);
      const tag={id:plan.r.id,y,width,height,g};
      (g.jogs ||= []).push(tag); if (left.g === right.g) (g.must ||= []).push([left,right]);
      for (let c=left.g.index+1;c<right.g.index;c++) { const pass=itemFor(gutters[c+1],'pass',[plan.r.id]); add(pass,'L',y,[plan.r.id]); add(pass,'R',y,[plan.r.id]); }
      left.R.push({y,ids:[plan.r.id]}); right.L.push({y,ids:[plan.r.id]});
      if (height) {
        left.L.push({y:y-height/2,ids:[plan.r.id],reserved:true},{y:y+height/2,ids:[plan.r.id],reserved:true});
        right.R.push({y:y-height/2,ids:[plan.r.id],reserved:true},{y:y+height/2,ids:[plan.r.id],reserved:true});
        plan.tag=tag;
      }
      plan.rung.y=y;
    }
    // Reserve names in the bank lane before assigning tracks.
    for (const g of gutters) g.lanes={L:[],R:[]};
    for (const [i, plan] of plans.entries()) {
      spend('carriers');
      const m=measured.labels[i], change=input.relations[i].change;
      if ((!m && !change) || plan.rung) continue;
      const labelWidth=m ? Math.ceil(m.width)+16 : 0;
      const width=labelWidth+(m && change ? 8 : 0)+(change ? measured.badges[change] : 0);
      const height=Math.max(m ? m.rows*18+4+(m.pill ? 6 : 0) : 0, change ? 24 : 0);
      const candidates=[];
      for (const [which, pin, group] of [['from',plan.r.from,plan.a],['to',plan.r.to,plan.b]]) {
        if (group) continue;
        const side=bank(pin), others=plan.item.g.stubs.filter(p => p.side === side && !(p.y === pin.y && p.ids.length === 1 && p.ids[0] === plan.r.id) && !(p.ids.length > 1 && p.ids.includes(plan.r.id)));
        const clearance=Math.min(Infinity,...others.map(p => Math.abs(pin.y-p.y)));
        if (clearance >= height/2+3) candidates.push({which,side,pin,clearance});
      }
      candidates.sort((a,b) => b.clearance-a.clearance || (a.which === 'from' ? -1 : 1));
      if (candidates.length) {
        const c=candidates[0], tag={id:plan.r.id,side:c.side,y:c.pin.y,width,height,g:plan.item.g};
        tag.g.lanes[tag.side].push(tag); plan.tag=tag;
      } else if (plan.item.kind === 'pair') {
        const g=plan.item.g, desired=(plan.r.from.y+plan.r.to.y)/2, radius=height/2+4;
        const intervals=g.stubs.map(p => [p.y-radius,p.y+radius]);
        for (const previous of g.jogs || []) intervals.push([previous.y-(previous.height+height)/2-4, previous.y+(previous.height+height)/2+4]);
        const y=jogHeight(desired,intervals);
        const tag={id:plan.r.id,y,width,height,g};
        (g.jogs ||= []).push(tag); plan.tag=tag; plan.item.block=tag;
        plan.item.L.push({y,ids:[plan.r.id]}); plan.item.R.push({y,ids:[plan.r.id]});
      } else {
        const trunk=plan.item, g=trunk.g, pin=plan.a ? plan.r.to : plan.r.from, side=bank(pin);
        const at=trunk[side].findIndex(p => p.y === pin.y && p.ids.length === 1 && p.ids[0] === plan.r.id);
        if (at >= 0) trunk[side].splice(at,1);
        const stub=g.stubs.findIndex(p => p.side === side && p.y === pin.y && p.ids.length === 1 && p.ids[0] === plan.r.id);
        if (stub >= 0) g.stubs.splice(stub,1);
        const desired=(pin.y+trunk.pin.y)/2, radius=height/2+4;
        const intervals=g.stubs.filter(p => !p.ids.includes(plan.r.id)).map(p => [p.y-radius,p.y+radius]);
        for (const previous of g.jogs || []) { const d=(previous.height+height)/2+4; intervals.push([previous.y-d,previous.y+d]); }
        const y=jogHeight(desired,intervals);
        const branch=itemFor(g,'half',[plan.r.id]); add(branch,side,pin.y,[plan.r.id]);
        const left=side === 'L' ? branch : trunk, right=side === 'L' ? trunk : branch;
        left.R.push({y,ids:[plan.r.id]}); right.L.push({y,ids:[plan.r.id]});
        for (const item of [left,right]) item.L.push({y:y-height/2,ids:[plan.r.id],reserved:true},{y:y+height/2,ids:[plan.r.id],reserved:true});
        const tag={id:plan.r.id,y,width,height,g}; (g.jogs ||= []).push(tag); (g.must ||= []).push([left,right]);
        plan.tag=tag; plan.detached={left,right,g,branch,trunk,pin,y};
      }
    }
  }
  carriers();
  // Two independent branches on opposite banks must not appear as one line.
  for (const trunk of groups.values()) {
    const g=trunk.g;
    for (;;) {
      const conflict=trunk.L.flatMap(a => trunk.R.map(b => [a,b])).find(([a,b]) =>
        !a.reserved && !b.reserved && !a.ids.some(id => b.ids.includes(id)) && Math.abs(a.y-b.y)<8);
      if (!conflict) break;
      const stub=conflict.slice().reverse().find(p => p.ids.length === 1 && plans.some(plan => plan.item === trunk && !plan.rung && !plan.detached && plan.r.id === p.ids[0]));
      if (!stub) break;
      const plan=plans.find(p => p.item === trunk && !p.rung && !p.detached && p.r.id === stub.ids[0]);
      const pin=plan.a ? plan.r.to : plan.r.from, side=bank(pin);
      trunk[side].splice(trunk[side].indexOf(stub),1);
      const intervals=g.stubs.map(p => [p.y-8,p.y+8]);
      for (const tag of g.jogs || []) { const d=tag.height/2+8; intervals.push([tag.y-d,tag.y+d]); }
      const y=jogHeight((pin.y+trunk.pin.y)/2,intervals);
      const branch=itemFor(g,'half',[plan.r.id]); branch[side].push(stub);
      const left=side === 'L' ? branch : trunk, right=side === 'L' ? trunk : branch;
      left.R.push({y,ids:[plan.r.id]}); right.L.push({y,ids:[plan.r.id]});
      (g.must ||= []).push([left,right]); (g.jogs ||= []).push({y,height:0});
      plan.detached={left,right,g,branch,trunk,pin,y};
    }
  }
  function lanes() {
    for (const g of gutters) for (const side of ['L','R']) {
      const placed=[];
      spend('lanes');
      for (const tag of g.lanes[side].sort((a,b) => a.y-b.y)) {
        let offset=0;
        for (const old of placed.filter(x => Math.abs(x.y-tag.y) < (x.height+tag.height)/2+4).sort((a,b) => a.offset-b.offset)) {
          if (offset+tag.width+4 <= old.offset) break;
          offset=Math.max(offset,old.offset+old.width+4);
        }
        tag.offset=offset; placed.push(tag);
      }
      g.lanes[side].width=Math.max(0,...placed.map(t => t.offset+t.width));
    }
  }
  lanes();
  function tracks(items) {
    const placed=[];
    spend('tracks');
    for (const item of items) {
      item.track=Math.max(-1,...placed.filter(o => item.lo < o.hi+30 && o.lo < item.hi+30).map(o => o.track+(o.block ? 1 : 0)))+1;
      placed.push(item);
    }
  }
  function order() {
    for (const g of gutters) {
      for (const item of g.items) {
        const ys = [...item.L,...item.R].map(p => p.y); item.lo = Math.min(...ys); item.hi = Math.max(...ys);
      }
      const shared = (a,b) => a.some(id => b.includes(id));
      const pairCost = (a,b) => {
        spend('order');
        if (g.must?.some(([left,right]) => a === right && b === left)) return Infinity;
        let cost = 0;
        for (const p of a.R) for (const q of b.L) if (!shared(p.ids,q.ids) && Math.abs(p.y-q.y) < 8) return Infinity;
        for (const p of a.R) if (p.y > b.lo && p.y < b.hi && !shared(p.ids,b.ids)) cost++;
        for (const p of b.L) if (p.y > a.lo && p.y < a.hi && !shared(p.ids,a.ids)) cost++;
        return cost;
      };
      const priority = [...g.items].sort((a,b) => (b.kind === 'trunk') - (a.kind === 'trunk') || (a.kind === 'trunk' ? (b.L.length+b.R.length)-(a.L.length+a.R.length) : 0) || (b.hi-b.lo)-(a.hi-a.lo));
      const order = [];
      const bestInsert = (item, minimum = 0) => {
        const before=order.map(other => pairCost(other,item));
        const after=order.map(other => pairCost(item,other));
        let cost=after.reduce((sum,v) => sum+(Number.isFinite(v) ? v : 0),0);
        let forbidden=after.filter(v => !Number.isFinite(v)).length;
        let best=Infinity, at=-1;
        for (let k=0;k<=order.length;k++) {
          if (k >= minimum && !forbidden && cost < best) { best=cost; at=k; }
          if (k === order.length) break;
          if (Number.isFinite(after[k])) cost-=after[k]; else forbidden--;
          if (Number.isFinite(before[k])) cost+=before[k]; else forbidden++;
        }
        if (at >= 0) order.splice(at,0,item);
        return at;
      };
      for (const item of priority) {
        if (bestInsert(item) >= 0) continue;
        if (item.kind === 'trunk') {
          let placedTrunk=false;
          for (const side of ['L','R']) {
            for (const stub of [...item[side]]) {
              if (stub.reserved || stub.ids.length !== 1) continue;
              const plan=plans.find(p => p.item === item && !p.rung && !p.detached && p.r.id === stub.ids[0]);
              if (!plan) continue;
              const pin=plan.a ? plan.r.to : plan.r.from;
              if (bank(pin) !== side || pin.y !== stub.y) continue;
              item[side].splice(item[side].indexOf(stub),1);
              const ys=[...item.L,...item.R].map(p => p.y); item.lo=Math.min(...ys); item.hi=Math.max(...ys);
              const desired=(pin.y+item.pin.y)/2;
              const intervals=g.stubs.filter(p => !p.ids.includes(plan.r.id)).map(p => [p.y-8,p.y+8]);
              for (const tag of g.jogs || []) { const d=tag.height/2+8; intervals.push([tag.y-d,tag.y+d]); }
              const y=jogHeight(desired,intervals);
              const branch={kind:'half',ids:[plan.r.id],g,L:[],R:[]}; branch[side].push(stub);
              const left=side === 'L' ? branch : item, right=side === 'L' ? item : branch;
              left.R.push({y,ids:[plan.r.id]}); right.L.push({y,ids:[plan.r.id]});
              const by=[...branch.L,...branch.R].map(p => p.y); branch.lo=Math.min(...by); branch.hi=Math.max(...by);
              const ty=[...item.L,...item.R].map(p => p.y); item.lo=Math.min(...ty); item.hi=Math.max(...ty);
              (g.must ||= []).push([left,right]);
              plan.detached={left,right,g,branch,trunk:item,pin,y}; priority.push(branch);
              if (bestInsert(item) >= 0) { placedTrunk=true; break; }
            }
            if (placedTrunk) break;
          }
          if (placedTrunk) continue;
          throw new Error('줄기 단자를 분리한 뒤에도 순서를 정하지 못했습니다.');
        }
        if (item.kind === 'pair' && item.block) {
          const plan=plans.find(p => p.item === item), tag=item.block;
          const leftPin=bank(plan.r.from) === 'L' ? plan.r.from : plan.r.to;
          const rightPin=leftPin === plan.r.from ? plan.r.to : plan.r.from;
          if (bank(leftPin) !== 'L' || bank(rightPin) !== 'R') throw new Error('이름 꺾음의 단자 방향을 정하지 못했습니다.');
          const intervals=g.stubs.map(p => [p.y-8,p.y+8]);
          for (const other of g.jogs || []) { const d=other.height/2+8; intervals.push([other.y-d,other.y+d]); }
          const yL=jogHeight(tag.y-tag.height/2-8,intervals);
          const yR=jogHeight(tag.y+tag.height/2+8,[...intervals,[yL-8,yL+8]]);
          const L={y:leftPin.y,ids:item.ids}, R={y:rightPin.y,ids:item.ids};
          const left={kind:'half',ids:item.ids,g,L:[L],R:[{y:yL,ids:item.ids}],lo:Math.min(L.y,yL),hi:Math.max(L.y,yL)};
          const mid={...item,L:[{y:yL,ids:item.ids}],R:[{y:yR,ids:item.ids}],lo:Math.min(yL,yR,tag.y-tag.height/2),hi:Math.max(yL,yR,tag.y+tag.height/2)};
          const right={kind:'half',ids:item.ids,g,L:[{y:yR,ids:item.ids}],R:[R],lo:Math.min(R.y,yR),hi:Math.max(R.y,yR)};
          const a=bestInsert(left), b=a >= 0 ? bestInsert(mid,a+1) : -1, c=b >= 0 ? bestInsert(right,b+1) : -1;
          if (c < 0) throw new Error('이름 꺾음의 순서를 정하지 못했습니다.');
          plan.item=mid; plan.doubleParts={left,mid,right,yL,yR};
          g.stubs.push({side:'L',y:yL,ids:item.ids},{side:'R',y:yR,ids:item.ids});
          (g.jogs ||= []).push({y:yL,height:0},{y:yR,height:0});
          continue;
        }
        if (item.kind !== 'pair' || item.L.length !== 1 || item.R.length !== 1) throw new Error('통로의 충돌 순서를 정하지 못했습니다.');
        const desired=(item.L[0].y+item.R[0].y)/2;
        const intervals=g.stubs.map(p => [p.y-8,p.y+8]);
        for (const tag of g.jogs || []) { const d=tag.height/2+8; intervals.push([tag.y-d,tag.y+d]); }
        const y=jogHeight(desired,intervals);
        const left={...item, L:item.L, R:[{y,ids:item.ids}], lo:Math.min(item.L[0].y,y), hi:Math.max(item.L[0].y,y)};
        const right={...item, L:[{y,ids:item.ids}], R:item.R, lo:Math.min(item.R[0].y,y), hi:Math.max(item.R[0].y,y)};
        const at=bestInsert(left);
        if (at < 0 || bestInsert(right,at+1) < 0) throw new Error('충돌 꺾음 순서 배정 실패');
        const plan=plans.find(p => p.item === item); plan.parts={left,right,y};
        g.stubs.push({side:'L',y,ids:item.ids});
      }
      tracks(order);
      const trackCount = Math.max(-1,...order.map(i => i.track+(i.block ? 1 : 0))) + 1;
      const lw=g.lanes.L.width, rw=g.lanes.R.width;
      const gaps=order.filter(item => item.block).map(item => ({track:item.track,extra:item.block.width}));
      for (const p of plans.filter(p => (p.rung?.g === g || p.detached?.g === g) && p.tag && !p.tag.side)) gaps.push({track:(p.rung || p.detached).left.track,extra:p.tag.width});
      // Opposite-bank stubs on the same row must have a visible break, not merely avoid overlapping.
      const breaks=[];
      for (const a of order) for (const b of order) {
        if (a.track >= b.track) continue;
        if (a.L.some(p => !p.reserved && b.R.some(q => !q.reserved && !shared(p.ids,q.ids) && Math.abs(p.y-q.y) < 8))) breaks.push([a.track,b.track]);
      }
      const offsets=[];
      for (let t=0;t<trackCount;t++) {
        offsets[t]=t ? offsets[t-1]+12+gaps.filter(gap => gap.track === t-1).reduce((sum,gap) => sum+gap.extra,0) : 0;
        for (const [a,b] of breaks) if (b === t) offsets[t]=Math.max(offsets[t],offsets[a]+60);
      }
      const trackOffset = track => offsets[track] ?? (offsets.at(-1)+12+gaps.filter(gap => gap.track === track-1).reduce((sum,gap) => sum+gap.extra,0));
      const trailing=Math.max(0,...plans.filter(p => p.rung?.g === g && p.rung.right.g !== g && p.tag && p.rung.left.track === trackCount-1).map(p => p.tag.width+12));
      const trackWidth=trackCount ? trackOffset(trackCount-1)+trailing : 0;
      Object.assign(g,{order,trackOffset,trackWidth,lw,rw});
      g.needed=order.length ? 88+lw+rw+(lw ? 8 : 0)+(rw ? 8 : 0)+trackWidth : 0;
      g.width=g.index >= 0 && g.index < columns.length - 1 ? Math.max(60,g.needed) : g.needed;
    }
  }
  order();
  function place() {
    spend('place');
    let x=80+gutters[0].width;
    for (const [c,col] of columns.entries()) {
      for (const i of col) tables[i].x=x;
      x+=Math.max(...col.map(i => tables[i].width))+gutters[c+1].width;
    }
    for (const pin of pins.values()) pin.x=pin.side > 0 ? tables[pin.table].x+tables[pin.table].width : tables[pin.table].x;
    for (const g of gutters) {
      const left=g.index >= 0 ? Math.max(...columns[g.index].map(i => tables[i].x+tables[i].width)) : null;
      const right=g.index+1 < columns.length ? Math.min(...columns[g.index+1].map(i => tables[i].x)) : null;
      const start=left !== null ? left+44+g.lw+(g.lw ? 8 : 0) : right-44-g.rw-(g.rw ? 8 : 0)-g.trackWidth;
      for (const item of g.order) {
        item.x=start+g.trackOffset(item.track);
        if (item.block) { item.x2=start+g.trackOffset(item.track+1); item.block.x=item.x+6; }
      }
      for (const p of plans.filter(p => (p.rung?.g === g || p.detached?.g === g) && p.tag && !p.tag.side)) p.tag.x=(p.rung || p.detached).left.x+6;
      for (const tag of g.lanes.L) tag.x=left+40+tag.offset;
      for (const tag of g.lanes.R) tag.x=right-40-tag.offset-tag.width;
    }
  }
  place();
  function emit() {
    spend('emit');
    const trunks = [];
    for (const item of groups.values()) {
      const pin=item.pin, t=item.x;
      const ys=[...item.L,...item.R].filter(p => !p.reserved).map(p => p.y);
      const joins=[...item.L,...item.R].filter(p => !p.reserved && p !== item.root).map(p => [t,p.y]);
      trunks.push({change:pin.change,fade:pin.fade,relations:item.ids,points:[[pin.x,pin.y],[t,pin.y],[t,Math.min(...ys)],[t,Math.max(...ys)]],joins});
    }
    const routes = plans.map(({r,item,a,b,parts,rung,detached,doubleParts}) => {
      if (doubleParts) {
        const {left,mid,right,yL,yR}=doubleParts, y=mid.block.y;
        let points=[[bank(r.from) === 'L' ? r.from.x : r.to.x,bank(r.from) === 'L' ? r.from.y : r.to.y],[left.x,bank(r.from) === 'L' ? r.from.y : r.to.y],[left.x,yL],[mid.x,yL],[mid.x,y],[mid.x2,y],[mid.x2,yR],[right.x,yR],[right.x,bank(r.from) === 'R' ? r.from.y : r.to.y],[bank(r.from) === 'R' ? r.from.x : r.to.x,bank(r.from) === 'R' ? r.from.y : r.to.y]];
        if (bank(r.from) === 'R') points=points.reverse();
        return {id:r.id,change:r.change,fade:r.fade,points};
      }
      if (detached) {
        const {branch,trunk,pin,y}=detached;
        let points=[[trunk.x,y],[branch.x,y],[branch.x,pin.y],[pin.x,pin.y]];
        if (!a) points=points.reverse();
        return {id:r.id,change:r.change,fade:r.fade,points};
      }
      if (rung) return {id:r.id,change:r.change,fade:r.fade,points:[[a.x,rung.y],[b.x,rung.y]]};
      if (item.block) {
        const first=bank(r.from) === 'L' ? item.x : item.x2;
        const last=bank(r.from) === bank(r.to) ? (first === item.x ? item.x2 : item.x) : (bank(r.to) === 'R' ? item.x2 : item.x);
        const y=item.block.y;
        return {id:r.id,change:r.change,fade:r.fade,points:[[r.from.x,r.from.y],[first,r.from.y],[first,y],[last,y],[last,r.to.y],[r.to.x,r.to.y]]};
      }
      if (parts) {
        const fromLeft=bank(r.from) === 'L', first=fromLeft ? parts.left : parts.right, last=fromLeft ? parts.right : parts.left;
        const points=[[r.from.x,r.from.y],[first.x,r.from.y],[first.x,parts.y],[last.x,parts.y],[last.x,r.to.y],[r.to.x,r.to.y]];
        return {id:r.id,change:r.change,fade:r.fade,points};
      }
      const t=item.x;
      const points = a ? [[t,r.to.y],[r.to.x,r.to.y]] : b ? [[r.from.x,r.from.y],[t,r.from.y]] : [[r.from.x,r.from.y],[t,r.from.y],[t,r.to.y],[r.to.x,r.to.y]];
      return {id:r.id, change:r.change, fade:r.fade, points};
    });
    const tags = new Map(plans.filter(p => p.tag).map(p => [p.r.id,{x:p.tag.x,y:p.tag.y-p.tag.height/2,width:p.tag.width,height:p.tag.height,id:p.r.id}]));
    return {routes,trunks,tags};
  }
  return emit();
}
