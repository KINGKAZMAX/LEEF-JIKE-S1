(() => {
  const gallery = document.querySelector('.figma-hardware-gallery');
  const dialog = gallery.querySelector('.hardware-photo-dialog');
  const photo = dialog.querySelector('img');
  for (const button of gallery.querySelectorAll('.hardware-image')) {
    button.addEventListener('click', () => {
      const source = button.querySelector('img');
      photo.src = source.currentSrc || source.src;
      photo.alt = source.alt;
      photo.classList.remove('is-zoomed');
      dialog.showModal();
    });
  }
  photo.addEventListener('click', () => photo.classList.toggle('is-zoomed'));
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  const cases = document.querySelector('#context-cards');
  cases.addEventListener('click', event => {
    const feature = event.target.closest('.case-reflow-feature');
    if (feature && event.target.closest('button, canvas')) feature.setAttribute('data-interacted', '');
  }, true);
})();
