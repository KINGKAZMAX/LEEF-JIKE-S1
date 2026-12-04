(() => {
  'use strict';

  const examplePin = { index: 0, title: '白色桌面机器人', query: 'white robot', group: 0, collection: false, scroll: 0, time: '11 月 12 日 · 15:21' };
  const management = new Map([
    ['tags', '编辑标签或备注'], ['app', '更换默认应用'], ['access', '修改访问权限']
  ]);

  function connect({ demo, model, el, content, title, footer, openGallery, scrollToWorkbench, announce }) {
    const edits = new Map();
    let key = '';
    let editing = null;
    let message = '';
    let sessionWindow, restoredChat;

    function svg(name) {
      const icon = el('img', 'hw-context-icon');
      icon.src = 'assets/hardware-context/' + name + '.svg';
      icon.alt = '';
      return icon;
    }

    function button(text, action, className = 'hw-context-action') {
      const control = el('button', className, text);
      control.type = 'button';
      control.addEventListener('click', action);
      return control;
    }

    function panel(label, accent = false) {
      const section = el('section', accent ? 'hw-context-card hw-context-accent' : 'hw-context-card');
      if (label) section.append(el('h3', '', label));
      return section;
    }

    function field(parent, label, value) {
      const row = el('div', 'hw-context-field');
      row.append(el('span', '', label), el('strong', '', value || '暂无记录'));
      parent.append(row);
    }

    function records(file) {
      if (['paused', 'deleted'].includes(file.recordState)) return {};
      if (file.workSession) return file.workSession;
      if (file.id === 'image' || file.id === 'fig') return { pin: examplePin, designId: 'fig' };
      if (file.type === 'FIG') return { designId: file.id };
      return {};
    }

    function knownFile(id) {
      return [...model.files, ...model.downloads].find(file => file.id === id);
    }

    function location(file) {
      const folder = file.location === 'downloads' || file.id === 'downloads-folder' ? 'Downloads' : 'Desktop';
      return '/Users/LEEF-Demo/' + folder + (file.id === 'downloads-folder' ? '' : '/' + file.name);
    }

    function defaultApp(file) {
      if (file.type === 'FIG') return 'Figma';
      if (file.type === 'MD' || file.type === 'CSV') return '文本编辑器';
      if (file.type === 'FOLDER') return '文件管理器';
      return '预览';
    }

    function properties(file) {
      if (!edits.has(file.id)) edits.set(file.id, {
        tag: file.task || '', note: '', app: defaultApp(file), access: '仅本人'
      });
      return edits.get(file.id);
    }

    function result(text) {
      message = text;
      const status = footer?.querySelector('[role="status"]');
      if (status) status.textContent = text;
      announce(text);
    }

    function locate(file) {
      demo.$$('[data-file].hw-location-pulse').forEach(node => node.classList.remove('hw-location-pulse'));
      for (const name of ['browser', 'work-session']) {
        if (demo.$('[data-win="' + name + '"]')) demo.closeWindow(name);
      }
      if (file.location === 'downloads' || file.id === 'downloads-folder') {
        demo.openDownloads();
      } else {
        const target = demo.objects.get(file.id);
        if (target) demo.closeWindow('finder');
        else {
          demo.finderGroup = [file.id];
          model.filter = 'all';
          demo.openWindow('finder');
        }
      }
      model.selection = new Set([file.id]);
      model.changed('selection');
      requestAnimationFrame(() => {
        const node = demo.objects.get(file.id) || demo.$$('[data-file]').find(item => item.dataset.file === file.id && item.getClientRects().length);
        const section = node?.closest('details');
        if (section) section.open = true;
        if (node?.closest('.lx-finder-grid')) node.scrollIntoView({ block: 'nearest' });
        node?.classList.remove('hw-location-pulse');
        requestAnimationFrame(() => node?.classList.add('hw-location-pulse'));
      });
      result('已在电脑样机定位：' + file.name);
      scrollToWorkbench();
    }

    function showDesktopFile(file, mode, paired = false) {
      if (!sessionWindow) {
        sessionWindow = el('section', 'lx-window hw-desktop-session');
        sessionWindow.dataset.win = 'work-session';
        sessionWindow.setAttribute('aria-label', '电脑上的恢复窗口');
        sessionWindow.addEventListener('pointerdown', () => sessionWindow.style.zIndex = ++demo.z);
        demo.canvas.append(sessionWindow);
      }
      Object.assign(sessionWindow.style, { left: paired ? '775px' : '228px', top: paired ? '98px' : '120px', width: paired ? '685px' : '1056px', height: paired ? '760px' : '720px' });
      sessionWindow.dataset.designId = mode === 'design' ? file.id : '';
      const v3Board = mode === 'design' && file.id === 'fig';
      sessionWindow.classList.toggle('hw-v3-session', v3Board);
      const appTitle = v3Board ? file.name : mode === 'design' ? 'Figma · 设计工作区（示例）' : 'LEEF · ' + mode;
      const header = el('header', 'lx-window-title');
      header.append(button('关闭', () => demo.closeWindow('work-session'), 'hw-desktop-close'), el('strong', '', appTitle));
      if (v3Board) {
        header.append(el('span', 'hw-v3-window-label', 'LEEF 设计预览'));
        sessionWindow.replaceChildren(header, designV3(file));
        demo.openWindow('work-session');
        return;
      }
      const body = el('div', 'hw-desktop-content');
      body.append(el('h2', '', file.name));
      if (mode === 'design') {
        const version = file.versions.find(item => item.current);
        body.append(el('p', '', (file.task || '设计项目') + (version ? ' · ' + version.name : '')));
        body.append(designBoards());
        if (version?.change) field(body, '当前版本', version.change);
        if (file.summary) field(body, '上次工作内容', file.summary);
      } else if (mode === '完整信息') {
        field(body, '演示路径', location(file));
        field(body, '保存来源', file.source);
        field(body, '类型', file.kind || file.type);
        field(body, '大小', file.size || (file.id === 'fig' ? '6.9 MB' : '暂无记录'));
        field(body, '权限', properties(file).access);
      } else {
        if (file.preview) {
          const preview = el('img', 'hw-desktop-preview');
          preview.src = file.preview;
          preview.alt = file.name;
          body.append(preview);
        }
        if (file.summary) body.append(el('p', '', file.summary));
      }
      sessionWindow.replaceChildren(header, body);
      demo.openWindow('work-session');
    }

    function designV3(file) {
      const layers = [
        { id: 'hero', name: '机器人主图', source: 'assets/pinterest-demo/pin-white.jpg', detail: '1380 × 1402' },
        { id: 'profile', name: '机器人侧视图', source: 'assets/hardware-context/robot-v3/side-profile.png', detail: '侧面造型参考' },
        { id: 'expressions', name: '表情矩阵', source: 'assets/hardware-context/robot-v3/expressions.png', detail: '5 × 5 表情' }
      ];
      const workspace = el('div', 'hw-v3-workspace');
      const sidebar = el('nav', 'hw-v3-layers');
      sidebar.setAttribute('aria-label', '图层');
      sidebar.append(el('h2', '', '图层'));
      const stage = el('div', 'hw-v3-stage');
      const frame = el('div', 'hw-v3-frame');
      const artboard = el('div', 'hw-v3-artboard');
      frame.append(el('span', 'hw-v3-frame-label', '机器人造型'), artboard);
      stage.append(frame);
      const inspector = el('aside', 'hw-v3-inspector');
      inspector.setAttribute('aria-label', '图层属性');
      const selection = el('strong', 'hw-v3-selection');
      const kind = el('span', 'hw-v3-kind');
      const detail = el('span', 'hw-v3-meta');
      inspector.append(el('h2', '', '属性'), selection, kind, detail);
      const version = file.versions.find(item => item.current);
      if (version?.change) {
        inspector.append(el('h3', '', '当前版本'), el('p', '', version.change));
      }
      const controls = [];
      const images = [];
      const select = index => {
        for (const [i, control] of controls.entries()) {
          control.setAttribute('aria-pressed', String(i === index));
          images[i].setAttribute('aria-pressed', String(i === index));
        }
        selection.textContent = layers[index].name;
        kind.textContent = '图片图层';
        detail.textContent = layers[index].detail;
      };
      for (const [index, layer] of layers.entries()) {
        const row = button(layer.name, () => select(index), 'hw-v3-layer-row');
        controls.push(row);
        sidebar.append(row);
        const target = button('', () => select(index), 'hw-v3-layer hw-v3-' + layer.id);
        target.setAttribute('aria-label', layer.name);
        const image = el('img');
        image.src = layer.source;
        image.alt = '';
        image.draggable = false;
        target.append(image);
        images.push(target);
        artboard.append(target);
      }
      select(0);
      workspace.append(sidebar, stage, inspector);
      return workspace;
    }

    function designBoards() {
      const boards = el('div', 'hw-design-boards');
      boards.setAttribute('aria-label', '两张示例交互画板');
      for (const frame of ['画板 A', '画板 B']) {
        const board = el('div', 'hw-design-board');
        board.append(el('strong', '', frame), el('span'), el('span'), el('span'));
        boards.append(board);
      }
      return boards;
    }

    function restore(file, sourceOnly = false) {
      const saved = records(file);
      const design = saved.designId && knownFile(saved.designId);
      const paired = Boolean(saved.pin && design && !sourceOnly);
      if (saved.pin) openGallery(saved.pin, paired);
      if (design && (!sourceOnly || !saved.pin)) showDesktopFile(design, 'design', paired);
      if (!saved.pin && !design) return;
      result(paired ? '已在电脑样机恢复浏览器和 Figma 设计工作区。' : saved.pin ? '已恢复当时的图片详情与浏览记录。' : '已在电脑样机恢复 Figma 设计工作区。');
      scrollToWorkbench();
    }

    function restoreSelection(file, mask) {
      const saved = records(file);
      const design = saved.designId && knownFile(saved.designId);
      if (mask & 1) showDesktopFile(design || file, design || file.type === 'FIG' ? 'design' : '文件预览', Boolean(mask & 4));
      if ((mask & 4) && saved.pin) openGallery(saved.pin, Boolean(mask & 1));
      if (mask & 2) showRestoredChat(file);
      result('已在电脑样机恢复所选工作环境。');
    }

    function showRestoredChat(file) {
      if (!restoredChat) {
        restoredChat = el('section', 'lx-window hw-desktop-session hw-restored-chat');
        Object.assign(restoredChat.style, {left: '196px', top: '98px', width: '1120px', height: '748px'});
        restoredChat.dataset.win = 'restored-chat';
        restoredChat.setAttribute('aria-label', '已恢复的对话');
        restoredChat.addEventListener('pointerdown', () => restoredChat.style.zIndex = ++demo.z);
        demo.canvas.append(restoredChat);
      }
      const robotDesign = file.taskKey === 'robot';
      const header = el('header', 'lx-window-title');
      header.append(
        button('关闭', () => demo.closeWindow('restored-chat'), 'hw-desktop-close'),
        el('strong', '', robotDesign ? '白色机器人外形设计' : file.task || '关联对话'),
        el('span', 'hw-chat-label', 'LEEF · 对话记录')
      );
      const reading = el('div', 'hw-chat-reading');
      const rail = el('nav', 'hw-chat-rail');
      rail.setAttribute('aria-label', '对话目录');
      const scroll = el('div', 'hw-chat-scroll');
      const thread = el('article', 'hw-chat-thread');
      scroll.append(thread);
      reading.append(rail, scroll);

      if (robotDesign) {
        thread.append(
          el('p', 'hw-chat-question', '一个白色机器人的外形需要考虑什么'),
          el('p', '', '设计一个白色机器人的外形，要考虑产品定位、形态语言、材质工艺、交互方式、结构布局和情感表达。'),
          el('p', '', '对于放在桌面上、带屏幕并能和人对话的机器人，可以先从外形和材质两个方面比较。')
        );
        const shape = el('section', 'hw-chat-chapter');
        shape.append(el('h2', '', '1. 形态语言｜机器人应该给人什么感觉？'));
        const cards = el('div', 'hw-chat-cards');
        for (const [imageName, heading, description] of [
          ['friendly', '亲和圆润型', '柔和、陪伴、低攻击性'],
          ['geometric', '理性几何型', '科技、专业、秩序感'],
          ['minimal', '极简设备型', '克制、精致、工具属性']
        ]) {
          const figure = el('figure');
          const image = el('img');
          image.src = 'assets/hardware-context/robot-chat/' + imageName + '.webp';
          image.alt = heading + '机器人参考图';
          const caption = el('figcaption');
          caption.append(el('strong', '', heading), el('span', '', description));
          figure.append(image, caption);
          cards.append(figure);
        }
        shape.append(
          cards,
          el('p', '', '需要重点考虑机器人的整体比例、轮廓、曲率、对称性，以及是否需要拟人化。'),
          el('p', '', '圆角和连续曲面容易传递亲和感，简洁的几何体更容易表达专业和可靠。')
        );
        const materials = el('section', 'hw-chat-chapter');
        materials.append(
          el('h2', '', '2. 白色 CMF｜颜色、材料与表面处理'),
          el('p', '', '白色并不是一种单一的设计选择。不同的白色和表面处理会直接影响机器人的产品气质。'),
          el('p', '', '暖白搭配低光泽表面显得柔和，冷白搭配细纹理或局部亮面更有设备感。可以先把样件放到桌面实际光线下比较。')
        );
        thread.append(shape, materials);
        for (const [name, section] of [['形态', shape], ['材质', materials]]) {
          rail.append(button(name, () => scroll.scrollTo({top: section.offsetTop}), 'hw-chat-jump'));
        }
      } else {
        rail.append(button('开头', () => scroll.scrollTo({top: 0}), 'hw-chat-jump'));
        thread.append(el('h2', '', file.task || '关联对话'), el('p', '', file.summary || '这份文件的工作需求与设计讨论。'));
      }

      const footer = el('footer', 'hw-chat-footer');
      footer.append(el('span', '', '已恢复的对话记录'), button('回到顶部', () => scroll.scrollTo({top: 0}), 'hw-chat-top'));
      reading.append(footer);
      restoredChat.replaceChildren(header, reading);
      demo.openWindow('restored-chat');
    }

    function preview(file) {
      const design = file.type === 'FIG';
      showDesktopFile(file, design ? 'design' : '文件预览');
      result('已在电脑样机打开' + (design ? ' Figma 设计工作区。' : '文件预览。'));
      scrollToWorkbench();
    }

    function showHome(file, navigate) {
      const info = panel();
      info.classList.add('hw-context-file');
      const details = el('div');
      details.append(el('strong', '', file.name), el('small', '', file.saved ? file.saved + ' 保存' : '文件总览'));
      info.append(svg('home-file'), details);
      const recent = file.id === 'fig' ? '继续验证拖动整理' : file.history?.at(-1)?.title || '查看最近使用记录';
      const work = button('', () => navigate('work'), 'hw-context-card hw-context-accent hw-context-work');
      const label = el('span', 'hw-context-work-label');
      label.append(svg('home-work'), el('strong', '', '工作情境'));
      work.append(label, el('strong', 'hw-context-recent', recent), el('small', '', '打开后下滑查看完整情境'), svg('home-next-work'));
      const props = button('', () => navigate('props'), 'hw-context-card hw-context-props');
      const propsLabel = el('span');
      propsLabel.append(el('strong', '', '文件属性'), el('small', '', '位置、版本与管理'));
      props.append(svg('home-folder'), propsLabel, svg('home-next-props'));
      content.append(info, work, props);
    }

    function showWork(file) {
      const saved = records(file);
      const visibleHistory = ['paused', 'deleted'].includes(file.recordState) ? [] : (file.history || []);
      const recent = visibleHistory.at(-1);
      const intro = panel('LEEF · 最近一次情境', true);
      intro.append(el('strong', 'hw-context-recent', file.id === 'fig' && recent ? '继续验证拖动整理' : recent?.title || '暂无最近工作记录'));
      if (recent) intro.append(el('p', '', recent.detail));
      const task = panel('正在进行的任务');
      task.append(el('strong', '', file.task || '待你判断'));
      if (file.summary) task.append(el('p', '', file.summary));
      if (file.id === 'fig' && recent) field(task, '下一步', '验证拖动整理和交互反馈');
      const environment = panel('关联工作环境');
      if (saved.pin) {
        field(environment, '浏览器 · Pinterest 图片来源（示例）', saved.pin.title);
        field(environment, '当时的搜索', saved.pin.query || '无搜索词');
      }
      if (saved.designId) field(environment, 'Figma · 关联稿件', knownFile(saved.designId)?.name);
      if (!saved.pin && !saved.designId) environment.append(el('p', '', '没有可恢复的软件或网页记录。'));
      const related = (file.relations || []).map(knownFile).filter(Boolean);
      if (related.length) field(environment, '关联文件', related.map(item => item.name).join('、'));
      const history = panel('历史工作记录');
      for (const item of [...visibleHistory].reverse()) field(history, item.time, item.title + (item.detail ? ' · ' + item.detail : ''));
      if (!visibleHistory.length) history.append(el('p', '', '暂无历史工作记录。'));
      content.append(intro, task, environment, history);
      const action = button('恢复工作情境', () => restore(file), 'hw-context-primary');
      if (!saved.pin && !saved.designId) {
        action.disabled = true;
        action.title = '没有可恢复的工作环境';
      }
      footer.append(action);
    }

    function editForm(file, section, type) {
      const label = management.get(type);
      section.append(button(label, () => {
        editing = editing === type ? null : type;
        refresh();
        content.querySelector('.hw-context-editor input, .hw-context-editor select')?.focus({ preventScroll: true });
      }));
      if (editing !== type) return;
      const form = el('form', 'hw-context-editor');
      const values = properties(file);
      function control(name, caption, options) {
        const wrap = el('label', '', caption);
        const input = el(options ? 'select' : 'input');
        input.name = name;
        if (options) for (const value of options) input.append(el('option', '', value));
        else input.maxLength = name === 'note' ? 160 : 36;
        input.value = values[name];
        wrap.append(input);
        form.append(wrap);
      }
      if (type === 'tags') {
        control('tag', '标签');
        control('note', '备注');
      } else if (type === 'app') control('app', '默认应用', ['Figma', '预览', '文本编辑器', '文件管理器']);
      else control('access', '示例访问范围', ['仅本人', '工作区可读']);
      const save = el('button', 'hw-context-action', '确认');
      save.type = 'submit';
      form.append(save, button('取消', () => { editing = null; refresh(); }));
      form.addEventListener('submit', event => {
        event.preventDefault();
        for (const [name, value] of new FormData(form)) values[name] = value.trim();
        editing = null;
        refresh();
        result('已更新样机内的' + (type === 'tags' ? '标签与备注。' : type === 'app' ? '默认应用。' : '访问权限。'));
      });
      section.append(form);
    }

    function showProps(file) {
      const values = properties(file);
      const info = panel('', true);
      info.classList.add('hw-context-file');
      const fileLabel = el('div');
      fileLabel.append(el('strong', '', file.name), el('small', '', [file.kind || (file.type === 'FIG' ? 'Figma 文件' : file.type === 'FOLDER' ? '文件夹' : '.' + file.type.toLowerCase()), file.size || (file.id === 'fig' ? '6.9 MB' : '')].filter(Boolean).join(' · ')));
      info.append(svg('props-file'), fileLabel);
      const origin = panel('位置与来源');
      field(origin, '完整路径 · 示例', location(file));
      field(origin, '保存来源', file.source);
      origin.append(button('复制文件路径', async () => {
        try { await navigator.clipboard.writeText(location(file)); result('已复制示例路径。'); }
        catch { result('暂时无法复制，可在上方查看完整路径。'); }
      }));
      if (records(file).pin || records(file).designId) origin.append(button('打开原始来源', () => restore(file, true)));
      const versions = panel('时间与历史版本');
      field(versions, '保存时间', file.saved);
      field(versions, '最近使用', file.last);
      for (const version of file.versions || []) field(versions, version.date, [version.name, version.change].filter(Boolean).join(' · '));
      if (!file.versions?.length) versions.append(el('p', '', '暂无可查看的历史版本。'));
      const previous = file.id === 'fig' && knownFile('figv2');
      if (previous) versions.append(button('在电脑上打开第 2 版', () => preview(previous)));
      const previewPanel = panel('文件预览');
      if (file.preview) {
        const image = el('img', 'hw-context-preview');
        image.src = file.preview;
        image.alt = file.name;
        previewPanel.append(image);
      } else if (file.type === 'FIG') previewPanel.append(designBoards(), el('small', '', '示例画板缩略图'));
      else previewPanel.append(el('p', '', '暂无缩略图。'));
      previewPanel.append(button(file.type === 'FIG' ? '在 Figma 工作区打开' : '在电脑上查看预览', () => preview(file)));
      const tags = panel('标签与备注');
      field(tags, '标签', values.tag);
      field(tags, '备注', values.note);
      editForm(file, tags, 'tags');
      const access = panel('打开方式与权限');
      field(access, '默认应用', values.app);
      field(access, '共享', values.access);
      field(access, '状态', '未锁定 · 示例');
      editForm(file, access, 'app');
      editForm(file, access, 'access');
      access.append(button('查看电脑上的完整信息', () => {
        showDesktopFile(file, '完整信息');
        result('已在电脑样机打开完整信息。');
        scrollToWorkbench();
      }));
      content.append(info, origin, versions, previewPanel, tags, access);
      footer.append(button('在电脑上定位文件', () => locate(file), 'hw-context-primary'));
    }

    let activeArgs;
    function refresh() { render(...activeArgs, true); }
    function render(file, view, navigate, force = false) {
      const next = file.id + '/' + view + '/' + file.recordState + '/' + file.informationStatus;
      if (key === next && !force) return;
      const position = next === key ? content.scrollTop : 0;
      if (next !== key) {
        message = '';
        editing = null;
      }
      key = next;
      activeArgs = [file, view, navigate];
      content.replaceChildren();
      title.replaceChildren();
      footer.replaceChildren(el('span', 'hw-context-feedback', message));
      footer.firstElementChild.setAttribute('role', 'status');
      title.append(el('h2', '', { overview: '文件总览', work: '工作情境', props: '文件属性' }[view]));
      if (view !== 'overview') {
        const back = button('', () => navigate('overview'), 'hw-context-back');
        back.setAttribute('aria-label', '返回文件总览');
        back.append(svg(view === 'props' ? 'back-props' : 'back-work'));
        title.prepend(back);
      }
      if (view === 'props') showProps(file);
      else if (view === 'work') showWork(file);
      else showHome(file, navigate);
      footer.hidden = view === 'overview';
      content.scrollTop = position;
    }

    function leave() { key = ''; }
    function reset() {
      edits.clear();
      leave();
      if (sessionWindow) demo.closeWindow('work-session');
      if (restoredChat) demo.closeWindow('restored-chat');
    }

    return { render, leave, reset, preview, restoreSelection };
  }

  window.LeefHardwareContext = { connect };
})();
