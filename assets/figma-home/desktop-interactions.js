(() => {
  'use strict';

  const demo = window.LEEF?.demo;
  if (!demo || !document.documentElement.hasAttribute('data-figma-514-workbench')) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dock = demo.$('.lx-dock');
  const items = Array.from(dock.querySelectorAll('.lx-dock-item'), button => ({
    button,
    icon: button.firstElementChild,
  }));
  const dockButtons = new Map(items.map(({ button }) => [button.dataset.app, button]));
  const minimized = new Map();
  const playing = new Map();
  let dockFrame = 0;
  let cursorX;

  // Adapt the supplied ysun.me Dock's cosine falloff and stable slot spacing
  // to the dimensions of LEEF's scaled desktop.
  function magnifyDock() {
    dockFrame = 0;
    const desktopScale = demo.scale || 1;
    const placements = items.map(({ button, icon }) => {
      const rect = button.getBoundingClientRect();
      const slotWidth = button.offsetWidth * desktopScale;
      const distance = Math.abs(cursorX - (rect.left + rect.width / 2));
      const range = slotWidth * (200 / 48);
      const scale = distance < range ? 1 + .5 * Math.cos(Math.PI / 2 * distance / range) : 1;
      return { scale, expansion: slotWidth * (scale - 1), lift: (1 - scale) * icon.offsetHeight / 2 };
    });
    let offset = -placements.reduce((total, placement) => total + placement.expansion, 0) / 2;

    items.forEach(({ button, icon }, index) => {
      const { scale, expansion, lift } = placements[index];
      button.style.transform = 'none';
      icon.style.pointerEvents = 'none';
      icon.style.transition = 'scale 120ms ease-out, translate 120ms ease-out';
      icon.style.scale = String(scale);
      icon.style.translate = `${(offset + expansion / 2) / desktopScale}px ${lift}px`;
      offset += expansion;
    });
  }

  function resetDock() {
    cancelAnimationFrame(dockFrame);
    dockFrame = 0;
    for (const { button, icon } of items) {
      button.style.removeProperty('transform');
      icon.style.removeProperty('scale');
      icon.style.removeProperty('translate');
      icon.style.removeProperty('pointer-events');
    }
  }

  dock.addEventListener('pointermove', event => {
    if (reducedMotion.matches || event.pointerType === 'touch') return;
    cursorX = event.clientX;
    if (!dockFrame) dockFrame = requestAnimationFrame(magnifyDock);
  });
  dock.addEventListener('pointerleave', resetDock);
  dock.addEventListener('pointercancel', resetDock);
  addEventListener('blur', resetDock);

  function dockKeyframe(win, button) {
    const windowRect = win.getBoundingClientRect();
    const dockRect = button.getBoundingClientRect();
    const desktopScale = demo.scale || 1;
    const x = (dockRect.left + dockRect.width / 2 - windowRect.left - windowRect.width / 2) / desktopScale;
    const y = (dockRect.top + dockRect.height / 2 - windowRect.top - windowRect.height / 2) / desktopScale;
    return {
      transform: `translate(${x}px, ${y}px) scale(${dockRect.width / windowRect.width}, ${dockRect.height / windowRect.height})`,
      opacity: .2,
    };
  }

  const windowKeyframe = { transform: 'none', opacity: 1 };

  function animateWindow(win, surface, frames) {
    const animation = surface.animate(frames, { duration: 280, easing: 'cubic-bezier(.22,.8,.28,1)' });
    playing.set(win, animation);
    const cleanup = () => {
      if (surface !== win) surface.remove();
      if (playing.get(win) === animation) playing.delete(win);
    };
    animation.finished.then(cleanup, cleanup);
  }

  demo.desktopMotion = {
    closeWindow(win, app) {
      minimized.delete(win);
      playing.get(win)?.cancel();
      const button = dockButtons.get(app);
      if (!button || win.hidden || reducedMotion.matches) return;

      const destination = dockKeyframe(win, button);
      const ghost = win.cloneNode(true);
      ghost.removeAttribute('data-win');
      ghost.removeAttribute('id');
      ghost.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.pointerEvents = 'none';
      ghost.style.animation = 'none';
      win.after(ghost);

      minimized.set(win, button);
      animateWindow(win, ghost, [windowKeyframe, destination]);
    },

    restoreWindow(win) {
      const button = minimized.get(win);
      minimized.delete(win);
      if (!button || reducedMotion.matches) return;
      playing.get(win)?.cancel();
      queueMicrotask(() => {
        if (!win.hidden) animateWindow(win, win, [dockKeyframe(win, button), windowKeyframe]);
      });
    },
  };

  function resetMotion() {
    resetDock();
    minimized.clear();
    playing.forEach(animation => animation.cancel());
    playing.clear();
  }

  demo.model.addEventListener('change', event => {
    if (event.detail === 'reset') resetMotion();
  });
  reducedMotion.addEventListener('change', event => {
    if (event.matches) resetMotion();
  });
})();
