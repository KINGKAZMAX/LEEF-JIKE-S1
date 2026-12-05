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
  let currentSample = sample;
  let visible = false;
  let active;
  let pendingFeedback;
  let opening = 0;

  function updatePlayback() {
    if (!scene) return;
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
      if (action === 'restore' && section.classList.contains('leef-feature-reflow')) showRestored(value);
      if (['restore','open','reveal-version','summary-copied'].includes(action)) {
        pendingFeedback = {action,file,value};
        feedback.hidden = false;
      } else {
        window.LeefPrototypeMirror.run(({v4}) => v4.applyFileAction(action, file, value));
      }
    }
  });

  function clear() {
    active = undefined;
    pendingFeedback = undefined;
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

  async function open(type, start, selected = sample) {
    const request = ++opening;
    clear();
    heading.textContent = type === 'sort' ? '智能整理文件' : type === 'folder' ? '机器人设计' :
      type === 'related' ? files.get(start).name : window.LeefFunctionOneFlow[start]?.name || '文件工作情境';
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
        : await context.open(type === 'related' ? files.get(start) : selected, type === 'file' ? start : undefined);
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
    if (hit) open(hit.dataset.caseType, hit.dataset.caseStart,
      hit.closest('[data-case-aux-view]') ? currentSample : sample);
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
    const result = pendingFeedback;
    dialog.close();
    if (result) window.LeefPrototypeMirror.run(({v4}) => v4.applyFileAction(result.action,result.file,result.value));
    window.LeefPrototypeMirror.scrollToExperience();
  });
  dialog.addEventListener('close', () => {
    ++opening;
    clear();
    updatePlayback();
  });

  if (!section.classList.contains('leef-feature-reflow')) return;

  const restoreDesktop = section.querySelector('[data-case-restore-desktop]');
  const sortDesktop = section.querySelector('.case-sort-desktop');
  const sortFeedback = section.querySelector('[data-case-sort-feedback]');
  const sortPlan = section.querySelector('[data-case-sort-plan]');
  const restoreKey = section.querySelector('[data-case-restore-action]');
  const understandScreen = section.querySelector('[data-case-live="understand"]');
  const restoreScreen = section.querySelector('[data-case-live="restore"]');
  const sortScreen = section.querySelector('[data-case-live="sort"]');
  const desktopInfo = section.querySelector('.case-folder-summary');
  const propertyPreview = section.querySelector('.case-property-preview');
  const sideCard = section.querySelector('.case-understand-property');
  const sideImage = propertyPreview.querySelector('img');
  const auxiliaryPanels = [...section.querySelectorAll('[data-case-aux-view]')];
  const propertyValues = [...section.querySelectorAll('[data-case-property-value]:not(img)')];
  const propertyExamples = new Map(propertyValues.map(node => [node, node.textContent]));
  const propertyCanvas = document.createElement('canvas');
  propertyCanvas.width = propertyCanvas.height = 512;
  propertyCanvas.setAttribute('aria-hidden', 'true');
  propertyCanvas.hidden = true;
  propertyPreview.append(propertyCanvas);
  let auxiliaryView = 'context';
  let sideFrame;
  let sideSample;
  let selectedRoute = 'A';
  let restoredSelection = 0;
  let lastSortPlan;
  const propertyPlayer = LeefFunctionOne.create({
    canvas: propertyCanvas,
    onPaint() { propertyCanvas.hidden = false; }
  });

  const propertyStates = new Set(['27:374','27:895','27:949','27:1003','27:1055',
    '27:1107','27:1139','27:1193','52:2748','52:2792']);
  const contextStates = new Set(['27:326','27:342','27:358','27:390','27:495',
    '27:600','27:705','27:810','44:2590','52:2653','57:2754','57:2778']);

  function updatePropertySummary(file) {
    const values = {
      path: LeefFunctionOne.pathFor(file).replace('/Users/LEEF-Demo/', '/Users/…/'),
      source: file.source || '暂无记录',
      tag: file.task || '暂无记录',
      note: file.note || '暂无记录'
    };
    for (const node of propertyValues) {
      node.textContent = file.id === 'fig' ? propertyExamples.get(node) : values[node.dataset.casePropertyValue];
    }
  }

  function setAuxiliaryView(view) {
    const switched = auxiliaryView !== view;
    auxiliaryView = view;
    for (const panel of auxiliaryPanels) {
      panel.hidden = panel.dataset.caseAuxView !== view;
      if (switched && !panel.hidden && !reduceMotion.matches) {
        panel.animate([{ opacity: 0, translate: '0 5px' }, { opacity: 1, translate: '0 0' }],
          { duration: 220, easing: 'ease-out' });
      }
    }
    // The smaller card always previews the other side of the hardware carousel.
    const target = view === 'property' ? '27:326' : '27:374';
    const label = view === 'property' ? '工作情境' : '文件属性';
    sideCard.dataset.caseInlineView = target;
    sideCard.setAttribute('aria-label', '切换到' + label);
    sideCard.setAttribute('aria-controls', view === 'property' ? 'case-support-context' : 'case-support-property');
    for (const button of section.querySelectorAll('button[data-case-inline-view]')) {
      const chosen = (button.dataset.caseInlineView === '27:374') === (view === 'property');
      button.setAttribute('aria-pressed', String(chosen));
    }
    if (sideFrame === target && sideSample === currentSample.id) return;
    sideFrame = target;
    sideSample = currentSample.id;
    sideImage.src = 'assets/function-one/frames/' + target.replace(':','-') + '@3x.png?v=76';
    sideImage.alt = label + '卡片';
    propertyCanvas.hidden = true;
    propertyPlayer.open(currentSample, target);
  }

  for (const dock of section.querySelectorAll('[data-case-dock]')) {
    for (const name of ['finder','launch-pad','safari','messages','mail','maps','photos','calendar','notes','keynote','pages','numbers','settings','custom-icon','folder','trash']) {
      const icon = document.createElement('img');
      icon.src = 'assets/figma-icon-' + name + '.png';
      icon.alt = '';
      dock.append(icon);
    }
  }

  function mirrorAction(action, file, value) {
    window.LeefPrototypeMirror.run(({v4}) => v4.applyFileAction(action, file, value));
  }

  function showRestored(selection) {
    const selected = Number(selection) || 0;
    restoredSelection = selected;
    let count = 0;
    for (const resource of restoreDesktop.querySelectorAll('[data-restore-resource]')) {
      const show = Boolean(selected & Number(resource.dataset.restoreResource));
      resource.hidden = !show;
      if (show) {
        count++;
        resource.style.animationDelay = (count - 1) * 100 + 'ms';
      }
    }
    restoreDesktop.toggleAttribute('data-restored', count > 0);
    restoreDesktop.querySelector('.case-desktop-feedback').textContent =
      count ? '已恢复 ' + count + ' 项工作资源' : '尚未恢复';
    section.querySelector('[data-case-restore-feedback]').hidden = count === 0;
  }

  const understand = LeefFunctionOne.mount({
    screen: understandScreen,
    onAction(action,file,value) {
      if (action === 'summary-copied') desktopInfo.textContent = file.name + ' 的文件总结已复制。';
      else if (action === 'reveal-version') desktopInfo.textContent = '已找到最新版本：' + (value?.name || file.name);
      else if (action === 'open') desktopInfo.textContent = '已打开 ' + file.name + '（演示）';
      else if (action === 'copy') {
        desktopInfo.textContent = '已复制文件路径（演示）。';
        mirrorAction(action,file,value);
      } else if (action === 'restore') showRestored(value);
    },
    onState(id) {
      if (propertyStates.has(id)) setAuxiliaryView('property');
      else if (contextStates.has(id)) setAuxiliaryView('context');
    }
  });
  const restore = LeefFunctionOne.mount({
    screen: restoreScreen,
    onAction(action, file, value) {
      if (action === 'restore' && Number(value) !== restoredSelection) showRestored(value);
      else if (action === 'copy') mirrorAction(action, file, value);
    },
    onState(id, frame) {
      restoreKey.disabled = !id || !restore.canAct();
      // Show selected desktop windows as soon as the hardware reports recovery,
      // rather than waiting for the visitor to dismiss the result screen.
      const selected = /^恢复结果 · ([1-7])$/.exec(frame?.name || '');
      if (selected && Number(selected[1]) !== restoredSelection) showRestored(Number(selected[1]));
    }
  });
  const sorter = LeefOrganize.mount({
    screen: sortScreen,
    onState(snapshot) {
      const key = snapshot?.key;
      const step = Number(key?.slice(1));
      sortDesktop.toggleAttribute('data-organized', step === 30);
      const states = {
        1: '有新文件可以整理', 2: '现在整理，也可以先暂存', 3: '待整理文件',
        4: '已暂存，稍后一起整理', 10: '智能识别', 11: '我的规则', 12: '按文件格式',
        14: '设置我的规则', 15: '正在修改规则', 20: '确认智能识别方案',
        21: '确认自定义规则方案', 22: '确认格式分类方案', 30: '文件整理完成'
      };
      sortFeedback.textContent = step === 30 && snapshot.completion
        ? '已整理 ' + snapshot.completion.count + ' 个文件 · ' + snapshot.completion.groups + ' 组'
        : states[step] || '等待开始整理';
      if (step >= 20 && step < 30) lastSortPlan = LeefOrganizeDemo.filesFor(key,snapshot.files);
      sortPlan.hidden = !lastSortPlan || !(step >= 20 && step <= 30);
      if (!sortPlan.hidden) {
        const title = document.createElement('strong');
        title.textContent = step === 30 ? '整理后的文件夹' : '建议归类';
        const grid = document.createElement('div');
        for (const group of lastSortPlan.groups) {
          const item = document.createElement('div');
          const image = document.createElement('img');
          image.src = 'assets/figma-home/cases/reflow/sort-imgV5Folder.png?v=76';
          image.alt = '';
          const text = document.createElement('span');
          text.textContent = group.name + ' · ' + group.files.length + ' 个';
          const detail = document.createElement('small');
          detail.textContent = group.files.map(file => file.name).join('、');
          item.append(image,text,detail);
          grid.append(item);
        }
        sortPlan.replaceChildren(title,grid);
      } else if (step < 20) {
        lastSortPlan = undefined;
      }
    }
  });

  // Keep document scrolling natural until the visitor intentionally focuses a screen.
  for (const player of [understand, restore]) {
    player.layer.addEventListener('wheel', event => {
      if (!player.layer.contains(document.activeElement)) event.stopImmediatePropagation();
    }, {capture:true, passive:true});
    player.layer.addEventListener('pointerdown', () => player.layer.focus({preventScroll:true}), {capture:true});
  }

  function inspectSample(id) {
    const file = files.get(id);
    if (!file) return;
    currentSample = file;
    updatePropertySummary(file);
    desktopInfo.textContent = id === 'fig' ? '“这是第三版机器人设计的文件”' : file.summary || file.name;
    section.querySelectorAll('[data-case-sample]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.caseSample === id)));
    if (understand.file?.id !== id || !understand.id) return understand.open(file, '27:326');
    return Promise.resolve(true);
  }

  for (const file of section.querySelectorAll('[data-case-sample]')) {
    file.addEventListener('pointerenter', () => inspectSample(file.dataset.caseSample));
    file.addEventListener('focus', () => inspectSample(file.dataset.caseSample));
    file.addEventListener('click', () => inspectSample(file.dataset.caseSample));
  }
  const mainFolder = section.querySelector('.case-folder-main');
  mainFolder.addEventListener('pointerenter', () => inspectSample('folder'));
  mainFolder.addEventListener('focus', () => inspectSample('folder'));
  for (const button of section.querySelectorAll('[data-case-inline-view]')) {
    button.addEventListener('click', () => {
      const target = button.dataset.caseInlineView;
      const view = target === '27:374' ? 'property' : 'context';
      const code = view === 'property' ? 39 : 37;
      const edge = window.LeefFunctionOneFlow[understand.id]?.links
        .find(link => link.trigger === 'ON_KEY_DOWN' && link.value.includes(code));
      if (view !== auxiliaryView && edge && understand.file?.id === currentSample.id) {
        understand.nav(code).then(moved => {
          if (!moved && view !== auxiliaryView) understand.open(currentSample, target);
        });
      } else {
        understand.open(currentSample, target);
      }
    });
  }
  section.querySelector('[data-case-inline-nav]').addEventListener('click', () => understand.nav(40));
  section.querySelector('[data-case-understand-key]')?.addEventListener('click', () => understand.physical());
  restoreKey.addEventListener('click', () => restore.physical());
  function resetRestore() {
    showRestored(0);
    section.querySelector('.case-restore-504').removeAttribute('data-restore-interacting');
    restore.close();
    return restore.open(sample, '27:705');
  }
  section.querySelector('[data-case-restore-reset]').addEventListener('click', resetRestore);
  section.querySelector('[data-case-restore-feedback]').addEventListener('click', () => {
    mirrorAction('restore',sample,restoredSelection);
    window.LeefPrototypeMirror.scrollToExperience();
  });
  function resetSort(route) {
    selectedRoute = route;
    sorter.close();
    lastSortPlan = undefined;
    sortPlan.hidden = true;
    section.querySelector('.case-sort').setAttribute('data-interacted', '');
    section.querySelectorAll('[data-case-sort-route]').forEach(item =>
      item.setAttribute('aria-pressed', String(item.dataset.caseSortRoute === selectedRoute)));
    return sorter.go(selectedRoute === 'A' ? 'A02' : 'B01');
  }
  for (const button of section.querySelectorAll('[data-case-sort-route]')) {
    button.addEventListener('click', () => resetSort(button.dataset.caseSortRoute));
  }
  for (const button of section.querySelectorAll('[data-case-sort-key]')) {
    sorter.bindDeviceKey(button, Number(button.dataset.caseSortKey));
  }
  for (const button of section.querySelectorAll('[data-case-sort-strategy]')) {
    button.addEventListener('click', () => sorter.go(selectedRoute + button.dataset.caseSortStrategy.slice(1)));
  }
  // The cursor tours use the same inline case players and actual user actions.
  window.LeefCasePreview = { understand, restore, sorter, inspectSample, resetRestore, resetSort,
    get currentSample() { return currentSample; },
    resetUnderstand(id = 'fig') { understand.close(); return inspectSample(id); }
  };
  const previewObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      previewObserver.unobserve(entry.target);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      canvas.setAttribute('aria-hidden', 'true');
      entry.target.append(canvas);
      const preview = LeefOrganize.create({canvas});
      preview.go(entry.target.dataset.caseStrategyPreview).then(() => setTimeout(() => preview.close(), 700));
    }
  }, {rootMargin:'120px'});
  section.querySelectorAll('[data-case-strategy-preview]').forEach(node => previewObserver.observe(node));
  const startObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      startObserver.unobserve(entry.target);
      if (entry.target === understandScreen && !understand.id) {
        inspectSample('fig');
      } else if (entry.target === restoreScreen && !restore.id) {
        restore.open(sample, '27:705');
      } else if (entry.target === sortScreen && !sorter.key) {
        sorter.go('A02');
      }
    }
  }, {rootMargin:'120px'});
  [understandScreen,restoreScreen,sortScreen].forEach(node => startObserver.observe(node));
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      entry.target.setAttribute('data-motion-visible', '');
    }
  }, {threshold:0.08}).observe(section.querySelector('.case-sort'));
})();
