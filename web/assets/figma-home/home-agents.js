(() => {
  'use strict';

  const agent = document.querySelector('.leef-agent-interactive');
  if (!agent) return;

  const heading = agent.parentElement;
  const directions = {
    ArrowLeft: [-8, 0],
    ArrowRight: [8, 0],
    ArrowUp: [0, -8],
    ArrowDown: [0, 8],
  };
  let x = 0;
  let y = 0;
  let drag;
  let blinkTimer;

  function place(nextX, nextY) {
    const bounds = agent.getBoundingClientRect();
    const zone = heading.getBoundingClientRect();
    const sideLimit = Math.min(38, bounds.width * .35);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const left = Math.max(10, zone.left);
    const right = Math.min(document.documentElement.clientWidth - 10, zone.right);

    x = clamp(nextX, Math.min(0, Math.max(-sideLimit, left - bounds.left + x)),
      Math.max(0, Math.min(sideLimit, right - bounds.right + x)));
    y = clamp(nextY, Math.min(0, Math.max(-16, zone.top - bounds.top + y)),
      Math.max(0, Math.min(16, zone.bottom - bounds.bottom + y)));
    agent.style.setProperty('--leef-agent-x', `${x}px`);
    agent.style.setProperty('--leef-agent-y', `${y}px`);
  }

  agent.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, startX: event.clientX - x, startY: event.clientY - y };
    agent.setPointerCapture(event.pointerId);
  });

  agent.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    place(event.clientX - drag.startX, event.clientY - drag.startY);
  });

  agent.addEventListener('lostpointercapture', () => { drag = undefined; });

  agent.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      place(0, 0);
      return;
    }
    const step = directions[event.key];
    if (!step) return;
    event.preventDefault();
    place(x + step[0], y + step[1]);
  });

  agent.addEventListener('click', () => {
    clearTimeout(blinkTimer);
    agent.dataset.blink = '';
    blinkTimer = setTimeout(() => { delete agent.dataset.blink; }, 280);
  });
  window.addEventListener('resize', () => place(x, y));
})();
