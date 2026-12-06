(() => {
  const viewport = document.querySelector('.leef-scenes');
  const scenes = Array.from(viewport.querySelectorAll('.leef-scene'));
  const controls = viewport.parentElement.querySelector('.leef-scene-controls');
  const buttons = Array.from(controls.querySelectorAll('[data-scene-index]'));
  const pause = controls.querySelector('[data-scene-pause]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sceneLengths = [10800, 11800, 12500];
  const transitionTime = 1050;
  const gsap = window.gsap;
  if (gsap) viewport.setAttribute('data-wheel-3d', '');
  let orbitTween;
  let active = 0;
  let visible = false;
  let paused = false;
  let playReduced = false;
  let runningSince = null;
  let remaining = sceneLengths[0];
  let timer;
  let settleTimer;
  let pointerStart;

  function allowPlayback() {
    return visible && !document.hidden && !paused && (!reduceMotion.matches || playReduced);
  }

  function refreshPlayback() {
    const running = allowPlayback();
    viewport.toggleAttribute('data-paused', !running);
    pause.textContent = paused || (reduceMotion.matches && !playReduced) ? '播放' : '暂停';
    pause.setAttribute('aria-pressed', String(paused || (reduceMotion.matches && !playReduced)));
    if (!running && runningSince !== null) {
      remaining = Math.max(0, remaining - (performance.now() - runningSince));
      runningSince = null;
      clearTimeout(timer);
    }
    if (running && runningSince === null) {
      runningSince = performance.now();
      timer = setTimeout(() => {
        if (active === scenes.length - 1) viewport.dispatchEvent(new Event('leef:scene-cycle'));
        show(active + 1, 1);
      }, remaining);
    }
  }

  function settle() {
    clearTimeout(settleTimer);
    orbitTween?.kill();
    orbitTween = undefined;
    scenes.forEach((scene, index) => {
      scene.removeAttribute('data-entering');
      scene.removeAttribute('data-leaving');
      scene.removeAttribute('data-orbiting');
      if (gsap) gsap.set(scene, {clearProps:'transform,opacity'});
      if (index !== active) {
        scene.hidden = true;
        scene.removeAttribute('data-playing');
      }
    });
  }

  function turnOnArc(outgoing, incoming, direction) {
    const way = direction > 0 ? 1 : -1;
    const radius = viewport.clientWidth * .68;
    const sweep = Math.PI * .39;
    const progress = { value: 0 };
    outgoing.setAttribute('data-orbiting', '');
    incoming.setAttribute('data-orbiting', '');
    function pose(scene, theta) {
      const depth = Math.cos(theta);
      gsap.set(scene, {
        x: Math.sin(theta) * radius,
        y: (1 - depth) * viewport.clientHeight * .13,
        z: (depth - 1) * radius,
        rotationY: theta * 180 / Math.PI,
        opacity: Math.max(0, (depth - Math.cos(sweep)) / (1 - Math.cos(sweep))),
        transformOrigin: '50% 50%'
      });
    }
    function render() {
      pose(outgoing, -way * sweep * progress.value);
      pose(incoming, way * sweep * (1 - progress.value));
    }
    render();
    orbitTween = gsap.to(progress, {value:1, duration:transitionTime/1000,
      ease:'power2.inOut', onUpdate:render, onComplete:settle});
  }

  function show(next, direction) {
    const index = (next + scenes.length) % scenes.length;
    if (index === active) return;
    clearTimeout(timer);
    settle();
    const outgoing = scenes[active];
    outgoing.removeAttribute('data-active');
    outgoing.setAttribute('aria-hidden','true');
    active = index;
    const incoming = scenes[active];
    incoming.hidden = false;
    incoming.setAttribute('data-active','');
    incoming.removeAttribute('aria-hidden');
    incoming.setAttribute('data-playing','');
    buttons.forEach((button, position) => button.setAttribute('aria-pressed', String(position === active)));
    if (reduceMotion.matches) {
      settle();
    } else if (gsap) {
      turnOnArc(outgoing, incoming, direction);
    } else {
      const way = direction > 0 ? 'next' : 'previous';
      incoming.dataset.entering = way;
      outgoing.dataset.leaving = way;
      settleTimer = setTimeout(settle, 780);
    }
    remaining = sceneLengths[active];
    runningSince = null;
    refreshPlayback();
  }

  new ResizeObserver(([entry]) => viewport.style.setProperty('--scene-scale', entry.contentRect.width / 1440)).observe(viewport);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refreshPlayback();
  }, { threshold: .22 }).observe(viewport);

  controls.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button === pause) {
      if (reduceMotion.matches && !playReduced) playReduced = true;
      else paused = !paused;
      refreshPlayback();
    } else if (button.hasAttribute('data-scene-index')) {
      const index = Number(button.dataset.sceneIndex);
      show(index, index - active);
    } else {
      const step = Number(button.dataset.sceneStep);
      show(active + step, step);
    }
  });

  viewport.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    show(active + step, step);
  });
  viewport.addEventListener('pointerdown', event => { pointerStart = [event.clientX, event.clientY]; });
  viewport.addEventListener('pointercancel', () => { pointerStart = undefined; });
  viewport.addEventListener('pointerup', event => {
    if (!pointerStart) return;
    const dx = event.clientX - pointerStart[0];
    const dy = event.clientY - pointerStart[1];
    pointerStart = undefined;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      const step = dx < 0 ? 1 : -1;
      show(active + step, step);
    }
  });
  document.addEventListener('visibilitychange', refreshPlayback);
  reduceMotion.addEventListener('change', () => {
    playReduced = false;
    refreshPlayback();
  });
  scenes[0].setAttribute('data-playing','');
  refreshPlayback();
})();

