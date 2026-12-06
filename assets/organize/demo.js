(() => {
  'use strict';

  const originals = [
    '8f3a9b2.pdf','download_02.png','final_new.fig','notes.pdf','气泡动效.png','项目提案.pptx',
    '交互流程.fig','桌面动线.fig','按键反馈.fig','开发说明.pdf','案例摘录.pdf','硬件外观.png'
  ];
  const names = ['ESP32_屏幕交互规范.pdf','智能体气泡参考.png','LEEF_交互方案.fig'];
  const strategies = {20:'智能识别',21:'我的规则',22:'文件格式'};
  function file(index,name=originals[index]){
    return {name,original:originals[index],type:name.split('.').at(-1).toUpperCase()};
  }
  const group = (name,ids) => ({name,files:ids.map(index=>file(index))});
  function filesFor(key, sourceFiles){
    const mode=key.slice(-2);
    if(sourceFiles){
      const grouped=new Map();
      for(const file of sourceFiles){
        let name=file.task||'待确认归属';
        if(mode==='22')name=file.type+' 文件';
        if(mode==='21')name=/^(PNG|JPG|JPEG|SVG|WEBP)$/.test(file.type)?'设计素材'
          :/^(FIG|PPT|PPTX)$/.test(file.type)?'设计稿':'参考资料';
        if(!grouped.has(name))grouped.set(name,[]);
        grouped.get(name).push({...file,original:file.name});
      }
      return {groups:[...grouped].map(([name,files])=>({name,files})),strategy:strategies[mode]};
    }
    let groups;
    if(mode==='20'){
      groups=[{name:'LEEF 交互设计',files:names.map((name,index)=>file(index,name))}];
    }else if(mode==='22'){
      groups=[group('PDF 文档',[0,3]),group('图片',[1,4]),group('Figma 文件',[2]),group('演示文稿',[5])];
    }else{
      groups=[group('设计稿',[2,6,7,8,5]),group('参考资料',[0,3,9,10]),group('设计素材',[1,4,11])];
    }
    return {groups,strategy:strategies[mode]};
  }

  function mount(root,{symbol,close}) {
    const el=(tag,cls,label)=>{const n=document.createElement(tag);n.className=cls||'';if(label)n.textContent=label;return n;};
    const panel=el('section','leef-organize-desktop');
    panel.hidden=true;panel.setAttribute('aria-label','电脑端文件整理反馈');
    const top=el('header'),title=el('h2'),exit=el('button','','关闭');
    exit.type='button';exit.addEventListener('click',close);
    top.append(title,exit);
    const status=el('p','leef-organize-status');
    status.setAttribute('role','status');
    const body=el('div','leef-organize-files');
    panel.append(top,status,body);root.append(panel);
    let lastPlan;
    function item(f,showOriginal){
      const out=el('li','leef-organize-file');
      out.append(symbol(f),el('span','',showOriginal&&f.name!==f.original?f.original+' → '+f.name:f.name));
      return out;
    }
    function show(state){
      panel.hidden=!state;
      if(!state){lastPlan=undefined;return;}
      const {key,scope,completion,ruleOptions,files}=state;
      const step=Number(key.slice(1)),isDownload=key[0]==='A';
      const place=isDownload?'下载':scope==='project'?'LEEF 项目':'桌面';
      const label=step===30?'整理完成':step>=20?'整理方案预览':step===15?'我的规则 · 语音转写':step===14?'我的规则 · 设置':step>=10?'选择整理策略':isDownload?'下载文件':'待整理文件';
      panel.dataset.step=String(step);
      title.textContent=place+' · '+label;
      body.replaceChildren();
      if(step===1)lastPlan=undefined;
      if(step>=20&&step<30)lastPlan=filesFor(key,files);
      if((step>=20&&lastPlan)){
        const {groups,strategy}=lastPlan;
        const count=groups.reduce((n,g)=>n+g.files.length,0);
        status.textContent=step===30
          ? '已整理 '+(completion?.count??count)+' 个文件 · 分为 '+groups.length+' 组'
          : strategy+' · '+count+' 个文件 · 建议分为 '+groups.length+' 组';
        for(const group of groups){
          const section=el('section','leef-organize-group');
          const heading=el('h3','',group.name+' · '+group.files.length+' 个文件');
          const list=el('ul');
          list.append(...group.files.map(f=>item(f,step!==30)));
          section.append(heading,list);body.append(section);
        }
      }else{
        const count=files?.length??(isDownload?(step===4?4:3):12);
        const choices={10:'智能识别 · 根据工作情境整理',11:'我的规则 · 根据自定义规则整理',12:'文件格式 · 根据文件属性整理'};
        status.textContent=choices[step]||(step===3||isDownload&&step===4?'已暂存 '+count+' 个文件':step===4?'已推迟本次整理，文件仍在原位置':step===14?'PPT 与对应 PDF 放在一起，图片素材单独归类。':step===15?'语音转写演示 · '+(ruleOptions.join('、')||'请选择规则'):(isDownload&&step===1?'你有 '+count+' 个新文件可以整理':'发现 '+count+' 个可整理文件'));
        const list=el('ul');
        list.append(...(files??Array.from({length:count},(_,i)=>file(i))).map(f=>item(f,false)));
        body.append(list);
      }
    }
    return {show};
  }
  window.LeefOrganizeDemo={filesFor,mount};
})();
