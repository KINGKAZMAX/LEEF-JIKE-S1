(() => {
  'use strict';

  function mount({ demo, model, scrollToWorkbench, onPlaybackChange, functionOne, showFunctionOne, organizer }) {
    const guide = document.querySelector('[data-demo-guide]');
    if (!guide) return;
    const hardware = document.getElementById('v4-hardware');
    const screen = hardware.querySelector('.v4-device-screen');
    const status = document.getElementById('demo-guide-status');
    const caption = status.querySelector('[role="status"]');
    const stopButton = status.querySelector('[data-stop-guide]');
    const controls = [...guide.querySelectorAll('[data-guide]')];
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const fixedWorkbench = document.documentElement.hasAttribute('data-home-workbench-guide');
    let active;
    let highlight;
    let cursorTarget;
    const cursor = document.createElement('div');
    cursor.className = 'demo-guide-cursor';
    cursor.hidden = true;
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<svg width="28" height="31" viewBox="0 0 28 31" fill="none"><path d="M4 3L4 25L10 19.5L15 29L19 27L14.5 18L23 17.5Z" fill="#171024" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg><span></span>';
    document.body.append(cursor);
    const pulse = cursor.querySelector('span');

    function mark(node) {
      highlight?.classList.remove('is-guide-target');
      highlight = node instanceof Element ? node : null;
      highlight?.classList.add('is-guide-target');
    }

    function requireElement(selector, root = document) {
      const element = root.querySelector(selector);
      if (!element) throw new Error('演示控件暂不可用');
      return element;
    }

    function position(node) {
      const rect = node.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      cursor.style.transform = 'translate3d(' + (x - 4) + 'px,' + (y - 3) + 'px,0)';
    }

    function followTarget() {
      if (cursorTarget?.isConnected) position(cursorTarget);
    }

    async function moveTo(node, signal) {
      signal.throwIfAborted();
      if (!fixedWorkbench) {
        const rect = node.getBoundingClientRect();
        const frame = window.frameElement?.getBoundingClientRect();
        const parentHeight = frame ? window.parent.innerHeight : innerHeight;
        const viewportTop = frame ? Math.max(0, 72 - frame.top) : 0;
        const viewportBottom = frame ? Math.min(innerHeight, parentHeight - frame.top) : innerHeight;
        const center = rect.top + rect.height / 2;
        if (center < viewportTop + 18 || center > viewportBottom - 18) {
          node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
      }
      cursorTarget = node;
      position(node);
      mark(node);
      await wait(reducedMotion.matches ? 150 : 450, signal);
    }

    function surfaces() {
      return [
        ...demo.$$('[data-win]:not([hidden])'),
        ...demo.$$('.pin-demo-feed,.pin-demo-detail,.pin-demo-shade,.pin-demo-prompt'),
        ...screen.querySelectorAll('.leef-function-one:not([hidden]), .leef-voice-screen:not([hidden]), .leef-organize-screen:not([hidden])')
      ].filter(Boolean);
    }

    function animateChanges(before, signal) {
      if (reducedMotion.matches) return;
      for (const surface of surfaces()) {
        if (before.has(surface)) continue;
        const animation = surface.animate([
          { opacity: 0.32, translate: '0 7px' },
          { opacity: 1, translate: '0 0' }
        ], { duration: 280, easing: 'cubic-bezier(.2,.72,.28,1)' });
        signal.addEventListener('abort', () => animation.cancel(), { once: true });
      }
    }

    async function press(selector, root, signal, activate) {
      const button = requireElement(selector, root);
      if (button.disabled) throw new Error('当前没有可用的示例操作');
      await moveTo(button, signal);
      signal.throwIfAborted();
      const before = new Set(surfaces());
      cursor.classList.add('is-pressing');
      pulse.getAnimations().forEach(animation => animation.cancel());
      if (!reducedMotion.matches) {
        pulse.animate([{ opacity: 0.85, scale: 0.45 }, { opacity: 0, scale: 1.45 }], { duration: 440, easing: 'ease-out' });
      }
      await wait(105, signal);
      (activate || (() => button.click()))();
      animateChanges(before, signal);
      await wait(350, signal);
      cursor.classList.remove('is-pressing');
    }

    function closeWindows() {
      if (demo.animating()) demo.finishAnimation();
      demo.$$('[data-win]:not([hidden])').forEach(window => demo.closeWindow(window.dataset.win));
      demo.recall();
    }

    async function point(fileId, signal) {
      await moveTo(demo.objects.get(fileId) || screen, signal);
      const before = new Set(surfaces());
      demo.hover(fileId);
      await showFunctionOne(model.get(fileId),true);
      signal.throwIfAborted();
      animateChanges(before, signal);
    }

    const player = () => functionOne.layer;
    const nextScreen = signal => press('[data-hit="继续向下滑动"]',player(),signal);
    async function leftKey(signal) {
      await press('#v4-ai-key',hardware,signal,()=>functionOne.pressStart());
      await wait(325,signal);
      functionOne.pressEnd();
    }
    async function waitForResult(signal) {
      for(let i=0;i<32;i++){
        signal.throwIfAborted();
        if(player().querySelector('[data-done]'))return;
        await wait(100,signal);
      }
      throw new Error('恢复结果暂不可用');
    }
    function fileGuide() {
      return [
        ['电脑端 · 指向交互方案_v3.fig', signal => point('fig', signal)],
        ['硬件端 · 显示工作情境卡片', signal => moveTo(player(), signal)]
      ];
    }
    function contentGuide() {
      return [
        ['电脑端 · 指向交互方案_v3.fig', signal => point('fig', signal)],
        ['硬件端 · 向下查看文件内容总览', nextScreen],
        ['硬件端 · 阅读文件总结', signal => moveTo(player(), signal)]
      ];
    }
    function historyGuide() {
      return [
        ['电脑端 · 指向交互方案_v3.fig', signal => point('fig', signal)],
        ['硬件端 · 查看文件内容', nextScreen],
        ['硬件端 · 查看关联工作环境', nextScreen],
        ['硬件端 · 向下查看历史工作记录', nextScreen],
        ['硬件端 · 阅读历史记录', signal => moveTo(player(), signal)]
      ];
    }
    function workGuide() {
      return [
        ['电脑端 · 指向交互方案_v3.fig', signal => point('fig', signal)],
        ['硬件端 · 查看文件内容', nextScreen],
        ['硬件端 · 查看关联工作环境', nextScreen],
        ['硬件端 · 长按样机左键，打开恢复确认', leftKey],
        ['硬件端 · 勾选交互方案_v3.fig', signal => press('[data-hit="交互方案_v3.fig"]',player(),signal)],
        ['硬件端 · 确认恢复并查看进度', async signal => {
          await press('[data-hit="确认恢复"]',player(),signal);await waitForResult(signal);
        }],
        ['两端联动 · 完成恢复，回到工作环境', signal => press('[data-done]',player(),signal)]
      ];
    }
    function propertiesGuide() {
      return [
        ['电脑端 · 指向交互方案_v3.fig', signal => point('fig', signal)],
        ['硬件端 · 切换到文件属性', signal => press('[data-hit="向右切换"]',player(),signal)],
        ['硬件端 · 查看位置与来源', nextScreen],
        ['硬件端 · 长按样机左键复制路径', leftKey],
        ['硬件端 · 关闭复制反馈', signal => press('[data-done]',player(),signal)],
        ['硬件端 · 继续查看文件预览', nextScreen]
      ];
    }

    function downloadsGuide(fromDock = false) {
      return [
        ['电脑端 · 打开图片素材库', signal => press(fromDock === true ? '[data-app="Safari"]' : '[data-v4-action="pinterest"]', demo.host, signal)],
        ...[0, 1, 2].flatMap(index => [
          ['电脑端 · 打开第 ' + (index + 1) + ' 张图片并选择下载', async signal => {
            if (index) await press('.pin-demo-detail .pin-demo-back', demo.host, signal);
            await press('[data-guide-pin="' + index + '"]', demo.host, signal);
            await press('.pin-demo-download', demo.host, signal);
          }],
          ['电脑端 · 存储第 ' + (index + 1) + ' 张图片', signal => press('.pin-demo-dialog [data-save="confirm"]', demo.host, signal)]
        ]),
        ['两端联动 · 把这一批图片放入第三空间', async signal => {
          await press('.pin-demo-prompt [data-answer="yes"]', demo.host, signal);
          await moveTo(screen, signal);
        }]
      ];
    }

    function voiceGuide() {
      return [
        ['硬件端 · 点按左侧语音键', signal => press('#v4-talk-key', hardware, signal)],
        ['硬件端 · 查看语音转写', signal => moveTo(requireElement('.leef-voice-screen:not([hidden])', screen), signal)]
      ];
    }

    async function waitForOrganize(expected, signal) {
      for (let i = 0; i < 60; i++) {
        signal.throwIfAborted();
        if (organizer.key === expected) return;
        await wait(100, signal);
      }
      throw new Error('整理画面暂未加载');
    }
    function organizeSteps(route) {
      const key = async (signal, from, to, held = 0) => {
        await waitForOrganize(route + from, signal);
        await press('#v4-ai-key', hardware, signal, () => organizer.deviceInput(65, held));
        await waitForOrganize(route + to, signal);
      };
      return [
        ['硬件端 · 响应整理提醒', signal => key(signal, '01', '02')],
        ['硬件端 · 立即整理', signal => key(signal, '02', '10')],
        ['硬件端 · 长按左键选择智能识别', signal => key(signal, '10', '20', 650)],
        ['两端联动 · 确认整理方案', signal => key(signal, '20', '30')],
        ['整理完成 · 查看分类结果', signal => moveTo(screen, signal)]
      ];
    }
    function organizeGuide() {
      return [
        ['电脑端 · 打开 Dock 文件夹', async signal => {
          await press('[data-app="Folder"]', demo.host, signal);
          await waitForOrganize('B01', signal);
        }],
        ...organizeSteps('B')
      ];
    }
    function browserOrganizeGuide() {
      return [...downloadsGuide(true), ...organizeSteps('A')];
    }
    const lessons = { file: fileGuide, 'file-content': contentGuide, 'file-history': historyGuide, work: workGuide, props: propertiesGuide, download: downloadsGuide, voice: voiceGuide, 'organize-auto': organizeGuide, 'organize-download': browserOrganizeGuide, 'organize-desktop': organizeGuide };

    function wait(ms, signal) {
      signal.throwIfAborted();
      return new Promise((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        signal.addEventListener('abort', onAbort, { once: true });
      });
    }

    function finish(session, text) {
      if (active !== session) return;
      active = null;
      onPlaybackChange(false);
      session.controller.abort();
      mark(null);
      cursorTarget = null;
      cursor.hidden = true;
      cursor.classList.remove('is-pressing');
      pulse.getAnimations().forEach(animation => animation.cancel());
      stopButton.hidden = true;
      caption.textContent = text;
      controls.forEach(control => control.setAttribute('aria-pressed', 'false'));
    }

    async function play(control) {
      if (active) finish(active, '');
      const script = lessons[control.dataset.guide];
      if (!script) return;
      // Start new download demonstrations with a clean sample so interrupted/replayed downloads are deterministic.
      if (['organize-download', 'organize-desktop'].includes(control.dataset.guide)) {
        closeWindows();
        demo.reset();
      }
      const session = { controller: new AbortController() };
      active = session;
      onPlaybackChange(true);
      const { signal } = session.controller;
      status.hidden = false;
      stopButton.hidden = false;
      control.setAttribute('aria-pressed', 'true');
      closeWindows();
      if (organizer?.key) organizer.close();
      cursor.hidden = false;
      cursor.style.transition = 'none';
      const cursorStart = control.getClientRects().length ? control : demo.shell;
      position(cursorStart);
      cursor.getBoundingClientRect();
      cursor.style.removeProperty('transition');
      cursorTarget = cursorStart;
      scrollToWorkbench();

      try {
        await wait(reducedMotion.matches ? 100 : 350, signal);
        const steps = script();
        for (const [index, [description, action]] of steps.entries()) {
          signal.throwIfAborted();
          caption.textContent = (index + 1) + ' / ' + steps.length + ' · ' + description;
          await action(signal);
          await wait(index === steps.length - 1 ? 1350 : 690, signal);
        }
        finish(session, control.textContent.trim() + '演示完成。可以继续手动操作。');
      } catch (error) {
        if (!signal.aborted) finish(session, '演示已暂停。' + error.message + '，可以继续手动操作。');
      }
    }

    function interrupt(event) {
      if (!active || guide.contains(event.target) || stopButton.contains(event.target)) return;
      if (event.type === 'keydown' && !['Escape', 'Enter', ' '].includes(event.key)) return;
      if (event.key === 'Escape') event.stopPropagation();
      finish(active, '演示已停止，可以继续手动操作。');
    }

    for (const control of controls) control.addEventListener('click', () => play(control));
    guide.querySelector('[data-reset-example]')?.addEventListener('click', () => {
      if (active) finish(active, '');
      closeWindows();
      demo.reset();
      status.hidden = true;
    });
    model.addEventListener('change', event => {
      if (event.detail !== 'reset') return;
      if (active) finish(active, '');
      status.hidden = true;
    });
    function stop() {
      if (active) finish(active, '演示已停止，可以继续手动操作。');
    }

    stopButton.addEventListener('click', stop);
    document.addEventListener('pointerdown', interrupt, true);
    document.addEventListener('keydown', interrupt, true);
    document.addEventListener('scroll', followTarget, true);
    addEventListener('resize', followTarget);
    return {
      play(name) {
        const control = controls.find(button => button.dataset.guide === name);
        if (control) return play(control);
      },
      stop
    };
  }

  window.LeefDemoGuide = { mount };
})();