(() => {
  document.querySelector('[data-restore-task]')?.addEventListener('click', () => {
    window.LeefPrototypeMirror?.focusFile('fig','work');
  });
})();

(() => {
  const cases = document.getElementById('context-cards');
  const landing = document.querySelector('.hardware-landing');
  const iframe = landing.querySelector('iframe');
  const desktop = matchMedia('(min-width: 1050px) and (prefers-reduced-motion: no-preference)');
  let pending = 0;
  let ready = false;
  let flying = false;
  let dockReady = false;
  const parkedDock = document.createElement('img');
  parkedDock.className = 'hardware-dock-waiting';
  parkedDock.alt = '';
  parkedDock.setAttribute('aria-hidden','true');
  landing.prepend(parkedDock);
  function dockLoaded() {
    if (!parkedDock.naturalWidth) return;
    dockReady = true;
    landing.setAttribute('data-dock-ready','');
    schedule();
  }
  parkedDock.addEventListener('load', dockLoaded);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== iframe.contentWindow ||
        event.data?.type !== 'leef-hardware-dock-preview') return;
    const image = event.data.dataUrl;
    if (typeof image === 'string' && image.startsWith('data:image/png;base64,')) {
      parkedDock.src = image;
      if (parkedDock.complete) dockLoaded();
    }
  });
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const ease = (value) => value * value * (3 - 2 * value);

  function send(active, progress = 0) {
    iframe.contentWindow?.postMessage({type:'leef-hardware-journey', active, progress,
      separateDock: dockReady}, location.origin);
  }

  function update() {
    pending = 0;
    const vh = innerHeight;
    const end = cases.querySelector('.case-sort-end');
    const flightStart = end?.getClientRects().length ? end : cases.querySelector('.case-sort') || cases;
    const casesTop = flightStart.getBoundingClientRect().top;
    const slot = landing.getBoundingClientRect();
    const startY = vh * .67;
    const dockY = Math.min(vh * .57, vh - slot.height * .55);
    const canFly = desktop.matches && ready && casesTop < startY && slot.top > dockY;
    if (!canFly) {
      if (flying) send(false);
      flying = false;
      landing.removeAttribute('data-in-flight');
      iframe.inert = false;
      return;
    }
    const distance = slot.top - casesTop + startY - dockY;
    const trip = clamp((startY - casesTop) / Math.max(1, distance));
    const settle = ease(clamp((trip - .75) / .25));
    const enter = ease(clamp(trip * 10));
    const viewportWidth = document.documentElement.clientWidth;
    const flyingScale = Math.min(2 * (.32 + .06 * enter), viewportWidth / (3 * slot.width));
    const scale = flyingScale * (1 - settle) + settle;
    const right = viewportWidth - slot.width * scale - 12;
    const x = right + (slot.left - right) * settle;
    const floatingY = vh * (.30 + .19 * trip) - slot.height * scale / 2;
    const y = floatingY + (slot.top - floatingY) * settle;
    for (const [name,value] of Object.entries({width:slot.width+'px',height:slot.height+'px',x:x+'px',y:y+'px',scale,opacity:enter})) {
      landing.style.setProperty('--flight-'+name, value);
    }
    landing.setAttribute('data-in-flight','');
    iframe.inert = true;
    flying = true;
    send(true, ease(trip));
  }

  function schedule() {
    if (!pending) pending = requestAnimationFrame(update);
  }
  function loaded() {
    ready = true;
    dockReady = false;
    landing.removeAttribute('data-dock-ready');
    iframe.contentWindow?.postMessage({type:'leef-hardware-dock-request'}, location.origin);
    schedule();
  }
  iframe.addEventListener('load', loaded);
  if (iframe.contentDocument?.readyState === 'complete' && iframe.contentDocument.URL !== 'about:blank') loaded();
  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule);
  desktop.addEventListener('change', schedule);
  new ResizeObserver(schedule).observe(landing);
  schedule();
})();
