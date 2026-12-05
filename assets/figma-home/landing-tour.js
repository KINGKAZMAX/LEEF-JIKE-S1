(() => {
  'use strict';

  if (window !== window.top) return;

  const root = document.documentElement;
  const navbar = document.querySelector('.v5-nav');
  const prototype = document.getElementById('prototype-live-frame');
  const hardware = document.getElementById('hardware-live-frame');
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'landing-playback';
  control.setAttribute('data-landing-playback', '');
  document.body.prepend(control);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = ['wheel', 'pointerdown', 'keydown'];
  let playback;
  let started = false;
  let completed = false;
  let resumeOnReturn = false;
  let userInput = false;

  function wait(ms, signal, element, event) {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      function cleanup() {
        clearTimeout(timer);
        element?.removeEventListener(event, done);
        signal.removeEventListener('abort', abort);
      }
      function done() { cleanup(); resolve(); }
      function abort() { cleanup(); reject(signal.reason); }
      const timer = setTimeout(done, ms);
      element?.addEventListener(event, done, { once: true });
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  function scrollLimit() {
    return Math.max(0, document.scrollingElement.scrollHeight - root.clientHeight);
  }

  function destination(element, centered) {
    const box = element.getBoundingClientRect();
    const header = navbar.offsetHeight;
    const room = root.clientHeight - header;
    const gap = centered ? Math.max(8, (room - box.height) / 2) : 12;
    return Math.min(scrollLimit(), Math.max(0, scrollY + box.top - header - gap));
  }

  function travel(target, signal) {
    signal.throwIfAborted();
    const from = scrollY;
    const distance = target - from;
    if (Math.abs(distance) < 2) return Promise.resolve();

    const speed = root.clientWidth < 700 ? 310 : 440;
    const duration = Math.max(450, Math.abs(distance) * 1000 / speed);
    return new Promise((resolve, reject) => {
      let start;
      let frame = requestAnimationFrame(tick);
      function abort() {
        cancelAnimationFrame(frame);
        reject(signal.reason);
      }
      function tick(now) {
        start ??= now;
        const progress = Math.min(1, (now - start) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        scrollTo({ top: from + distance * eased, behavior: 'instant' });
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          signal.removeEventListener('abort', abort);
          resolve();
        }
      }
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  async function playWorkbench(signal) {
    if (location.origin === 'null') return;
    let guide = prototype.contentWindow?.LEEF?.v4?.guide;
    for (let attempt = 0; !guide && attempt < 24; attempt += 1) {
      await wait(250, signal);
      guide = prototype.contentWindow?.LEEF?.v4?.guide;
    }
    if (!guide) return;
    const stopGuide = () => guide.stop();
    signal.addEventListener('abort', stopGuide, { once: true });
    try {
      await guide.play('file');
    } finally {
      signal.removeEventListener('abort', stopGuide);
    }
  }

  async function showHardware(signal) {
    const viewer = hardware.contentDocument;
    if (!viewer?.querySelector('.controls:not([hidden])')) return;
    for (const view of ['front', 'side', 'home']) {
      viewer.querySelector('[data-view="' + view + '"]')?.click();
      await wait(1250, signal);
    }
  }

  async function showPrinciple(signal) {
    const dialog = document.querySelector('[data-info-section="principle"]');
    if (!dialog || dialog.open) return;
    const details = dialog.querySelector('details');
    const wasExpanded = details.open;
    const pageY = scrollY;
    dialog.addEventListener('close', () => {
      details.open = wasExpanded;
      dialog.scrollTop = 0;
    }, { once: true });
    dialog.showModal();
    if (scrollY !== pageY) scrollTo({ top: pageY, behavior: 'instant' });
    try {
      await wait(3200, signal);
      details.open = true;
      dialog.scrollTo({ top: dialog.scrollHeight, behavior: 'smooth' });
      await wait(3800, signal);
    } finally {
      if (!signal.aborted || document.hidden || reducedMotion.matches) {
        dialog.close();
        if (scrollY !== pageY) scrollTo({ top: pageY, behavior: 'instant' });
      } else if (dialog.open) {
        dialog.scrollTo({ top: dialog.scrollTop, behavior: 'instant' });
      }
    }
  }

  const checkpoints = [
    { selector: '.merge-hero', hold: 1750 },
    { selector: '#experience', hold: 850 },
    { selector: '#prototype-live-frame', centered: true, play: playWorkbench },
    { selector: '.leef-scenes', centered: true, play: (signal, scenes) => wait(39_000, signal, scenes, 'leef:scene-cycle') },
    { selector: '#features', hold: 1000 },
    { selector: '#context-cards', hold: 900 },
    ...[
      ['.case-understand-hardware', '.case-504-understand'],
      ['.case-restore-device', '.case-restore-504'],
      ['.case-sort-device', '.case-504-sort']
    ].map(([selector, article]) => ({
      selector,
      centered: true,
      play: signal => wait(30_000, signal, document.querySelector(article), 'leef:case-cycle')
    })),
    { selector: '#hardware', hold: 850 },
    { selector: '#hardware-film', centered: true, hold: 1700 },
    { selector: '.hardware-landing', centered: true, play: showHardware },
    { selector: '#hardware-gallery', hold: 1200 },
    { selector: '#appearance', hold: 1800 },
    { selector: '#v5-film-player', centered: true, hold: 6800 },
    { selector: '.v5-closing', hold: 1200, play: showPrinciple },
    { selector: '.v5-footer' }
  ];

  function updateControl() {
    const label = playback ? '暂停自动展示' : completed ? '重播自动展示' : started ? '继续自动展示' : '开始自动展示';
    control.textContent = label;
    control.title = label;
    control.hidden = reducedMotion.matches;
    control.toggleAttribute('data-playing', Boolean(playback));
    root.toggleAttribute('data-landing-playing', Boolean(playback));
  }

  function pause() {
    const active = playback;
    playback = undefined;
    active?.abort();
    updateControl();
  }

  async function start(replay = false) {
    if (playback || reducedMotion.matches || document.hidden || document.querySelector('dialog[open]')) return;
    const controller = new AbortController();
    const { signal } = controller;
    playback = controller;
    started = true;
    completed = false;
    updateControl();

    try {
      if (replay) await travel(0, signal);
      const startY = scrollY;
      const remaining = checkpoints.filter(({ selector, centered }) => {
        const element = document.querySelector(selector);
        return element && destination(element, centered) >= startY - 20;
      });
      for (const { selector, centered, hold, play } of remaining) {
        const element = document.querySelector(selector);
        await travel(Math.max(scrollY, destination(element, centered)), signal);
        if (play) await play(signal, element);
        if (hold) await wait(hold, signal);
      }
      await travel(scrollLimit(), signal);
      completed = true;
    } catch (error) {
      if (!signal.aborted) console.warn('LEEF 自动展示', error);
    } finally {
      if (playback === controller) {
        playback = undefined;
        updateControl();
      }
    }
  }

  function takeControl(event) {
    if (!event.isTrusted) return;
    const activatingControl = control.contains(event.target) &&
      (event.type === 'pointerdown' || (event.type === 'keydown' && ['Enter', ' '].includes(event.key)));
    if (activatingControl) return;
    userInput = true;
    resumeOnReturn = false;
    if (playback) pause();
  }

  function listen(documentOrFrame) {
    for (const name of events) {
      documentOrFrame.addEventListener(name, takeControl, { capture: true, passive: true });
    }
  }

  listen(document);
  for (const frame of [prototype, hardware]) {
    const listenInside = () => {
      if (frame.contentDocument) listen(frame.contentDocument);
    };
    frame.addEventListener('load', listenInside);
    listenInside();
  }

  control.addEventListener('click', () => {
    if (playback) pause();
    else start(completed || scrollY >= scrollLimit() - 2);
  });

  function startOnHome() {
    const atHome = !location.hash || location.hash === '#home';
    if (atHome && !started && !userInput && scrollY <= 8) start();
  }

  addEventListener('hashchange', () => {
    userInput = true;
    if (playback) pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resumeOnReturn = Boolean(playback);
      if (playback) pause();
    } else if (resumeOnReturn) {
      resumeOnReturn = false;
      start();
    } else {
      startOnHome();
    }
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && playback) pause();
    else updateControl();
  });

  updateControl();
  requestAnimationFrame(startOnHome);
})();
