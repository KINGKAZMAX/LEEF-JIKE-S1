(() => {
  'use strict';
  const section = document.querySelector('.case-504-sort');
  if (!section) return;
  const laptop = section.querySelector('.case-sort-laptop');
  const desktop = section.querySelector('.case-sort-desktop');
  const layout = section.querySelector('.case-sort-layout');
  const computer = section.querySelector('.case-sort-computer');
  // Measured original 1670×941 LCD corners after horizontal flip:
  // TL(306.217,224.392) TR(993.864,141.725)
  // BR(1097.430,604.889) BL(410.704,717.067).
  // Fit the working desktop in u=[.04,.96], v=[.09,.84] to avoid menu and Dock.
  // All children use this single homography, with both target axes in image-width units.
  const H = [
    [.41192898, .04537418, .20639758],
    [-.04064602, .21830924, .15856128],
    [.05674202, -.00597256, 1]
  ];
  function alignDesktop() {
    const parent = desktop.offsetParent;
    if (!parent) return;
    const imageBox = laptop.getBoundingClientRect();
    const parentBox = parent.getBoundingClientRect();
    const W = imageBox.width;
    const D = desktop.offsetWidth;
    const E = desktop.offsetHeight;
    if (!W || !D || !E) return;
    const L = imageBox.left - parentBox.left;
    const T = imageBox.top - parentBox.top;
    const [[a,b,c],[d,e,f],[g,h,i]] = H;
    desktop.style.transform = 'matrix3d(' + [
      (a*W+L*g)/D, (d*W+T*g)/D, 0, g/D,
      (b*W+L*h)/E, (e*W+T*h)/E, 0, h/E,
      0, 0, 1, 0,
      c*W+L, f*W+T, 0, i
    ].join(',') + ')';
    desktop.setAttribute('data-projection-ready', '');
  }
  const observer = new ResizeObserver(alignDesktop);
  [laptop, desktop, layout, computer].forEach(node => observer.observe(node));
  laptop.addEventListener('load', alignDesktop);
  window.addEventListener('resize', alignDesktop, {passive:true});
  alignDesktop();
})();
