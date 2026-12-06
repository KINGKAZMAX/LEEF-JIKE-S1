/* LEEF gallery and simulated download workflow. */
(() => {
 'use strict';
 const el=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls||'';if(text!==undefined)node.textContent=text;return node};
 const savedByDemo = new WeakMap();
 const resizeByPage = new WeakMap();
 const pendingByModel = new WeakMap();
 window.LEEFPinterest={open({demo,model,data,announce,scrollToWorkbench,openWindow,snapshot,paired,onBatchStaged}){
  openWindow('browser');const win=demo.$('[data-win="browser"]'),page=demo.$('.lx-browser-page');
  if (paired) Object.assign(win.style, { left: '54px', top: '98px', width: '696px', height: '760px' });
  else if (win.dataset.pairedContext) Object.assign(win.style, { left: '100px', top: '78px', width: '1312px', height: '822px' });
  if (paired) win.dataset.pairedContext = 'true';
  else delete win.dataset.pairedContext;
  const title = win.querySelector('.lx-window-title');
  title.querySelector('strong').textContent = 'LEEF 浏览器';
  const address = win.querySelector('.lx-browser-address');
  address.textContent = 'LEEF / 机器人素材库';
  if (address.parentElement !== title) title.append(address);
  const pins=[
   {title:'白色桌面机器人',maker:'AI',name:'机器人造型_01.jpg'},
   {title:'NAGUTSI · hello',maker:'NAGUTSI',name:'机器人造型_02.jpg'},
   {title:'蓝色移动机器人',maker:'Lqingxuan',name:'机器人造型_03.jpg'},
   {title:'双足陪伴机器人',maker:'参考素材',name:'机器人造型_04.jpg'},
   {title:'橙白工业机器人',maker:'参考素材',name:'机器人造型_05.jpg'},
   {title:'触摸交互机器人',maker:'参考素材',name:'机器人造型_06.jpg'},
   {title:'银色桌面伙伴',maker:'参考素材',name:'机器人造型_07.jpg'},
   {title:'圆润桌面伙伴',maker:'参考素材',name:'机器人造型_08.jpg'},
   {title:'折叠形态机器人',maker:'参考素材',name:'机器人造型_09.jpg'}
  ];
  const pinGroups = [
    ['全部', null], ['桌面伙伴', [0, 1, 6, 7]], ['移动机器人', [2, 3, 4, 8]],
    ['交互装置', [1, 5, 6]], ['白色外壳', [0, 1, 3, 6, 7]],
    ['圆润机身', [0, 3, 7]], ['工业设计', [2, 4, 8]], ['未来感', [2, 4, 6, 8]]
  ];
  const ratios = [1, 0.85, 0.78, 0.67, 1.08, 0.73, 0.88, 1.03, 0.8];
  const allPins = pins.map((_, index) => index);
  const saved = savedByDemo.get(demo) || new Set();
  savedByDemo.set(demo, saved);
  const pending = (pendingByModel.get(model) || []).filter(file => model.downloads.includes(file));
  pendingByModel.set(model, pending);
  let savedCount = pending.length;
  let query = 'white robot', group = 0, collection = false, detailIndex = null;
  const imgs = data.art.pinterestPins;
  const restoredIndex = Number.isInteger(snapshot?.index) && pins[snapshot.index] ? snapshot.index : null;
  if (restoredIndex !== null) {
    query = typeof snapshot.query === 'string' ? snapshot.query : query;
    group = Number.isInteger(snapshot.group) && pinGroups[snapshot.group] ? snapshot.group : 0;
    collection = snapshot.collection === true;
  }
  const shell = el('div', 'pin-demo');
  const top = el('header', 'pin-demo-top');
  const area = el('div', 'pin-demo-area');
  const rail = el('nav', 'pin-demo-rail');
  rail.setAttribute('aria-label', '机器人素材库导航');
  const brand = button('pin-demo-brand', '', () => {
    query = 'white robot';
    group = 0;
    collection = false;
    search.value = query;
    grid();
  });
  brand.setAttribute('aria-label', 'LEEF 素材库首页');
  const mark = el('img');
  mark.src = 'assets/brand/leef-symbol.svg';
  mark.alt = '';
  brand.append(mark, el('span', '', 'LEEF'));
  const form = el('form', 'pin-demo-search');
  form.setAttribute('role', 'search');
  const search = el('input');
  search.type = 'search';
  search.value = query;
  search.setAttribute('aria-label', '搜索机器人参考图');
  const submit = el('button', 'pin-demo-submit', '搜索');
  submit.type = 'submit';
  form.append(search, submit);
  form.addEventListener('submit', event => {
    event.preventDefault();
    query = search.value.trim();
    group = 0;
    collection = false;
    grid();
  });
  const shelfButton = button('pin-demo-collection', '♡ 收藏夹', () => {
    collection = !collection;
    grid();
  });
  const browse = button('pin-demo-browse', '▦ 浏览', () => {
    collection = false;
    grid();
  });
  rail.append(brand, browse, shelfButton);
  top.append(el('span', 'pin-demo-heading', 'Robot 素材库'), form);
  const view = el('section');
  area.append(top);
  if (restoredIndex !== null) {
    const history = el('details', 'hw-browser-record');
    const restoredSearch = { query, group, collection };
    history.append(
      el('summary', '', '已恢复 · 浏览记录示例'),
      el('p', '', [snapshot.time, query, pins[restoredIndex].title].filter(Boolean).join(' · ')),
      button('pin-demo-back', '返回当时的搜索结果', () => {
        ({ query, group, collection } = restoredSearch);
        search.value = query;
        grid();
      })
    );
    area.append(history);
  }
  area.append(view);
  shell.append(rail, area);
  page.replaceChildren(shell);
  const resize = new ResizeObserver(() => {
    for (const cards of view.querySelectorAll('.pin-demo-masonry,.pin-demo-related-cards')) {
      layout(cards);
    }
  });
  resizeByPage.get(page)?.disconnect();
  resizeByPage.set(page, resize);
  resize.observe(page);

  function button(className, label, action) {
    const control = el('button', className, label);
    control.type = 'button';
    control.addEventListener('click', action);
    return control;
  }

  function save(index, control) {
    const update = () => {
      const isSaved = saved.has(index);
      control.setAttribute('aria-pressed', String(isSaved));
      control.setAttribute('aria-label', (isSaved ? '取消收藏 ' : '收藏 ') + pins[index].title);
      control.textContent = isSaved ? '已收藏' : '收藏';
    };
    control.addEventListener('click', () => {
      const isSaved = saved.has(index);
      if (isSaved) saved.delete(index);
      else saved.add(index);
      if (collection && detailIndex === null) grid();
      else update();
      toast(isSaved ? '已取消收藏' : '已加入 LEEF 收藏夹');
    });
    update();
  }

  function card(index) {
    const pin = pins[index];
    const item = el('article', 'pin-demo-card');
    const open = button('pin-demo-card-open', '', () => detail(index));
    open.setAttribute('aria-label', '打开 ' + pin.title);
    open.dataset.guidePin = String(index);
    const image = el('img');
    image.src = imgs[index];
    image.alt = pin.title;
    image.style.setProperty('--pin-ratio', ratios[index]);
    open.append(image);
    const label = el('div', 'pin-demo-card-label');
    const favorite = el('button', 'pin-demo-card-save');
    favorite.type = 'button';
    save(index, favorite);
    label.append(el('span', '', pin.title), el('small', '', pin.maker));
    item.append(open, favorite, label);
    return item;
  }

  function layout(gallery) {
    const related = gallery.classList.contains('pin-demo-related-cards');
    const width = gallery.clientWidth || page.clientWidth;
    if (!width) return;
    const available = related ? (width >= 190 ? 2 : 1) : Math.max(1, Math.min(5, Math.floor(width / 218)));
    const count = Math.min(available, gallery.cards.length);
    if (!count || gallery.children.length === count) return;
    gallery.style.gridTemplateColumns = 'repeat(' + count + ', minmax(0, 1fr))';
    const columns = Array.from({length: count}, () => el('div', 'pin-demo-column'));
    const heights = Array(count).fill(0);
    gallery.cards.forEach(({node, index}) => {
      const column = heights.indexOf(Math.min(...heights));
      columns[column].append(node);
      heights[column] += 1 / ratios[index] + 0.28;
    });
    gallery.replaceChildren(...columns);
  }

  function gallery(className, ids) {
    const gallery = el('div', className);
    gallery.cards = ids.map(index => ({node: card(index), index}));
    return gallery;
  }

  function grid() {
    detailIndex = null;
    shelfButton.setAttribute('aria-pressed', String(collection));
    browse.setAttribute('aria-pressed', String(!collection));
    view.className = 'pin-demo-feed';
    view.replaceChildren();
    let ids = collection ? [...saved] : pinGroups[group][1] || allPins;
    const term = query.toLowerCase();
    if (!collection && term && !['white robot', 'robot', '机器人'].includes(term)) {
      ids = ids.filter(index => Object.values(pins[index]).some(value => value.toLowerCase().includes(term)));
    }
    if (!collection) {
      const tags = el('div', 'pin-demo-tags');
      tags.setAttribute('aria-label', '素材分类');
      for (const [index, [label]] of pinGroups.entries()) {
        const tag = button('', label, () => { group = index; grid(); });
        tag.setAttribute('aria-pressed', String(index === group));
        tags.append(tag);
      }
      view.append(tags);
    }
    if (ids.length) {
      const cards = gallery('pin-demo-masonry', ids);
      view.append(cards);
      layout(cards);
    } else {
      view.append(el('div', 'pin-demo-empty', collection ? '将光标移到图片上，即可收藏素材。' : '没有匹配的素材，试试其他关键词。'));
    }
    view.scrollTop = 0;
  }

  function detail(index) {
    detailIndex = index;
    const pin = pins[index];
    const main = el('article', 'pin-demo-main');
    const actions = el('div', 'pin-demo-actions');
    const favorite = el('button', 'pin-demo-save-pin');
    favorite.type = 'button';
    save(index, favorite);
    actions.append(button('pin-demo-back', '返回列表', grid), button('pin-demo-download', '下载图片', () => saveDialog(index)), favorite);
    const image = el('img', 'pin-demo-hero');
    image.src = imgs[index];
    image.alt = pin.title;
    image.addEventListener('contextmenu', event => {
      event.preventDefault();
      context(event.clientX, event.clientY, index);
    });
    main.append(actions, image, el('p', 'pin-demo-author', pin.title + ' · ' + pin.maker));
    const related = el('aside', 'pin-demo-related');
    const cards = gallery('pin-demo-related-cards', allPins.filter(id => id !== index));
    related.append(el('h3', '', '相关素材'), cards);
    view.className = 'pin-demo-detail';
    view.replaceChildren(main, related);
    layout(cards);
    view.scrollTop = 0;
  }

  function context(x, y, index) {
    shell.querySelector('.pin-demo-context')?.remove();
    const menu = el('div', 'pin-demo-context');
    menu.append(button('', '图片存储为…', () => {
      menu.remove();
      document.removeEventListener('pointerdown', dismiss, true);
      saveDialog(index);
    }));
    const dismiss = event => {
      if (!menu.contains(event.target)) {
        menu.remove();
        document.removeEventListener('pointerdown', dismiss, true);
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    shell.append(menu);
    const bounds = shell.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(x - bounds.left, bounds.width - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y - bounds.top, bounds.height - menu.offsetHeight - 4)) + 'px';
    menu.firstElementChild.focus();
  }
  function saveDialog(index){const shade=el('div','pin-demo-shade'),dialog=el('div','pin-demo-dialog');dialog.innerHTML='<div class="pin-demo-dialog-title">存储图片</div><label>存储为　<input aria-label="图片文件名"></label><div class="pin-demo-location">▾　下载</div><div class="pin-demo-dialog-list">最近使用　　下载　　桌面　　文稿</div><footer><button type="button" data-save="cancel">取消</button><button type="button" data-save="confirm">存储</button></footer>';dialog.querySelector('input').value=pins[index].name;shade.append(dialog);shell.append(shade);dialog.addEventListener('click',event=>{const action=event.target.closest('[data-save]')?.dataset.save;if(!action)return;if(action==='confirm')download(index,dialog.querySelector('input').value.trim());shade.remove()});}
  function download(index,name){const template=structuredClone(data.downloads.find(f=>f.type==='PNG')||data.download.file);template.name=name||pins[index].name;template.type='JPG';template.source='LEEF 素材库 · '+pins[index].title+' · 演示';template.preview=imgs[index];template.task='机器人设计';template.taskKey='robot';template.informationStatus='pending';
   delete template.imageSize;
   const designWindow = demo.$('[data-win="work-session"]');
   if (!model.paused) {
     const now = new Date();
     template.saved = (now.getMonth()+1) + ' 月 ' + now.getDate() + ' 日 · ' + now.toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit'});
     template.last = template.saved;
     template.history = [{ time: template.saved, title: '从素材库保存图片', detail: pins[index].title + (query ? ' · 搜索 ' + query : '') }];
     template.versions = [{ name: '原始下载文件', date: template.saved, current: true }];
     const designId = designWindow && !designWindow.hidden ? designWindow.dataset.designId : '';
     template.relations = designId ? [designId] : [];
     template.workSession = {
       pin: { index, title: pins[index].title, query, group, collection, scroll: view.scrollTop, time: template.saved },
       designId
     };
   }
   const file=model.download(template,{autoStage:false});
   file.name=name||pins[index].name;
   model.changed('download-name');
   pending.push(file);
   savedCount++;
   toast('已存储到下载　'+file.name);
   shelf();
   ask();
  }
  function toast(message){shell.querySelectorAll('.pin-demo-toast').forEach(n=>n.remove());const notice=el('div','pin-demo-toast',message);notice.setAttribute('role','status');shell.append(notice);setTimeout(()=>notice.remove(),2300)}
  function shelf(){
   shell.querySelector('.pin-demo-shelf')?.remove();
   if(savedCount)shell.append(el('div','pin-demo-shelf',savedCount+' 张图片已下载　⌄'));
  }
  function ask(){
   if(pending.length<3||shell.querySelector('.pin-demo-prompt'))return;
   const prompt=el('div','pin-demo-prompt');
   prompt.innerHTML='<strong>已下载 3 张照片</strong><p>要把这 3 张照片放入第三空间吗？</p><button type="button" data-answer="yes">放入第三空间</button><button type="button" data-answer="no">暂不</button>';
   shell.append(prompt);
   prompt.addEventListener('click',event=>{
    const answer=event.target.closest('[data-answer]')?.dataset.answer;
    if(!answer)return;
    prompt.remove();
    const files=pending.splice(0,3);
    if(answer==='yes'){
     model.stage(files.map(file=>file.id));
     announce('这 3 张照片已放入第三空间。');
     onBatchStaged?.(files);
    }else announce('这 3 张照片保留在下载文件夹。');
    ask();
   });
  }
  if (restoredIndex === null) grid();
  else {
    detail(restoredIndex);
    requestAnimationFrame(() => { view.scrollTop = Number.isFinite(snapshot.scroll) ? snapshot.scroll : 0; });
  }
  shelf();
  ask();
  scrollToWorkbench();
 }};
})();
