(() => {
  'use strict';

  const flow = window.LeefFunctionOneFlow;
  const textLayout = window.LeefFunctionOneTextLayout;
  const fileIcons = new Map();

  function loadFileIcon(file) {
    const artwork = window.LeefFileIcons?.forFile(file);
    if (!artwork) return undefined;
    if (!fileIcons.has(artwork.kind)) {
      const image = new Image();
      image.src = artwork.src;
      fileIcons.set(artwork.kind, { image, ready: image.decode().catch(() => {}) });
    }
    return fileIcons.get(artwork.kind);
  }

  const base = new URL('.', document.currentScript.src);
  const size = 512;
  const holdDuration = 550;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const artwork = new Map();
  const speech = window.LeefScreenSpeech;
  const cleanFrames = {
    '27:342': '57:2754',
    '27:495': '52:2653',
    '27:705': '57:2778',
    '27:949': '52:2748',
    '27:1055': '52:2792'
  };
  const carousel = { '27:326': 9, '27:342': 9, '27:358': 9, '57:2754': 9, '27:374': -457 };
  const tracks = [
    { asset: 'work-strip', x: 19, offsets: { '27:390': 19, '27:495': 19, '52:2653': 19, '27:600': 358, '27:705': 358, '44:2590': 358, '57:2778': 358, '27:810': 675 } },
    { asset: 'props-strip', x: 28, offsets: { '27:895': 26, '27:949': 26, '52:2748': 26, '27:1003': 353, '27:1055': 353, '52:2792': 353, '27:1107': 680 } }
  ];
  const summaryAction = {
    id: '101:6102', title: '已复制文件总结',
    prompt: '“按下左（A）键，帮你总结文件”'
  };
  const versionAction = {
    id: '101:6107', title: '已找到最新的版本',
    prompt: '“按一下左键，找到最新的版本”'
  };
  const screenActions = {
    '27:390': summaryAction, '27:495': summaryAction, '52:2653': summaryAction,
    '27:810': versionAction
  };
  const dialogBox = [46, 132.5, 420, 247];
  const confirm = { name:'确定', rect:[66, 308.5, 380, 53], trigger:'ON_CLICK' };
  const restoreResources = ['交互方案_v3.fig', 'ChatGPT 对话', '相关网页'];
  const sampleSummary = '这份 Figma 文件包含白色机器人的外形与交互设计，共有 5 个画布、250 张 PNG 图片、2 个交互原型和 4 个外部链接。';
  const sampleLatest = {
    id:'figv4', name:'交互方案_v4.fig', saved:'刚刚保存11月20日20:12', type:'FIG',
    location:'downloads', folderPath:['机器人交互方案','设计稿','历史版本'],
    modified:'2026-11-20T20:12:00+08:00'
  };
  const figmaFont = '"Noto Sans SC","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  const keys = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Escape: 27 };
  const keyLink = (id, code) => flow[id]?.links.find(r => r.trigger === 'ON_KEY_DOWN' && r.value.includes(code));
  const filename = id => id.replace(':', '-') + '.png';
  const valid = image => image?.complete && image.naturalWidth;
  const pathFor = file => file?.id === 'fig' ? '/Users/demo/Downloads/交互方案_v3.fig' :
    '/Users/demo/' + (file?.location === 'downloads' ? 'Downloads' : 'Desktop') + '/' + file?.name;

  function load(id) {
    if (!artwork.has(id)) {
      const image = new Image();
      image.src = new URL('frames/' + filename(cleanFrames[id] || id), base);
      const ready = image.decode().catch(() => new Promise((resolve, reject) => {
        if (image.complete) return valid(image) ? resolve() : reject(new Error('Missing hardware artwork ' + id));
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', reject, { once: true });
      }));
      artwork.set(id, { image, ready });
    }
    return artwork.get(id);
  }

  // Warm the opening, the two swipe paths and the first popup before rare branches.
  const first = [...new Set(['27:326','27:342','27:374','27:390','27:495','44:2590','27:705','27:810','27:895','27:949','27:1003','27:1055','27:1107','27:1245','52:2653','57:2778','52:2748','52:2792','carousel-strip','work-strip','props-strip','down'])];
  first.forEach(id => load(id).ready.catch(() => {}));
  const warm = () => Object.keys(flow).filter(id => !artwork.has(id)).forEach(id => load(id).ready.catch(() => {}));
  if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 2200 });
  else setTimeout(warm, 750);

  function ease(t, name) {
    // The Figma easing names are CSS cubic-bezier presets.
    const curves = { EASE_IN: [.42,0,1,1], EASE_OUT: [0,0,.58,1], EASE_IN_AND_OUT: [.42,0,.58,1] };
    const curve = curves[name] || curves.EASE_IN_AND_OUT;
    const value = (u, a, b) => 3 * (1-u)**2*u*a + 3*(1-u)*u*u*b + u*u*u;
    let left = 0, right = 1;
    for (let i = 0; i < 10; i++) {
      const center = (left + right) / 2;
      if (value(center, curve[0], curve[2]) < t) left = center; else right = center;
    }
    return value((left + right) / 2, curve[1], curve[3]);
  }

  function textFor(file, name, original) {
    const saved = file.saved || file.modified?.slice(0,10);
    const missing = '暂无记录';
    if (name === '文件标题') return original === '交互方案_v3.fig' ? file.name : saved || missing;
    if (name === '文件主题') return file.summary || file.task || file.name;
    if (name === '完整路径 · 值') return pathFor(file);
    if (name === '下载来源 · 值') return file.source || missing;
    if (name === '标签 · 值') return file.task || missing;
    if (name === '备注 · 值') return file.note || missing;
    if (name === '反馈内容' && original.includes('Macintosh HD')) return pathFor(file);
    if (name === '资源' || name === '资源名称') return original === '交互方案_v3.fig' ? file.name : original;
    if (name === 'LEEF 对话') {
      if (original.includes('已经识别')) return '“已识别为 ' + (file.type || '当前') + ' 文件”';
      if (original.includes('刚才在调整')) return '“这是你正在查看的文件。”';
      return original;
    }
    if (name === '名称' || name === '说明') {
      const history = [...(file.history || [])].reverse();
      const titles = ['今天 · 20:12 保存设计稿', '今天 · 20:08 编辑交互方案', '更早一次 · 11月14日', '首次创建· 11月12日'];
      const subtitles = ['最近会话 · 第 3 版', '同一会话 · Figma', '上一会话 · 第 2 版', 'figma网站创建'];
      const titleIndex = titles.indexOf(original);
      if (titleIndex !== -1) return history[titleIndex]?.title || missing;
      const subtitleIndex = subtitles.indexOf(original);
      if (subtitleIndex !== -1) return history[subtitleIndex]?.time || missing;
      const mapped = {
        'Figma 画布': '文件类型', '5 个 · canvas.fig': file.kind || file.type || missing,
        'PNG 图片': '文件大小', '250 个': file.size || missing,
        '交互原型': '版本记录', '2 个': Array.isArray(file.versions) ? file.versions.length + ' 个' : missing,
        '外部链接': '关联文件', '4 个': Array.isArray(file.relations) ? file.relations.length + ' 个' : missing,
        '设计稿与交互验证画板': file.workSession?.designId || (window.LeefFileIcons.isFig(file) ? file.name : missing),
        '方案需求讨论': missing,
        'Pinterest和Github等': file.workSession?.pin?.title || file.source || missing,
        '优先复用 Figma 窗口': file.kind || file.type || missing,
        '机器人交互需求': missing,
        'LEEF 硬件介绍': file.source || missing
      };
      return mapped[original] ?? original;
    }
    return original;
  }

  function protectDialog(ctx, panel, overlayText) {
    if (!panel || overlayText) return;
    const [x,y,w,h,radius] = panel;
    ctx.beginPath();
    ctx.rect(0,0,size,size);
    ctx.roundRect(x,y,w,h,radius || 28);
    ctx.clip('evenodd');
  }

  function replaceText(ctx, label, value, panel) {
    const [name, original, box, clip, fontSize, bold, center, color] = label;
    if(value===original)return;
    const [x,y,w,h]=box;
    const insideDialog=/^(资源|资源名称|反馈内容)$/.test(name) || (name==='说明' && panel && x===86 && y>=219 && y<=331);
    const left=Math.max(Math.floor(x),Math.ceil(clip[0]),0);
    const right=Math.min(Math.ceil(x+w),Math.floor(clip[2]-2),size);
    const top=Math.max(Math.floor(y),Math.ceil(clip[1]),0);
    const bottom=Math.min(Math.ceil(y+h),Math.floor(clip[3]),size);
    if(right<=left || bottom<=top)return;
    // Read the original background on each side of the text box. This also
    // preserves the source gradient on animated speech bubbles.
    const rows=bottom-top;
    const dim=panel&&!insideDialog ? .45 : 1;
    const foreground=color.map(c=>Math.round(c*dim));
    const leftEdge=ctx.getImageData(Math.max(0,left-2),top,1,rows).data;
    const rightEdge=name==='LEEF 对话' ? ctx.getImageData(Math.min(size-1,right+2),top,1,rows).data : leftEdge;
    const source=ctx.getImageData(left,top,right-left,rows);
    const patch=ctx.createImageData(right-left,rows);
    const background=[0,0,0], delta=[0,0,0];
    for(let row=0;row<rows;row++)for(let col=0;col<patch.width;col++){
      const t=col/Math.max(patch.width-1,1);
      const offset=(row*patch.width+col)*4;
      let magnitude=0, projection=0;
      for(let c=0;c<3;c++){
        background[c]=leftEdge[row*4+c]+t*(rightEdge[row*4+c]-leftEdge[row*4+c]);
        delta[c]=foreground[c]-background[c];
        magnitude+=delta[c]*delta[c];
        projection+=(source.data[offset+c]-background[c])*delta[c];
      }
      const coverage=magnitude ? projection/magnitude : 0;
      if(coverage<.025||coverage>1.15)continue;
      const differs=delta.some((d,c)=>Math.abs(source.data[offset+c]-background[c]-coverage*d)>8);
      if(differs)continue;
      for(let c=0;c<3;c++)patch.data[offset+c]=background[c];
      patch.data[offset+3]=255;
    }
    const tile=document.createElement('canvas');
    tile.width=patch.width;tile.height=patch.height;
    tile.getContext('2d').putImageData(patch,0,0);

    ctx.save();
    protectDialog(ctx,panel,insideDialog);
    ctx.beginPath();ctx.rect(left,top,right-left,rows);ctx.clip();
    ctx.drawImage(tile,left,top);
    ctx.font=(bold ? '700 ' : '400 ')+fontSize+'px "PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
    ctx.fillStyle='rgb('+foreground.join(',')+')';
    ctx.textAlign=center?'center':'left';ctx.textBaseline='middle';
    const width=right-left-2;
    const lines=[];
    let line='';
    for(const char of String(value)){
      if(line && ctx.measureText(line+char).width>width){lines.push(line);line='';}
      line+=char;
    }
    if(line)lines.push(line);
    const maxLines=name==='LEEF 对话'?Math.max(1,Math.floor(h/(fontSize*1.25))):1;
    if(lines.length>maxLines){
      lines.length=maxLines;
      let tail=lines[maxLines-1];
      while(tail && ctx.measureText(tail+'…').width>width)tail=tail.slice(0,-1);
      lines[maxLines-1]=tail+'…';
    }
    lines.forEach((str,i)=>ctx.fillText(str,center?(left+right)/2:left,y+h/2+(i-(lines.length-1)/2)*fontSize*1.25,width));
    ctx.restore();
  }


  function panelFill(ctx,x,y,w,h,r,color) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }

  function violetGradient(ctx,x,y,w,h) {
    const gradient=ctx.createLinearGradient(x,y,x+w,y+h);
    gradient.addColorStop(0,'#4036ff');
    gradient.addColorStop(1,'#be62ff');
    return gradient;
  }

  function figmaText(ctx,value,x,y,width,fontSize,color,bold=false,align='center') {
    ctx.font=(bold?'700 ':'400 ')+fontSize+'px '+figmaFont;
    ctx.fillStyle=color;
    ctx.textAlign=align;
    ctx.textBaseline='middle';
    ctx.fillText(value,x,y,width);
  }

  function paintDialog(ctx,dialog,alpha,file,versionIcon) {
    ctx.save();
    ctx.globalAlpha=alpha;
    panelFill(ctx,...dialogBox,31,'#242438');
    figmaText(ctx,dialog.title,256,174,374,27,'#faf8ff',true);
    if(dialog.action===summaryAction) {
      figmaText(ctx,'「'+file.name+'」总结提示词.md',256,226,374,19,'#bebad1');
      figmaText(ctx,dialog.message,256,250,374,19,'#bebad1');
    } else if(dialog.version) {
      if(valid(versionIcon?.image))ctx.drawImage(versionIcon.image,105,211.5,78,78);
      figmaText(ctx,dialog.version.name,195,238.5,211,25,'#fff',true,'left');
      figmaText(ctx,dialog.version.saved||'暂无保存时间',195,271.5,211,15,'#c5c5c5',false,'left');
    } else {
      figmaText(ctx,'暂无可用的新版本记录',256,251,374,19,'#bebad1');
    }
    panelFill(ctx,...confirm.rect,26,violetGradient(ctx,...confirm.rect));
    figmaText(ctx,confirm.name,256,334,364,19,'#fff',true);
    ctx.restore();
  }

  const stripScreens = {
    'work-strip': { x:19, slices:[['52:2653',19],['57:2778',358],['27:810',675]] },
    'props-strip': { x:28, slices:[['52:2748',26],['52:2792',353],['27:1107',680]] }
  };

  function create({ canvas, onPaint = () => {}, onState = () => {}, onAction = () => {} }) {
    const ctx = canvas.getContext('2d');
    const composed = new Map();
    let id, file, fileIcon, pending, currentTimer, raf, epoch = 0, drag, entered = 0;
    let pressTimer, tapAction, suppressUntil = 0;
    let dialog, dialogClosing = false, dialogOpacity = 0;
    let versionIcon;
    const summaryText = () => sample() ? sampleSummary : file.summary;
    const latestVersion = () => file.latestVersion || (sample() ? sampleLatest : undefined);
    let selection = 0;
    let paintToken = 0;
    const sample = () => file?.id === 'fig' || file?.name === '交互方案_v3.fig';

    function frameArt(key) {
      if(composed.has(key))return composed.get(key);
      const image=artwork.get(key)?.image;
      if(!valid(image))return null;
      const strip=stripScreens[key], layout=textLayout[cleanFrames[key] || key];
      if(!file || (!layout && (!strip || sample())))return image;
      if(layout && sample() && !fileIcon)return image;
      if(strip && strip.slices.some(([id])=>!valid(artwork.get(id)?.image)))return image;
      const surface=document.createElement('canvas');
      surface.width=image.naturalWidth;surface.height=image.naturalHeight;
      const painter=surface.getContext('2d',{willReadFrequently:true});
      painter.drawImage(image,0,0);
      if(strip){
        for(const [id,y] of strip.slices)painter.drawImage(frameArt(id),strip.x,190,464,322,0,y,464,322);
      }else{
        if(!sample())for(const label of layout?.labels??[]){
          const value=textFor(file,label[0],label[1]);
          replaceText(painter,label,value,layout.panel);
        }
        if(layout && valid(fileIcon?.image)){
          painter.save();
          protectDialog(painter,layout.panel,false);
          painter.fillStyle='#000';
          painter.fillRect(36,38,80,80);
          painter.globalAlpha=layout.panel ? .45 : 1;
          painter.drawImage(fileIcon.image,31,32,88,88);
          painter.restore();
        }
      }
      composed.set(key,surface);
      return surface;
    }
    function draw(key,...args) {
      const image=frameArt(key);
      if(!image)return false;
      ctx.drawImage(image,...args);
      return true;
    }

    function speechFor(key) {
      const action = key === '27:495' || key === '27:810' ? screenActions[key] : null;
      const label = textLayout[key]?.labels.find(row => row[0] === 'LEEF 对话');
      if (action) return { message: action.prompt, top: 126, duration: key === '27:810' ? 4200 : 3000 };
      if (!label || !cleanFrames[key] || !file) return null;
      return { message: textFor(file, label[0], label[1]), top: label[2][1] - 14, duration: 3000 };
    }

    function paintSpeech(key, now, opacity = 1) {
      const entry = speechFor(key);
      if (!entry) return;
      const {alpha, dy} = speech.pose(now - entered, entry.duration);
      speech.paint(ctx, { lines: [entry.message], top: entry.top, tailX: 425, fontSize: 21, alpha: alpha * opacity, dy });
    }

    function resumeSpeech() {
      cancelAnimationFrame(raf);
      const key = id;
      const entry = speechFor(key);
      if (!entry) return;
      const token = paintToken;
      function animate(now) {
        if (id !== key || pending || dialog || token !== paintToken) return;
        still(key, 1, now);
        if (now - entered < entry.duration) raf = requestAnimationFrame(animate);
      }
      raf = requestAnimationFrame(animate);
    }

    function still(key,dialogOpacity=1,now=performance.now()) {
      ctx.clearRect(0,0,size,size);
      ctx.fillStyle = '#000';
      ctx.fillRect(0,0,size,size);
      draw(key,0,0,size,size);
      if(!dialog)paintSpeech(key,now);
      if(dialog && dialogOpacity>0)paintDialog(ctx,dialog,dialogOpacity,file,versionIcon);
      onPaint(canvas);
    }
    function blend(from,to,t,edge,axis) {
      const fromCarousel = carousel[from], toCarousel = carousel[to];
      const common = tracks.find(track => track.offsets[from] !== undefined && track.offsets[to] !== undefined &&
        track.offsets[from] !== track.offsets[to]);
      if ((fromCarousel !== undefined && toCarousel !== undefined && fromCarousel !== toCarousel) && valid(artwork.get('carousel-strip')?.image)) {
        draw(from,0,0,size,size);
        ctx.save();
        ctx.globalAlpha=t;
        draw(to,0,0,size,190,0,0,size,190);
        ctx.restore();
        ctx.fillStyle='#000';ctx.fillRect(0,190,size,322);
        draw('carousel-strip',fromCarousel+(toCarousel-fromCarousel)*t,196,980,272);
        draw('down',158,339,186,173);
      } else if (common && valid(artwork.get(common.asset)?.image)) {
        draw(from,0,0,size,size);
        ctx.save();ctx.globalAlpha=t;
        draw(to,0,0,size,size);
        ctx.restore();
        ctx.save();ctx.beginPath();ctx.rect(common.x,190,464,322);ctx.clip();
        draw(common.asset,common.x,190-(common.offsets[from]+(common.offsets[to]-common.offsets[from])*t),464,982);
        ctx.restore();
      } else if (edge.transition === 'SLIDE_IN' && axis && (edge.direction || axis==='x')) {
        // Keep the header on the glass while the native slide moves the card below it.
        draw(from,0,0,size,size);
        const horizontal=axis==='x';
        const shift=(1-t)*(horizontal?size:322);
        const sign=edge.direction==='RIGHT'||edge.direction==='BOTTOM'?-1:1;
        ctx.save();ctx.beginPath();ctx.rect(0,190,size,322);ctx.clip();
        draw(to,horizontal?sign*shift:0,horizontal?0:sign*shift,size,size);
        ctx.restore();
        ctx.save();ctx.globalAlpha=t;draw(to,0,0,size,190,0,0,size,190);ctx.restore();
      } else {
        draw(from,0,0,size,size);
        ctx.save();ctx.globalAlpha=t;draw(to,0,0,size,size);ctx.restore();
      }
      paintSpeech(from,performance.now(),1-t);
      onPaint(canvas);
    }
    var perfVisible=true, perfDeferred=false, perfIO=null;
    function schedule() {
      if(dialog)return;
      // perf: 屏幕外或标签页隐藏时暂停自动推进，回到视口再继续
      let perfEl=null; try{perfEl=canvas;}catch(_){}
      if(!perfIO&&'IntersectionObserver' in window&&perfEl){
        perfIO=new IntersectionObserver(([e])=>{perfVisible=e.isIntersecting;if(perfVisible&&perfDeferred&&!document.hidden){perfDeferred=false;schedule();}},{rootMargin:'200px 0px'});
        perfIO.observe(perfEl);
        document.addEventListener('visibilitychange',()=>{if(!document.hidden&&perfVisible&&perfDeferred){perfDeferred=false;schedule();}});
      }
      if(!perfVisible||document.hidden){perfDeferred=true;return;}
      const edge = flow[id]?.links.find(item => item.trigger === 'AFTER_TIMEOUT');
      if(edge)currentTimer=setTimeout(()=>go(edge),edge.value >= 15 ? edge.value : edge.value*1000);
    }
    async function go(edge, axis, fraction=0) {
      if (!id || !edge || !flow[edge.to] || pending || dialog) return false;
      const from=id, token=++epoch, dest=edge.to;
      clearTimeout(currentTimer);cancelAnimationFrame(raf);
      pending=dest;
      if (dest==='27:1139') onAction('copy',file,pathFor(file));
      if (dest==='27:1193') onAction('open',file);
      if (/^正在恢复/.test(flow[dest].name) && /^恢复前确认/.test(flow[from].name)) {
        selection=Number(flow[from].name.split(' · ').at(-1));
      }
      if (/^恢复结果/.test(flow[from].name) && dest==='27:600') onAction('restore',file,selection);
      try { await load(dest).ready; }
      catch { if(token===epoch){pending=null;schedule();}return false; }
      if(token!==epoch)return false;
      id=dest;pending=null;
      const started=performance.now();
      const duration=reduced.matches?0:edge.ms*(1-fraction);
      onState(id,flow[id]);
      const paint = ++paintToken;
      const finish = () => { entered=performance.now();still(dest);resumeSpeech();schedule(); };
      if(!duration){finish();return true;}
      function animate(now) {
        if(token!==epoch||paint!==paintToken)return;
        const t=Math.min(1,Math.max(0,(now-started)/duration));
        if(t===1){finish();return;}
        blend(from,dest,fraction+(1-fraction)*ease(t,edge.easing),edge,axis);
        raf=requestAnimationFrame(animate);
      }
      raf=requestAnimationFrame(animate);
      return true;
    }

    function announceState() {
      if(dialog)onState(dialog.action.id,{name:dialog.title,links:[confirm],modal:true});
      else onState(id,id ? flow[id] : undefined);
    }

    function fadeDialog(closing) {
      cancelAnimationFrame(raf);
      const token=++paintToken;
      const start=performance.now();
      const initial=dialogOpacity;
      const target=closing ? 0 : 1;
      function render(now){
        if(token!==paintToken)return;
        const t=reduced.matches ? 1 : Math.min(1,Math.max(0,(now-start)/220));
        const opacity=t===1 ? 1 : ease(t,'EASE_IN_AND_OUT');
        dialogOpacity=initial+(target-initial)*opacity;
        still(id,dialogOpacity);
        if(t<1)raf=requestAnimationFrame(render);
        else if(!closing){dialog.visible=true;}
        else{
          dialog=undefined;
          dialogClosing=false;
          announceState();
          still(id);resumeSpeech();schedule();
        }
      }
      render(start);
    }

    function showDialog(action) {
      if(!id||pending||dialog)return false;
      clearTimeout(currentTimer);
      drag=null;
      const state={action,title:action.title};
      dialog=state;
      dialogOpacity=0;
      if(action===summaryAction){
        const summary=summaryText();
        state.title=summary ? '正在复制文件总结' : '暂无文件总结';
        state.message=summary ? '正在写入剪贴板' : '这个文件暂无可复制的内容';
        if(summary){
          let copy;
          try {copy=navigator.clipboard?.writeText('# '+file.name+' 文件总结\n\n'+summary);}
          catch {copy=undefined;}
          const copiedFile=file;
          const settle=copied=>{
            if(copied)onAction('summary-copied',copiedFile);
            if(dialog!==state||dialogClosing)return;
            state.title=copied?action.title:'未能复制文件总结';
            state.message=copied?'已经复制在粘贴板上':'浏览器未能写入剪贴板';
            announceState();
            if(state.visible)still(id);
          };
          if(copy)copy.then(()=>settle(true),()=>settle(false));
          else queueMicrotask(()=>settle(false));
        }
      } else {
        state.version=latestVersion();
        if(!state.version)state.title='未找到新的版本';
        versionIcon=state.version&&loadFileIcon(state.version);
        versionIcon?.ready.then(()=>{if(dialog===state&&!dialogClosing&&state.visible)still(id);});
      }
      announceState();
      fadeDialog(false);
      if(state.version)onAction('reveal-version',file,state.version);
      return true;
    }

    function dismissDialog() {
      if(!dialog||dialogClosing)return false;
      dialogClosing=true;
      fadeDialog(true);
      return true;
    }

    async function open(selected, start) {
      if(!selected?.name||(start&&!flow[start]))return false;
      if(id && (!start||id===start) && file?.id===selected.id && file?.name===selected.name)return false;
      start ||= '27:326';
      close();const token=++epoch;
      file=selected;
      fileIcon=loadFileIcon(selected);
      try{await Promise.all([load(start).ready,fileIcon?.ready]);}catch{return false;}
      if(token!==epoch)return false;
      id=start;entered=performance.now();
      still(id);onState(id,flow[id]);resumeSpeech();schedule();return true;
    }
    function close() {
      ++epoch;
      clearTimeout(currentTimer);clearTimeout(pressTimer);cancelAnimationFrame(raf);
      id=undefined;pending=null;drag=null;file=null;fileIcon=null;dialog=null;dialogClosing=false;tapAction=null;versionIcon=null;composed.clear();
      onState(null);
    }
    function nav(code) {
      const edge=keyLink(id,code);
      return go(edge,code===37||code===39?'x':'y');
    }
    function physical() {
      const action=screenActions[id];
      return action ? showDialog(action) : go(keyLink(id,65));
    }
    function pressStart() {
      clearTimeout(pressTimer);
      tapAction=!dialog ? screenActions[id] : undefined;
      if(tapAction)return true;
      if(dialog||!keyLink(id,65))return false;
      pressTimer=setTimeout(physical,holdDuration);
      return true;
    }
    function pressEnd(activate=false){
      clearTimeout(pressTimer);
      const action=tapAction;
      tapAction=undefined;
      if(activate&&action&&action===screenActions[id])return physical();
      return false;
    }
    function tap(x,y) {
      const inHit=({rect:[left,top,w,h]})=>x>=left&&x<=left+w&&y>=top&&y<=top+h;
      if(dialog)return inHit(confirm)&&dismissDialog();
      if(performance.now()<suppressUntil)return false;
      const edge=flow[id]?.links.find(r=>r.trigger==='ON_CLICK'&&!r.name.includes('模拟硬件左键')&&inHit(r));
      return go(edge,edge?.name.includes('切换')?'x':edge?.name.includes('滑动')?'y':undefined);
    }
    function start(point) {
      if(!id||pending||dialog)return false;
      drag={point,dx:0,dy:0};
      return true;
    }
    function move(point) {
      if(!drag)return;
      drag.dx=point.x-drag.point.x;drag.dy=point.y-drag.point.y;
      if(pending||Math.hypot(drag.dx,drag.dy)<10)return;
      clearTimeout(currentTimer);
      const horizontal=Math.abs(drag.dx)>Math.abs(drag.dy);
      const code=horizontal?(drag.dx<0?39:37):(drag.dy<0?40:38);
      const edge=keyLink(id,code);
      if(!edge||!valid(artwork.get(edge.to)?.image)) { if(drag.progress)still(id);drag.progress=0;return; }
      cancelAnimationFrame(raf);
      drag.progress=Math.min(.83,Math.abs(horizontal?drag.dx:drag.dy)/(horizontal?440:320));
      blend(id,edge.to,drag.progress,edge,horizontal?'x':'y');
    }
    function end(point,cancelled=false) {
      if(!drag)return false;
      const gesture=drag;drag=null;
      const dx=point.x-gesture.point.x,dy=point.y-gesture.point.y;
      const horizontal=Math.abs(dx)>Math.abs(dy);
      if(cancelled || Math.max(Math.abs(dx),Math.abs(dy))<35){
        if(gesture.progress){still(id);resumeSpeech();}
        clearTimeout(currentTimer);schedule();
        return false;
      }
      suppressUntil=performance.now()+280;
      const edge=keyLink(id,horizontal?(dx<0?39:37):(dy<0?40:38));
      if(!edge){still(id);resumeSpeech();clearTimeout(currentTimer);schedule();return true;}
      go(edge,horizontal?'x':'y',gesture.progress||0);
      return true;
    }
    function keyboard(event) {
      if(!id||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return false;
      const key=event.key;
      if(dialog){
        if(key==='Escape'||key==='Enter'){
          event.preventDefault();
          if(!event.repeat)dismissDialog();
          return true;
        }
        if(key in keys || key.toLowerCase()==='a'){event.preventDefault();return true;}
        return false;
      }
      if(key.toLowerCase()==='a'&&(screenActions[id]||keyLink(id,65))){
        event.preventDefault();
        if(!event.repeat)physical();
        return true;
      }
      if(!Object.hasOwn(keys,key)||!keyLink(id,keys[key]))return false;
      event.preventDefault();nav(keys[key]);return true;
    }
    return { open,close,nav,physical,pressStart,pressEnd,tap,start,move,end,keyboard,
      get id(){return id;},get file(){return file;},
      get shortAction(){return !dialog&&Boolean(screenActions[id]);},
      canAct:()=>!dialog&&Boolean(screenActions[id]||keyLink(id,65)) };

  }

  function mount({ screen, onAction, onState = () => {} }) {
    const layer=document.createElement('div');
    layer.className='leef-function-one';
    layer.hidden=true;layer.tabIndex=0;
    layer.setAttribute('role','region');layer.setAttribute('aria-label','可滑动的 LEEF 文件情境和文件属性');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const controls=document.createElement('div');
    controls.className='leef-function-one-controls';
    layer.append(canvas,controls);screen.append(layer);
    let focusBeforeDialog;
    const controller=create({canvas,onAction,onState(id,frame) {
      const previousModal=layer.getAttribute('role')==='dialog';
      const modal=Boolean(frame?.modal);
      if(modal&&!previousModal)focusBeforeDialog=document.activeElement;
      layer.hidden=!id;
      layer.setAttribute('role',modal?'dialog':'region');
      layer.setAttribute('aria-label',modal?frame.name:'可滑动的 LEEF 文件情境和文件属性');
      if(modal)layer.setAttribute('aria-modal','true');else layer.removeAttribute('aria-modal');
      layer.dataset.frame=id||'';
      const focusedHit=controls.contains(document.activeElement) ? document.activeElement.dataset.hit : undefined;
      const restoreMask=Number(frame?.name.match(/^恢复前确认 · ([0-7])$/)?.[1]);
      let restoreFocus;
      controls.replaceChildren();
      if(id) {
        canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',frame.name);
        for(const hit of frame.links.filter(r=>r.trigger==='ON_CLICK'&&!r.name.includes('模拟硬件左键'))) {
          const [x,y,w,h]=hit.rect;
          const button=document.createElement('button');
          button.type='button';button.dataset.hit=hit.name;
          if(hit.name==='完成')button.dataset.done='';
          const resourceIndex=restoreResources.indexOf(hit.name);
          const isResource=Number.isInteger(restoreMask)&&resourceIndex>=0;
          button.setAttribute('aria-label',isResource&&resourceIndex===0 ? controller.file.name : hit.name);
          if(isResource)button.setAttribute('aria-pressed',String(Boolean(restoreMask & (1 << resourceIndex))));
          Object.assign(button.style,{left:x/size*100+'%',top:y/size*100+'%',width:w/size*100+'%',height:h/size*100+'%'});
          button.addEventListener('click',()=>controller.tap(x+w/2,y+h/2));
          controls.append(button);
          if(hit.name===focusedHit)restoreFocus=button;
        }
      }
      if(modal)controls.firstElementChild?.focus({preventScroll:true});
      else if(previousModal){
        if(id)(focusBeforeDialog?.isConnected ? focusBeforeDialog : layer).focus({preventScroll:true});
        focusBeforeDialog=undefined;
      }else if(focusedHit&&id){
        (restoreFocus||layer).focus({preventScroll:true});
      }
      onState(id,frame);
    }});
    function point(event) {
      const r = layer.getBoundingClientRect();
      // Invert the hardware LCD's projective plane, not its bounding box.
      if (screen.hasAttribute('data-case-projective')) {
        const plane = screen.closest('.case-restore-device, .case-understand-hardware');
        const transform = getComputedStyle(screen).transform;
        if (plane && transform !== 'none') {
          const bounds = plane.getBoundingClientRect();
          const scale = plane.clientWidth / bounds.width;
          if (Number.isFinite(scale) && scale > 0) {
            const matrix = new DOMMatrixReadOnly(transform);
            const local = matrix.inverse().transformPoint(new DOMPoint(
              (event.clientX - bounds.left) * scale, (event.clientY - bounds.top) * scale, 0, 1));
            if (local.w) return {
              x: local.x / local.w * size / layer.offsetWidth,
              y: local.y / local.w * size / layer.offsetHeight
            };
          }
        }
      }
      if (screen.hasAttribute('data-case-rotated')) {
        const transform = getComputedStyle(screen).transform;
        if (transform !== 'none') {
          const width = layer.offsetWidth;
          const height = layer.offsetHeight;
          const matrix = new DOMMatrixReadOnly(transform);
          const corners = [
            new DOMPoint(0, 0), new DOMPoint(width, 0),
            new DOMPoint(0, height), new DOMPoint(width, height)
          ].map(point => matrix.transformPoint(point));
          const left = r.left - Math.min(...corners.map(point => point.x));
          const top = r.top - Math.min(...corners.map(point => point.y));
          const point = matrix.inverse().transformPoint(new DOMPoint(event.clientX - left, event.clientY - top));
          return {x: point.x * size / width, y: point.y * size / height};
        }
      }
      return {x: (event.clientX - r.left) * size / r.width, y: (event.clientY - r.top) * size / r.height};
    }
    let pointer;
    layer.addEventListener('pointerdown',event=>{
      if(!event.isPrimary||event.button!==0||!controller.start(point(event)))return;
      pointer=event.pointerId;
    });
    layer.addEventListener('pointermove',event=>{
      if(pointer===event.pointerId)controller.move(point(event));
    });
    for(const type of ['pointerup','pointercancel','pointerleave'])layer.addEventListener(type,event=>{
      if(pointer!==event.pointerId)return;
      pointer=undefined;
      if(controller.end(point(event),type!=='pointerup'))event.preventDefault();
    });
    let wheelAt=0;
    layer.addEventListener('wheel',event=>{
      event.preventDefault();const now=performance.now();
      if(now-wheelAt<340||Math.max(Math.abs(event.deltaY),Math.abs(event.deltaX))<4)return;
      wheelAt=now;controller.nav(Math.abs(event.deltaX)>Math.abs(event.deltaY)?(event.deltaX>0?39:37):(event.deltaY>0?40:38));
    },{passive:false});
    layer.addEventListener('keydown',event=>controller.keyboard(event));
    return Object.assign(controller,{layer});
  }

  window.LeefFunctionOne={create,mount,pathFor,holdDuration,sampleLatest};
})();
