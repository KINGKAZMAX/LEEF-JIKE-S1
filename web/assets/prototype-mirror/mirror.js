(() => {
  'use strict';

  const experience = document.getElementById('experience');
  const dialog = document.getElementById('prototype-mirror');
  const frame = document.getElementById('prototype-live-frame');
  const opener = document.getElementById('open-complete-prototype');
  const closer = document.getElementById('close-complete-prototype');
  const homeGuide = document.querySelector('[data-home-workbench-guide]');
  const fullHash = '#experience-full';
  let monitor;
  let guideObserver;
  let ready = false;
  let pending = [];

  function scrollToExperience() {
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    experience.scrollIntoView({ block: 'start', behavior });
  }

  function connect() {
    monitor?.disconnect();
    guideObserver?.disconnect();
    const child = frame.contentWindow;
    const main = child.document.querySelector('.v4-prototype-main');
    ready = Boolean(main && child.LEEF?.v4);
    if (!ready) return;

    child.document.documentElement.toggleAttribute('data-prototype-expanded', dialog.open);
    const childGuide = child.document.querySelector('[data-demo-guide]');
    if (homeGuide && childGuide) {
      child.document.documentElement.setAttribute('data-home-workbench-guide', '');
      const syncGuide = () => {
        homeGuide.querySelectorAll('[data-guide]').forEach(button => {
          const counterpart = childGuide.querySelector('[data-guide="' + button.dataset.guide + '"]');
          button.setAttribute('aria-pressed', counterpart?.getAttribute('aria-pressed') || 'false');
        });
      };
      guideObserver = new MutationObserver(syncGuide);
      guideObserver.observe(childGuide, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
      syncGuide();
    }
    const measure = () => frame.style.setProperty('--prototype-height', Math.ceil(main.getBoundingClientRect().height) + 'px');
    monitor = new ResizeObserver(measure);
    monitor.observe(main);
    measure();

    const queued = pending;
    pending = [];
    for (const action of queued) action(child.LEEF);
  }

  function run(action) {
    if (ready) action(frame.contentWindow.LEEF);
    else pending.push(action);
  }

  homeGuide?.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const selector = button.hasAttribute('data-reset-example')
      ? '[data-demo-guide] [data-reset-example]'
      : '[data-demo-guide] [data-guide="' + button.dataset.guide + '"]';
    run(() => frame.contentDocument.querySelector(selector)?.click());
  });

  function focusFile(id, view) {
    run(({ model, demo }) => {
      model.selection = new Set([id]);
      demo.takeover(id);
      demo.tab = view;
      demo.openContext();
    });
    scrollToExperience();
  }

  function matchLocation() {
    if (location.hash === fullHash && !dialog.open) dialog.showModal();
    else if (location.hash !== fullHash && dialog.open) dialog.close();
    frame.contentDocument?.documentElement.toggleAttribute('data-prototype-expanded', dialog.open);
  }

  frame.addEventListener('load', connect);
  connect();

  if (typeof dialog.showModal === 'function' && !opener.href.includes('full=1')) {
    opener.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState(null, '', fullHash);
      matchLocation();
    });
    closer.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      frame.contentDocument?.documentElement.removeAttribute('data-prototype-expanded');
      if (location.hash === fullHash) {
        history.replaceState(null, '', '#experience');
        opener.focus({ preventScroll: true });
        scrollToExperience();
      }
    });
    addEventListener('hashchange', matchLocation);
    matchLocation();
  }

  window.LeefPrototypeMirror = { run, focusFile, scrollToExperience };
})();
