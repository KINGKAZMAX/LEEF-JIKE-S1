(() => {
  const dialogs = new Map(Array.from(document.querySelectorAll('[data-info-section]'), dialog => [dialog.dataset.infoSection, dialog]));
  for (const dialog of dialogs.values()) {
    dialog.querySelector('.figma-info-close').addEventListener('click', () => dialog.close());
  }

  document.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const current = link.closest('.figma-info-dialog');
    const dialog = dialogs.get(link.hash.slice(1));
    if (dialog && typeof dialog.showModal === 'function') {
      event.preventDefault();
      if (current && current !== dialog) current.close();
      if (!dialog.open) dialog.showModal();
    } else if (current) {
      current.close();
    }
  });
  const initialDialog = dialogs.get(location.hash.slice(1));
  if (typeof initialDialog?.showModal === 'function') initialDialog.showModal();

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMotion.matches || !('IntersectionObserver' in window)) return;

  document.documentElement.classList.add('figma-motion-ready');
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in-view');
      reveal.unobserve(entry.target);
    }
  }, { threshold: 0.18 });

  document.querySelectorAll('[data-scroll-reveal], .figma-problem').forEach(section => reveal.observe(section));
})();
