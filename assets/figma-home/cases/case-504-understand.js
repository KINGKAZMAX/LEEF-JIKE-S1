(() => {
  'use strict';

  // Same exact projective plane for the black LCD and its adjacent card.
  // Measured from the original 1254px shell: 1%-inset virtual LCD corners
  // TL (.206958,.117228), TR (.550339,.054113),
  // BR (.658839,.406248), BL (.319327,.472494), in parent-width units.
  const hardware = document.querySelector('.case-504-understand .case-understand-hardware');
  if (hardware) {
    const screen = hardware.querySelector('.case-understand-live');
    const sideCard = hardware.querySelector('.case-understand-property');
    const H = [
      [.34921782, .114924, .20695818],
      [-.06254158, .35912079, .1172284],
      [.01060697, .00800264, 1]
    ];
    function project(node, u, v, width) {
      // Compose H with the translation in source-screen coordinates, then convert
      // normalized source/target units to CSS pixels for matrix3d.
      const [[a,b,c],[d,e,f],[g,h,i]] = H;
      const q = g*u + h*v + i;
      node.style.transform = 'matrix3d(' + [
        a/q, d/q, 0, g/(width*q),
        b/q, e/q, 0, h/(width*q),
        0, 0, 1, 0,
        (a*u+b*v+c)*width/q, (d*u+e*v+f)*width/q, 0, 1
      ].join(',') + ')';
    }
    const align = () => {
      const width = hardware.getBoundingClientRect().width;
      if (!width) return;
      project(screen, 0, 0, width);
      // A 464 × 269 crop of the adjacent 512 × 512 card stays precisely on
      // the same projected horizontal line as the in-screen card (y=199px).
      project(sideCard, .975, 199/512, width);
      hardware.setAttribute('data-projection-ready', '');
    };
    align();
    new ResizeObserver(align).observe(hardware);
  }

  function mountGallery(gallery) {
    let drag;
    let dragged = false;
    const canScroll = () => gallery.scrollWidth > gallery.clientWidth + 1;
    const scrollBy = amount => { gallery.scrollLeft += amount; };

    // Horizontal gestures remain native on touchpads and touchscreens. Mouse
    // wheels also work with Shift, including browsers that do not remap deltaY.
    gallery.addEventListener('wheel', event => {
      if (!event.shiftKey || !canScroll() || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? gallery.clientWidth : 1);
      scrollBy(delta);
    }, {passive: false});

    gallery.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'mouse' || event.button !== 0 || !canScroll()) return;
      drag = {id: event.pointerId, x: event.clientX, start: gallery.scrollLeft};
      dragged = false;
    });

    gallery.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const distance = event.clientX - drag.x;
      if (!dragged && Math.abs(distance) < 6) return;
      if (!dragged) {
        dragged = true;
        gallery.setPointerCapture(event.pointerId);
        gallery.classList.add('is-dragging');
      }
      event.preventDefault();
      gallery.scrollLeft = drag.start - distance;
    });

    const finish = event => {
      if (!drag || drag.id !== event.pointerId) return;
      if (gallery.hasPointerCapture(event.pointerId)) gallery.releasePointerCapture(event.pointerId);
      drag = undefined;
      gallery.classList.remove('is-dragging');
    };
    gallery.addEventListener('pointerup', finish);
    gallery.addEventListener('pointercancel', finish);
    gallery.addEventListener('pointerleave', event => { if (!dragged) finish(event); });
    gallery.addEventListener('lostpointercapture', finish);
    gallery.addEventListener('dragstart', event => event.preventDefault());
    gallery.addEventListener('click', event => {
      if (!dragged || event.detail === 0) return;
      dragged = false;
      event.preventDefault();
      event.stopPropagation();
    }, {capture: true});

    gallery.addEventListener('keydown', event => {
      if (event.target !== gallery || !canScroll()) return;
      const step = Math.max(120, gallery.clientWidth * .65);
      const increments = {ArrowLeft: -step, ArrowRight: step, Home: -gallery.scrollWidth, End: gallery.scrollWidth};
      if (!Object.hasOwn(increments, event.key)) return;
      event.preventDefault();
      scrollBy(increments[event.key]);
    });

    gallery.addEventListener('focusin', event => {
      const tile = event.target.closest('.case-preview-tile');
      if (!tile || !canScroll()) return;
      const viewport = gallery.getBoundingClientRect();
      const bounds = tile.getBoundingClientRect();
      if (bounds.right > viewport.right - 12) scrollBy(bounds.right - viewport.right + 12);
      if (bounds.left < viewport.left + 12) scrollBy(bounds.left - viewport.left - 12);
    });
  }

  document.querySelectorAll('.case-understand-support-gallery').forEach(mountGallery);
})();
