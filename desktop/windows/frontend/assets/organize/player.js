(() => {
  'use strict';

  const frames = window.LeefOrganizeFrames;
  const speech = window.LeefScreenSpeech;
  const isBubble = layer => layer.key.includes('智能体气泡');
  const noticeText = { A01: '这些文件可能属于同一项工作', B01: '我可以帮你按照工作情境整理' };
  const base = new URL('art/', document.currentScript.src);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const images = new Map();
  const encoded = id => id.replace(/[^a-z0-9]/gi, '-') + '.png';
  const size = 512;
  const standard = t => {
    let lo = 0, hi = 1;
    const x = (u, a, b) => 3*(1-u)**2*u*a + 3*(1-u)*u*u*b + u**3;
    for(let i=0;i<10;i++){const m=(lo+hi)/2;if(x(m,.42,.58)<t)lo=m;else hi=m;}
    return x((lo+hi)/2,0,1);
  };
  const lerp = (a,b,t) => a+(b-a)*t;

  function image(id) {
    if (!id) return undefined;
    if (!images.has(id)) {
      const bitmap = new Image();
      const ready = new Promise(resolve => {
        bitmap.onload = bitmap.onerror = resolve;
        bitmap.src = new URL(encoded(id), base).href;
      });
      images.set(id, {bitmap, ready});
    }
    return images.get(id);
  }

  function preload(key) {
    return Promise.all(frames[key].layers.filter(layer=>layer.asset&&!isBubble(layer)).map(layer=>image(layer.asset).ready));
  }

  // Original Figma timeline track values. Bubble runs once per entry.
  const alertBubble = [[0,0,16],[450,0,16],[750,1,0],[3750,1,0],[4070,0,8]];
  const strategyBubble = [[0,0,14],[340,1,0],[3620,1,0],[4000,0,8]];
  const aReminder = [[0,0,22],[340,1,0]];
  const bReminder = [...aReminder,[4070,1,0],[4410,0,0]];
  const fileFan = {
    '文件 03 · 后': [0,4.24264,6,4.24264,0,-4.24264,-6,-4.24264,0],
    '文件 02 · 中': [0,2.18205,0,-5.26795,-10.53589,-12.71795,-10.53589,-5.26795,0],
    '文件 01 · 前': [0,-2.607,-8.9,-15.193,-17.8,-15.193,-8.9,-2.607,0]
  };
  function motion(key, layer, elapsed) {
    if (reduced.matches && !isBubble(layer)) return [1,0];
    const part = layer.key;
    if(key==='A02'){
      const name=part.split('/').at(-1).split('#')[0];
      const values=fileFan[name];
      if(values){
        const frame=Math.max(0,elapsed)%4800/600;
        const index=Math.floor(frame), local=frame-index;
        return [1,lerp(values[index],values[index+1],local)];
      }
    }
    const timeline = part.includes('智能体气泡') ? (key.endsWith('01') ? alertBubble : strategyBubble)
      : !part.startsWith('Motion /') ? null : key[0]==='A' ? aReminder : bReminder;
    if (!timeline) return [1,0];
    const next = timeline.findIndex(([at])=>at>elapsed);
    if (next<1) return timeline.at(-1).slice(1);
    const [start,a,y]=timeline[next-1], [end,b,z]=timeline[next];
    const t=(elapsed-start)/(end-start);
    const ease=b>a?1-(1-t)**2:b<a?t**2:t;
    return [lerp(a,b,ease),lerp(y,z,ease)];
  }

  function text(ctx,s,x,y,max,sz,color='#fff',bold=false,align='left'){
    ctx.fillStyle=color;ctx.font=(bold?'700 ':'400 ')+sz+'px "Noto Sans SC","PingFang SC","Noto Sans CJK SC",sans-serif';
    ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y,max);
  }

  const deviceHoldMs = 550;
  const isStrategy = key => /(?:10|11|12)$/.test(key || '');

  function strategyHint(key) {
    if (!isStrategy(key)) return;
    return key.endsWith('11')
      ? '左右滑动或短按两侧按键切换。长按 AI 左键使用当前规则，长按右键设置规则。'
      : '左右滑动或短按两侧按键切换。长按 AI 左键确认当前策略。';
  }

  function create({canvas,onPaint=()=>{},onState=()=>{}}) {
    const ctx=canvas.getContext('2d');
    let key, serial=0, raf, previous, entered=0, duration=0, pointer;
    let ruleOptions=new Set(['保留原文件名']), scope='desktop', completion;
    let ignoreTap=false, sourceFiles;
    const layout = k => frames[k];
    const progress = () => ({key,scope,ruleOptions:[...ruleOptions],completion,files:sourceFiles});
    function draw(layer, box, alpha, elapsed, state) {
      if (isBubble(layer)||(!layer.asset&&!layer.text)||alpha<=0) return;
      const [visibility,dy]=motion(state,layer,elapsed);
      if(visibility<=0)return;
      const [x,y,w,h]=box;
      ctx.globalAlpha=alpha*visibility;
      if(sourceFiles&&state==='B02'&&layer.key.endsWith('/文字#1')){
        text(ctx,'有'+sourceFiles.length+'个待整理文件',x+w/2,y+dy+23,w,32,'#fff',true,'center');
        text(ctx,'按照工作情境分类',x+w/2,y+dy+66,w,20,'#fff',true,'center');
      }else if(layer.text){
        layer.text.forEach((line,i)=>text(ctx,line,x+w/2,y+dy+16+i*24,w,layer.text.length>1?20:24,'#f7ebff',false,'center'));
      }else{
        const art=image(layer.asset)?.bitmap;
        if(art?.naturalWidth)ctx.drawImage(art,x,y+dy,w,h);
      }
      ctx.globalAlpha=1;
    }

    function drawSpeech(state, elapsed, alpha = 1) {
      const layer = layout(state).layers.find(item => isBubble(item) && item.key.includes('LEEF 对话'));
      if (!layer) return;
      const alert = state.endsWith('01');
      const lines = alert ? [sourceFiles
        ? (state === 'A01' ? '你有 ' : '有 ') + sourceFiles.length + ' 个文件可以整理'
        : noticeText[state]] : layer.text;
      if (!lines?.length) return;
      const [opacity, slide] = motion(state, layer, elapsed);
      speech.paint(ctx, { lines, top: 118.5, tailX: 425, alpha: alpha * opacity,
        dy: reduced.matches ? 0 : slide + speech.drift(elapsed) });
    }

    function interpolated(from,to,t,oldElapsed){
      const old=new Map(layout(from).layers.map(layer=>[layer.key,layer]));
      const next=new Map(layout(to).layers.map(layer=>[layer.key,layer]));
      for (const layer of old.values()) {
        if(!next.has(layer.key))draw(layer,layer.box,(1-t)*layer.opacity,oldElapsed,from);
      }
      for (const dst of next.values()) {
        const src=old.get(dst.key);
        if(!src){draw(dst,dst.box,t*dst.opacity,0,to);continue;}
        const box=dst.box.map((n,i)=>lerp(src.box[i],n,t));
        if(src.asset===dst.asset&&src.text?.join()===dst.text?.join())draw(dst,box,lerp(src.opacity,dst.opacity,t),oldElapsed,from);
        else {
          if(src.asset||src.text)draw(src,box,(1-t)*src.opacity,oldElapsed,from);
          if(dst.asset||dst.text)draw(dst,box,t*dst.opacity,0,to);
        }
      }
      drawSpeech(from,oldElapsed,1-t);
    }

    function liveDetails(){
      if(key.endsWith('15')){
        for(const hit of layout(key).links.filter(r=>r.action==='SET_VARIABLE')){
          if(!ruleOptions.has(hit.name))continue;
          const [x,y,w,h]=hit.rect;
          ctx.strokeStyle='#d9c6ff';ctx.lineWidth=2;
          ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,18);ctx.stroke();
        }
      }
      if(key.endsWith('30')&&completion){
        const {count,groups,renamed}=completion;
        ctx.fillStyle='#000';ctx.fillRect(34,38,330,73);
        text(ctx,'已整理 '+count+' 个文件',35,55,325,27,'#fff',true);
        text(ctx,'分为 '+groups+' 组 · 改名 '+renamed+' 个',35,88,325,19,'#cbc5dd');
      }
    }

    function render(now) {
      if(!key)return;
      ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,size,size);
      const elapsed=Math.max(0,now-entered);
      const transition=Boolean(previous&&elapsed<duration);
      if(transition)interpolated(previous.key,key,standard(elapsed/duration),Math.max(0,now-previous.entered));
      else {
        previous=null;
        for(const layer of layout(key).layers)draw(layer,layer.box,layer.opacity,elapsed-duration,key);
        drawSpeech(key,elapsed-duration);
        liveDetails();
      }
      onPaint(canvas);
      const animated=key==='A02'?Infinity:/01$/.test(key)?4650:/1[01]$/.test(key)?4300:0;
      if(transition||((!reduced.matches||animated!==Infinity)&&elapsed<duration+animated))raf=requestAnimationFrame(render);
    }

    async function go(target,ms=0) {
      if(!frames[target])return false;
      const token=++serial;
      const prior=key;
      if(target.endsWith('01')){scope=target[0]==='A'?'downloads':'desktop';completion=undefined;}
      if(target==='B03')scope='project';
      if(target==='B02')scope='desktop';
      if(target.endsWith('30')&&prior) {
        const spec=window.LeefOrganizeDemo.filesFor(prior,sourceFiles);
        completion={count:spec.groups.reduce((n,g)=>n+g.files.length,0),groups:spec.groups.length,
          renamed:spec.groups.flatMap(g=>g.files).filter(f=>f.name!==f.original).length};
      }
      await preload(target);
      if(token!==serial)return false;
      cancelAnimationFrame(raf);
      previous=prior?{key:prior,entered}:null;
      key=target;entered=performance.now();duration=prior&&!reduced.matches?ms:0;
      onState(progress());render(entered);
      return true;
    }

    function startRoute(route, files) {
      if (!['A','B'].includes(route) || !files.length) return false;
      sourceFiles = files;
      return go(route+'01');
    }

    function addFile({name,type,task}){
      if(sourceFiles)sourceFiles=[...sourceFiles,{name,type,task}];
    }

    function act(link){
      if(!link)return false;
      if(link.to){
        if(link.to==='A04'&&sourceFiles?.length<4)return false;
        go(link.to,link.ms);
        return true;
      }
      if(link.action==='SET_VARIABLE'&&link.trigger==='ON_CLICK'){
        if(ruleOptions.has(link.name))ruleOptions.delete(link.name);else ruleOptions.add(link.name);
        onState(progress());cancelAnimationFrame(raf);render(performance.now());
        return true;
      }
      return false;
    }

    function input(code,shift=false){
      if(!key)return false;
      const keys=shift?[16,code]:[code];
      return act(layout(key).links.find(r=>r.trigger==='ON_KEY_DOWN'&&r.value.length===keys.length&&keys.every(k=>r.value.includes(k))));
    }

    function deviceInput(code, heldMs = 0) {
      return input(code, isStrategy(key) && heldMs >= deviceHoldMs);
    }

    function bindDeviceKey(button, code, fallback) {
      let press;
      button.addEventListener('pointerdown', event => {
        if (event.button === 0) press = key ? { key, started: performance.now() } : undefined;
      });
      button.addEventListener('pointerup', event => {
        if (event.button === 0 && press) press.heldMs = performance.now() - press.started;
      });
      for (const type of ['pointerleave', 'pointercancel']) {
        button.addEventListener(type, () => { press = undefined; });
      }
      button.addEventListener('click', event => {
        const gesture = press;
        press = undefined;
        if (!key) {
          if (!gesture) fallback?.(event);
        } else if (event.detail === 0 || gesture?.key === key) {
          deviceInput(code, event.detail === 0 ? 0 : gesture.heldMs ?? 0);
        }
      });
    }

    function keyboard(e) {
      if(!key||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return false;
      const code={a:65,s:83,enter:13,arrowleft:65,arrowright:83}[e.key.toLowerCase()];
      if(e.key==='Escape'){e.preventDefault();close();return true;}
      if(!code)return false;
      e.preventDefault();
      if(!e.repeat)input(code,e.shiftKey);
      return true;
    }

    function hit(x,y,kind){
      return layout(key)?.links.filter(r=>r.trigger===kind&&r.rect).sort((a,b)=>a.rect[2]*a.rect[3]-b.rect[2]*b.rect[3]).find(r=>{
        const [left,top,w,h]=r.rect;
        return x>=left&&x<=left+w&&y>=top&&y<=top+h;
      });
    }

    function tap(point){
      if(ignoreTap){ignoreTap=false;return false;}
      return act(hit(point.x,point.y,'ON_CLICK'));
    }

    function start(point) {
      if(!key)return false;
      ignoreTap=false;
      pointer={...point,at:performance.now()};
      return true;
    }

    function end(point,cancelled) {
      if(!pointer)return false;
      const start=pointer;pointer=null;
      if(cancelled)return false;
      const dx=point.x-start.x,dy=point.y-start.y;
      if(isStrategy(key)&&Math.abs(dx)>=28&&Math.abs(dx)>Math.abs(dy)) {
        ignoreTap=true;
        input(dx>0?65:83);
        return true;
      }
      if(Math.hypot(dx,dy)<20&&performance.now()-start.at>=420){
        const pressed=act(hit(start.x,start.y,'MOUSE_DOWN'));
        if(pressed)ignoreTap=true;
        return pressed;
      }
      return false;
    }

    function close(){
      serial++;cancelAnimationFrame(raf);key=undefined;previous=null;pointer=null;sourceFiles=undefined;ruleOptions=new Set(['保留原文件名']);onState(null);
    }

    return {go,startRoute,addFile,start,end,tap,keyboard,input,deviceInput,bindDeviceKey,close,get key(){return key;},get state(){return key?progress():null;}};
  }

  function mount({screen,onState}) {
    const layer=document.createElement('div');
    layer.className='leef-function-one leef-organize-screen';layer.hidden=true;
    layer.tabIndex=0;layer.setAttribute('role','region');layer.setAttribute('aria-label','LEEF 文件整理');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const controls=document.createElement('div');controls.className='leef-function-one-controls';
    layer.append(canvas,controls);screen.append(layer);
    const player=create({canvas,onState(snapshot){
      layer.hidden=!snapshot;layer.dataset.frame=snapshot?.key||'';
      controls.replaceChildren();
      if(snapshot){
        const frame=frames[snapshot.key];
        canvas.setAttribute('role','img');canvas.setAttribute('aria-label',frame.title);
        const clicks=frame.links.filter(r=>r.trigger==='ON_CLICK'&&r.rect);
        for(const hit of clicks){
          const [x,y,w,h]=hit.rect,button=document.createElement('button');
          button.type='button';button.setAttribute('aria-label',/^[AB][0-9]{2} ·/.test(hit.name)?'继续':hit.name);
          Object.assign(button.style,{left:x/size*100+'%',top:y/size*100+'%',width:w/size*100+'%',height:h/size*100+'%'});
          button.addEventListener('click',event=>{if(event.detail===0)player.start({x:x+w/2,y:y+h/2});player.tap({x:x+w/2,y:y+h/2});});
          controls.append(button);
        }
      }
      onState?.(snapshot);
    }});
    const point=e=>{const b=layer.getBoundingClientRect();return {x:(e.clientX-b.left)*size/b.width,y:(e.clientY-b.top)*size/b.height};};
    let pointerId;
    layer.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0){pointerId=e.pointerId;player.start(point(e));}});
    for(const name of ['pointerup','pointercancel','pointerleave'])layer.addEventListener(name,e=>{
      if(e.pointerId!==pointerId)return;
      pointerId=undefined;
      if(player.end(point(e),name!=='pointerup'))e.preventDefault();
    });
    layer.addEventListener('keydown',e=>player.keyboard(e));
    return Object.assign(player,{layer});
  }

  window.LeefOrganize = {create,mount,strategyHint};
})();
