(() => {
  'use strict';
  const scripts = window.LeefCaseTourScripts ||= {};
  const section = document.querySelector('.case-504-sort');
  if (!section) return;
  const left = section.querySelector('[data-case-sort-key="65"]');
  const routeA = section.querySelector('.case-route-actions [data-case-sort-route="A"]');
  const routeB = section.querySelector('.case-sort-folders [data-case-sort-route="B"]') ||
    section.querySelector('.case-route-actions [data-case-sort-route="B"]');
  const strategy = {
    A: section.querySelector('[data-case-sort-strategy="A10"]'),
    B: section.querySelector('[data-case-sort-strategy="A12"]')
  };
  const screen = section.querySelector('[data-case-live="sort"]');
  const result = section.querySelector('[data-case-sort-plan]');
  let nextRoute = 'A';

  scripts.sort = async ({ point, click, wait, until }, api) => {
    const { sorter } = api;
    const route = nextRoute;
    const ready = suffix => until(() => sorter.key === route + suffix, 6000);
    const key = async (suffix, hold = 0) => {
      if (hold) {
        await point(left);
        await wait(hold);
      }
      await click(left, () => sorter.deviceInput(65, hold));
      await ready(suffix);
    };

    // Reset the sample without navigating away from this illustrated scene.
    await api.resetSort(route);
    await click(route === 'A' ? routeA : routeB);
    if (route === 'A') {
      await ready('02');
      await point(screen);
      await wait(1600);
    } else {
      await ready('01');
      await point(screen);
      await wait(1300);
      await key('02');
      await wait(950);
    }
    // A short physical-key press accepts “立即整理”.
    await key('10');
    await wait(900);
    // Choose the visible strategy card (A = 智能识别, B = 文件格式).
    await click(strategy[route]);
    await ready(route === 'A' ? '10' : '12');
    await point(screen);
    await wait(1250);
    // The real player checks the >=550ms hold and advances to the proposal.
    await key(route === 'A' ? '20' : '22', 680);
    await point(result && !result.hidden ? result : screen);
    await wait(1700);
    // Short press confirms the proposal and invokes the actual file/folder animation.
    await key('30');
    await point(result && !result.hidden ? result : screen);
    await wait(2400);
    // Alternate only after a complete cycle; interruption retries the same route.
    nextRoute = route === 'A' ? 'B' : 'A';
  };
})();
