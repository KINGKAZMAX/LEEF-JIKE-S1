(() => {
  'use strict';
  const tours = window.LeefCaseTourScripts ||= {};
  tours.understand = async ({point, click, wait, until}, api) => {
    const article = document.querySelector('.case-504-understand');
    if (!article) return;
    const player = api.understand;
    const at = (...ids) => () => ids.includes(player.id);
    const sample = id => article.querySelector(`[data-case-sample="${id}"]`);
    const hit = name => player.layer.querySelector(`[data-hit="${name}"]`);
    const down = async (...destinations) => {
      // Aim at the real screen hit-area; use the player's normal keyboard
      // equivalent so a timed prompt cannot replace the button mid-flight.
      const target = hit('向下滑动箭头') || hit('继续向下滑动');
      await click(target || player.layer, () => player.nav(40));
      await until(at(...destinations), 5000);
    };
    async function hoverFile(id) {
      await point(sample(id));
      api.inspectSample(id);
      await until(() => player.file?.id === id && Boolean(player.id), 5000);
      await wait(1150);
    }
    // Start each cycle at the same, real file-understanding state.
    await api.resetUnderstand('fig');
    await until(() => player.file?.id === 'fig' && Boolean(player.id), 5000);
    await hoverFile('image');
    await hoverFile('fig');

    // Follow the existing contextual cards and corresponding auxiliary layout.
    await down('27:390', '27:495', '52:2653');
    await wait(1400);
    await down('44:2590', '27:600', '27:705', '57:2778');
    await wait(1350);
    await down('27:810');
    await wait(1450);

    // The adjacent carousel card genuinely switches the screen and its panel.
    await click(article.querySelector('.case-understand-property'));
    await until(at('27:374'), 5000);
    await wait(900);
    await down('27:895', '27:949', '52:2748');
    await wait(1250);
    await down('27:1003', '27:1055', '52:2792');
    await wait(1100);
    await down('27:1107');
    await wait(1450);
  };
})();
