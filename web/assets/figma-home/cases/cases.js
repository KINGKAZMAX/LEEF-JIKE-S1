(() => {
  'use strict';

  const section = document.getElementById('context-cards');
  const scene = section.querySelector('.leef-case-motion');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = document.getElementById('case-gallery-dialog');
  const heading = document.getElementById('leef-case-dialog-title');
  const status = dialog.querySelector('.leef-case-status');
  const screen = dialog.querySelector('.leef-case-player');
  const controls = dialog.querySelector('.leef-case-panel-controls');
  const folder = dialog.querySelector('.leef-case-folder');
  const related = folder.querySelector('ul');
  const feedback = dialog.querySelector('.leef-case-feedback');
  const files = new Map(LEEF.data.files.map(file => [file.id, file]));
  const sample = files.get('fig');
  let visible = false;
  let active;
  let opening = 0;

  function updatePlayback() {
    if (visible && !dialog.open && !document.hidden && !reduceMotion.matches) {
      scene.play().catch(() => {});
    } else {
      scene.pause();
    }
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
  }).observe(section);
  document.addEventListener('visibilitychange', updatePlayback);
  reduceMotion.addEventListener('change', updatePlayback);

  const organize = LeefOrganize.mount({
    screen,
    onState(snapshot) {
      if (active === organize) controls.hidden = !snapshot;
    }
  });
  const context = LeefFunctionOne.mount({
    screen,
    onState(id) {
      if (active === context) controls.querySelector('[data-case-device="65"]').disabled = !id || !context.canAct();
    },
    onAction(action, file, value) {
      window.LeefPrototypeMirror.run(({v4}) => v4.applyFileAction(action, file, value));
      if (action === 'restore' || action === 'open' || action === 'reveal-version') feedback.hidden = false;
    }
  });

  function clear() {
    active = undefined;
    organize.close();
    context.close();
    screen.hidden = true;
    controls.hidden = true;
    folder.hidden = true;
    feedback.hidden = true;
    controls.querySelectorAll('button').forEach(button => {
      button.disabled = false;
      button.hidden = false;
    });
    status.textContent = '';
  }

  async function open(type, start) {
    const request = ++opening;
    clear();
    heading.textContent = type === 'sort' ? '智能整理文件' : type === 'folder' ? '机器人设计' :
      type === 'related' ? files.get(start).name : '智能恢复工作情境';
    if (!dialog.open) dialog.showModal();
    updatePlayback();

    if (type === 'folder') {
      folder.hidden = false;
      return;
    }

    active = type === 'sort' ? organize : context;
    screen.hidden = false;
    status.textContent = '正在加载画面…';
    try {
      const opened = type === 'sort'
        ? await organize.go(start)
        : await context.open(type === 'related' ? files.get(start) : sample, type === 'file' ? start : undefined);
      if (opening !== request) return;
      if (!opened) throw new Error('Case did not open');
      status.textContent = '';
      controls.hidden = false;
      controls.querySelector('[data-case-device="83"]').hidden = active === context;
      active.layer.focus({preventScroll: true});
    } catch {
      if (opening !== request) return;
      clear();
      status.textContent = '画面暂时无法加载。关闭后可重新打开。';
    }
  }

  for (const id of ['fig', 'image', 'notes', 'figv2']) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = files.get(id).name;
    button.addEventListener('click', () => open('related', id));
    li.append(button);
    related.append(li);
  }

  section.addEventListener('click', event => {
    const hit = event.target.closest('[data-case-start]');
    if (hit) open(hit.dataset.caseType, hit.dataset.caseStart);
  });
  section.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const hit = event.target.closest('[data-case-start]');
    if (!hit) return;
    const key = event.key.toLowerCase();
    const start = key === 'a' ? (event.shiftKey && hit.dataset.caseStart === 'A10' ? 'A20' : hit.dataset.keyA) :
      key === 's' ? hit.dataset.keyS : undefined;
    if (!start) return;
    event.preventDefault();
    open(hit.dataset.caseType, start);
  });
  controls.addEventListener('click', event => {
    const button = event.target.closest('[data-case-device]');
    if (!button) return;
    if (active === organize) {
      const key = Number(button.dataset.caseDevice);
      organize.deviceInput(key, key === 65 && /^A1[012]$/.test(organize.key) ? 550 : 0);
    } else if (active === context) {
      context.physical();
    }
  });
  feedback.addEventListener('click', () => {
    dialog.close();
    window.LeefPrototypeMirror.scrollToExperience();
  });
  dialog.addEventListener('close', () => {
    ++opening;
    clear();
    updatePlayback();
  });
})();
