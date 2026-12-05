(() => {
  'use strict';
  const api = window.LeefCasePreview, scripts = window.LeefCaseTourScripts;
  if (!api || !scripts) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const galleryDialog = document.querySelector('#case-gallery-dialog');
  const specs = [
    ['understand','.case-504-understand','.case-understand-stage','.case-understand-hardware'],
    ['restore','.case-restore-504','.case-restore-scene','.case-restore-device'],
    ['sort','.case-504-sort','.case-sort-layout','.case-sort-device']
  ].map(([name, article, scene, anchor]) => ({name, root: document.querySelector(article), scene: document.querySelector(scene), anchor: document.querySelector(anchor), paused: reduce.matches, until: 0})).filter(spec => spec.root && spec.scene && scripts[spec.name]);
  if (!specs.length) return;
  const cursor = document.createElement('div');
  cursor.className = 'case-tour-cursor'; cursor.setAttribute('aria-hidden','true');
  cursor.innerHTML = '<svg viewBox="0 0 28 31" fill="none"><path d="M4 3V25L10 19.5L15 29L19 27L14.5 18L23 17.5Z" fill="#211736" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg><span class="case-tour-ripple"></span>';
  document.body.append(cursor);
  let active, resumeTimer, target;
  const onScreen = el => {
    const box = el.getBoundingClientRect();
    return box.width && box.height && box.bottom > 72 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  };
  function position(el, instant=false) {
    if (!el?.isConnected || !onScreen(el)) { cursor.removeAttribute('data-visible'); return; }
    const box = el.getBoundingClientRect();
    const x = Math.min(innerWidth - 12, Math.max(4, box.left + box.width/2));
    const y = Math.min(innerHeight - 18, Math.max(74, box.top + box.height/2));
    if (instant) cursor.style.transition = 'none';
    cursor.style.transform = `translate3d(${x-4}px,${y-3}px,0)`;
    cursor.setAttribute('data-visible','');
    if (instant) { cursor.getBoundingClientRect(); cursor.style.removeProperty('transition'); }
  }
  function wait(ms, signal) {
    signal.throwIfAborted();
    return new Promise((resolve,reject)=> {
      const stop = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(()=>{signal.removeEventListener('abort',stop); resolve();},ms);
      signal.addEventListener('abort',stop,{once:true});
    });
  }
  function stop() {
    if (!active) return;
    const {spec,controller}=active; active = null; controller.abort();
    spec.root.classList.remove('case-tour-active');
    target = null; cursor.removeAttribute('data-visible'); cursor.removeAttribute('data-click');
  }
  async function run(spec) {
    const controller = new AbortController(), {signal} = controller;
    const session = {spec,controller}; active=session; spec.root.classList.add('case-tour-active');
    if (spec.name==='sort') spec.root.setAttribute('data-interacted','');
    const point = async (element,duration=500) => {
      signal.throwIfAborted();
      if (!element) throw new Error('演示控件未加载');
      target = element; position(target); await wait(duration,signal);
    };
    const click = async (element,activate) => {
      await point(element); signal.throwIfAborted();
      cursor.removeAttribute('data-click'); cursor.getBoundingClientRect(); cursor.setAttribute('data-click','');
      await wait(95,signal);
      if (activate) await activate(); else element.click();
      await wait(350,signal);
    };
    const until = async (predicate,timeout=6000) => {
      const end = performance.now()+timeout;
      while (!predicate()) {
        signal.throwIfAborted();
        if (performance.now()>end) throw new Error('演示状态未及时加载');
        await wait(100,signal);
      }
      signal.throwIfAborted();
    };
    try {
      await wait(650,signal);
      while (!signal.aborted) {
        await scripts[spec.name]({point,click,wait:ms=>wait(ms,signal),until},api);
        spec.root.dispatchEvent(new Event('leef:case-cycle'));
        await wait(1200,signal);
      }
    } catch (error) {
      if (!signal.aborted) {
        console.warn('LEEF case tour:',spec.name,error.message);
        stop(); spec.until=performance.now()+3500; schedule();
      }
    } finally {
      if (active===session) stop();
    }
  }
  // Start only the most-visible scene, without scrolling or moving the real pointer.
  function candidate() {
    if (document.hidden || galleryDialog?.open) return;
    const vh=innerHeight, vw=innerWidth, now=performance.now();
    let best,score=0;
    for (const s of specs) {
      if(s.paused || now<s.until) continue;
      const b=s.scene.getBoundingClientRect();
      // Do not play while only the title or bottom edge of a case is visible.
      const focus=(s.anchor || s.scene).getBoundingClientRect();
      const focusY=focus.top+focus.height/2;
      if(focusY < 72 || focusY > vh) continue;
      const area=Math.max(0,Math.min(b.bottom,vh)-Math.max(b.top,72))*Math.max(0,Math.min(b.right,vw)-Math.max(b.left,0));
      const ratio=area/Math.max(1,Math.min(b.height,vh-72)*Math.min(b.width,vw));
      if(ratio<.32)continue;
      if(area>score){best=s;score=area;}
    }
    return best;
  }
  function schedule() {
    clearTimeout(resumeTimer);
    const chosen=candidate();
    if (active && active.spec!==chosen) stop();
    if (chosen && !active) run(chosen);
    else if(!active && specs.some(s=>!s.paused&&s.until>performance.now())) resumeTimer=setTimeout(schedule,1000);
  }
  let frame;
  function viewportChanged() {
    if(frame) return;
    frame=requestAnimationFrame(()=>{ frame=0; if(target)position(target,true); schedule(); });
  }
  function controlLabel(spec) {
    spec.control.textContent=spec.paused?'自动演示 · 播放':'自动演示 · 暂停';
    spec.control.setAttribute('aria-pressed',String(spec.paused));
    spec.control.setAttribute('aria-label',spec.paused?'播放自动交互演示':'暂停自动交互演示');
  }
  for (const spec of specs) {
    const control=document.createElement('button'); control.type='button'; control.className='case-tour-control';
    spec.control=control; controlLabel(spec);
    spec.scene.append(control);
    const interrupt = event => {
      if(!event.isTrusted || control.contains(event.target))return;
      // Real clicks, touch, or keyboard/hover on a control take priority.
      if(event.type==='pointerover' && (document.documentElement.hasAttribute('data-landing-playing') || !event.target.closest('button,.case-live-screen')))return;
      if(event.type==='wheel' && !event.target.closest('.case-live-screen,.case-understand-support-gallery'))return;
      spec.until=performance.now()+9000;
      if(active?.spec===spec)stop();
      schedule();
    };
    ['pointerdown','pointerover','keydown','wheel'].forEach(name=>spec.root.addEventListener(name,interrupt,{capture:true,passive:true}));
    control.addEventListener('click',()=>{ spec.paused=!spec.paused;spec.until=0;controlLabel(spec);schedule(); });
  }
  const observer=new IntersectionObserver(schedule,{threshold:[0,.15,.3,.5,.7,.9]});
  specs.forEach(s=>observer.observe(s.scene));
  addEventListener('scroll',viewportChanged,{passive:true}); addEventListener('resize',viewportChanged,{passive:true});
  document.addEventListener('visibilitychange',schedule);
  if(galleryDialog)new MutationObserver(schedule).observe(galleryDialog,{attributes:true,attributeFilter:['open']});
  reduce.addEventListener('change',()=>{ specs.forEach(s=>{s.paused=reduce.matches;controlLabel(s);});schedule(); });
  schedule();
})();
