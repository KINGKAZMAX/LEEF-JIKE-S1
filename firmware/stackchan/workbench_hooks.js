 // Inserted into the local workbench so device gestures use the original screen controllers.
 window.LeefStackChanWorkflows = {
  form(index) {
   if (!LeefAvatar.variants[index]) return;
   appearance.default = index;
   syncAppearance();
  },
  async gesture([kind, x0, y0, x1, y1, duration]) {
   if (kind === 1) {
    const current = model.get();
    const file = current && current.type !== 'FOLDER' ? current : model.files.find(item => item.type !== 'FOLDER');
    if (file) showFunctionOne(file, true);
    return;
   }
   if (kind === 2) {
    const staged = model.thirdSpace.map(id => model.get(id)).filter(Boolean);
    const files = staged.length ? staged : model.downloads.filter(item => item.type !== 'FOLDER');
    if (files.length) beginOrganize('A', files);
    else demo.openDownloads();
    return;
   }
   if (kind === 3) {
    openDesktopFolder();
    return;
   }

   const point = (x, y) => ({x: x * (512 / 240), y: y * (512 / 240)});
   const from = point(x0, y0);
   const to = point(x1, y1);
   const distance = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
   const exit = distance < 24 && to.x > 385 && to.y < 112;
   if (functionOne.id) {
    if (distance >= 35) {
     if (functionOne.start(from)) {
      functionOne.move(to);
      functionOne.end(to);
     }
    } else if (duration >= 550 && functionOne.canAct()) {
     functionOne.physical();
    } else if (!(await functionOne.tap(to.x, to.y)) && exit) {
     leaveFunctionOne();
    }
   } else if (organizer.key) {
    if (exit) organizer.close();
    else if (organizer.start(from) && !organizer.end(to, false, duration) && distance < 24) {
     organizer.tap(to);
    }
   }
  },
 };
