(() => {
  'use strict';

  const illustrations = {
    companion: [736, 875], blue: [736, 736], hello: [735, 736], orange: [735, 920],
    touch: [824, 1300], white: [736, 748], silver: [1000, 1035],
    round: [1080, 1350], crouch: [1200, 1500]
  };
  const examples = [
    ['dl04', '机器人设计评审记录.docx', 'DOCX'],
    ['dl01', '02f4b9a2379e6c792c18_双足机器人.jpg', 'JPG', 'companion'],
    ['dl09', '9d86348d5d7fe4450892_蓝色机器人.jpg', 'JPG', 'blue'],
    ['dl13', '94b7f1ff51bfd7166884_桌面伙伴.jpg', 'JPG', 'hello'],
    ['dl14', '38735f29b5901deff81a_橙白外壳.jpg', 'JPG', 'orange'],
    ['dl11', '646144fb57e163cb3e92_触摸交互.jpg', 'JPG', 'touch'],
    ['dl12', 'b5c7a463235f0c146a93_白色机器人.jpg', 'JPG', 'white'],
    ['dl15', 'bdd615925b90d4209032_银色机身.jpg', 'JPG', 'silver'],
    ['dl16', 'cb437f660b4b120774ce_圆形机身.jpg', 'JPG', 'round'],
    ['dl17', 'da526e3cb874b175c685_折叠形态.jpg', 'JPG', 'crouch'],
    ['dl02', 'EDEN260V_STL_试配', 'FOLDER', '', '2 个项目'],
    ['dl05', 'LEEF-Hardware-3D.html', 'HTML'],
    ['dl03', 'LEEF-Website-3D.zip', 'ZIP', '', '27.9 MB'],
    ['dl19', '2026设计理论阅读第二次课 (1).csv', 'CSV'],
    ['dl20', '2026设计理论阅读第二次课 (2).csv', 'CSV'],
    ['dl18', '2026设计理论阅读第二次课.csv', 'CSV'],
    ['dl21', 'LEEF_V4_网站方案_两条路线修订稿.md', 'MD'],
    ['dl22', 'LEEF_V4_网站框架与产品说明整理.md', 'MD']
  ];
  const descriptions = {DOCX: '文字文档', JPG: 'JPEG 图像', FOLDER: '文件夹', HTML: '网页文件', ZIP: '压缩归档', CSV: '表格', MD: 'Markdown 文档'};
  const dateFormat = new Intl.NumberFormat('en-US');
  const day = 86400000;

  function applyPreview(file, key) {
    const [width, height] = illustrations[key];
    file.preview = 'assets/pinterest-demo/pin-' + key + '.jpg';
    file.imageSize = dateFormat.format(width) + ' × ' + dateFormat.format(height);
  }

  function dayNumber(value) {
    return Date.parse(value.slice(0, 10) + 'T00:00:00Z') / day;
  }

  function prepare(data) {
    const today = dayNumber(data.download.file.modified);
    const files = new Map(data.downloads.map(file => [file.id, file]));
    for (const [index, [id, name, type, art, size]] of examples.entries()) {
      const file = files.get(id);
      if (!file) continue;
      Object.assign(file, {
        name, type, kind: descriptions[type],
        modified: new Date((today - (index >= 13 ? 1 : 0)) * day + (18 * 60 - index) * 60000).toISOString()
      });
      if (art) applyPreview(file, art);
      if (size) file.size = size;
    }
    const older = data.downloads.filter(file => !examples.some(([id]) => id === file.id));
    for (const [index, file] of older.entries()) {
      file.modified = new Date((today - 2 - (index % 6)) * day + (18 * 60 - index) * 60000).toISOString();
    }
    for (const [id, art] of [['image', 'white'], ['visual', 'round']]) {
      const file = data.files.find(item => item.id === id);
      if (file) applyPreview(file, art);
    }
  }

  function dateGroups(files, referenceDate) {
    const groups = [['今天', []], ['昨天', []], ['过去 7 天', []], ['更早', []]];
    const today = dayNumber(referenceDate);
    for (const file of files) {
      const age = today - dayNumber(file.modified || referenceDate);
      groups[age <= 0 ? 0 : age === 1 ? 1 : age <= 7 ? 2 : 3][1].push(file);
    }
    return groups.filter(([, entries]) => entries.length);
  }

  function symbol(file) {
    const icon = document.createElement('span');
    const artwork = window.LeefFileIcons?.forFile(file);
    if (artwork) {
      icon.className = 'file-symbol leef-file-art leef-file-' + artwork.kind;
      icon.setAttribute('aria-hidden', 'true');
      const image = document.createElement('img');
      image.src = artwork.src;
      image.alt = '';
      image.draggable = false;
      icon.append(image);
      return icon;
    }
    const shape = file.preview && ['PNG', 'JPG', 'JPEG', 'WEBP'].includes(file.type)
      ? 'photo' : 'document';
    icon.className = 'file-symbol leef-file-art leef-file-' + shape;
    icon.setAttribute('aria-hidden', 'true');
    icon.style.setProperty('--file-color', file.color || '#8a79b4');
    if (shape === 'photo') {
      const image = document.createElement('img');
      image.src = file.preview;
      image.alt = '';
      icon.append(image);
    } else {
      icon.dataset.format = file.type;
      const label = document.createElement('span');
      label.textContent = file.type;
      icon.append(label);
    }
    return icon;
  }

  window.LeefDownloadWorkspace = { prepare, symbol, dateGroups };
})();
