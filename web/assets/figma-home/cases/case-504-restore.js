(() => {
  const article = document.querySelector('.case-restore-504');
  if (!article) return;
  const device = article.querySelector('.case-restore-device');
  const screen = article.querySelector('[data-case-live="restore"]');
  const key = article.querySelector('[data-case-restore-action]');
  const screenHit = article.querySelector('[data-case-restore-screen-action]');
  // Project the live 512 × 512 UI onto the actual LCD quadrilateral in the
  // original photograph. Keep the exact uploaded composite before interaction.
  function alignLCD() {
    const scale = device.clientWidth / 841;
    if (!scale) return;
    screen.style.transform = 'matrix3d(' + [
      0.445493993, -0.204410403, 0, -0.000028915 / scale,
      0.259138399, 0.308262837, 0, -0.000046882 / scale,
      0, 0, 1, 0,
      165 * scale, 215 * scale, 0, 1
    ].join(',') + ')';
  }
  alignLCD();
  new ResizeObserver(alignLCD).observe(device);
  const activate = () => {
    alignLCD();
    article.setAttribute('data-restore-interacting', '');
  };
  key.addEventListener('click', activate);
  let queued = false;
  function openFromImage() {
    if (article.hasAttribute('data-restore-interacting')) return;
    if (key.disabled) {
      queued = true;
      screenHit.setAttribute('aria-busy', 'true');
      return;
    }
    queued = false;
    screenHit.removeAttribute('aria-busy');
    key.click();
  }
  screenHit.addEventListener('click', openFromImage);
  new MutationObserver(() => {
    if (queued && !key.disabled) openFromImage();
  }).observe(key, {attributes: true, attributeFilter: ['disabled']});
  article.querySelector('[data-case-restore-reset]').addEventListener('click', () => {
    queued = false;
    screenHit.removeAttribute('aria-busy');
    article.removeAttribute('data-restore-interacting');
  });
})();
