(() => {
  'use strict';
  const scripts = window.LeefCaseTourScripts ||= {};
  scripts.restore = async ({point, click, wait, until}, api) => {
    const article = document.querySelector('.case-restore-504');
    if (!article) return;
    const file = article.querySelector('[data-case-restore-reset]');
    const key = article.querySelector('[data-case-restore-action]');
    const screen = article.querySelector('[data-case-live="restore"]');
    const desktop = article.querySelector('[data-case-restore-desktop]');
    const hit = label => screen.querySelector('[data-hit="' + label + '"]');
    const state = id => until(() => api.restore.id === id, 5000);

    // Each pass follows the actual existing hardware flow and the visitor
    // can reproduce the same gestures with the screen or physical key.
    await api.resetRestore();
    await state('27:705');
    await click(file);
    await state('27:705');
    await wait(950);
    await until(() => !key.disabled, 5000);
    await click(key);
    await state('27:1245');
    await wait(450);
    for (const [label, target] of [
      ['交互方案_v3.fig', '27:1350'],
      ['ChatGPT 对话', '27:1980'],
      ['相关网页', '27:3240']
    ]) {
      await until(() => Boolean(hit(label)), 5000);
      await click(hit(label));
      await state(target);
      await wait(300);
    }
    await until(() => Boolean(hit('确认恢复')), 5000);
    await click(hit('确认恢复'));
    await state('27:3345');
    await until(() => desktop.hasAttribute('data-restored'), 5000);
    await wait(1000);
    const restored = desktop.querySelector('[data-restore-resource="1"]:not([hidden])');
    if (restored) await point(restored);
    await wait(2000);
  };
})();
