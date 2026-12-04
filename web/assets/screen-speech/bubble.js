(() => {
  'use strict';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const font = '"Noto Sans SC","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
  const clamp = n => Math.max(0, Math.min(1, n));
  const drift = elapsed => reduced.matches ? 0 : -.9 * (1 - Math.cos(elapsed * Math.PI * 2 / 2100));

  function pose(elapsed, duration, fadeIn = 260, fadeOut = 310) {
    if (elapsed < 0 || elapsed >= duration) return { alpha: 0, dy: 0 };
    if (reduced.matches) return { alpha: 1, dy: 0 };
    const enter = clamp(elapsed / fadeIn);
    const leave = clamp((elapsed - duration + fadeOut) / fadeOut);
    return {
      alpha: (1 - (1 - enter) ** 2) * (1 - leave ** 2),
      dy: 8 * (1 - enter) ** 2 + drift(elapsed) - leave * 4
    };
  }

  function wrap(ctx, lines, width) {
    return lines.flatMap(message => {
      const result = [];
      let line = '';
      for (const part of String(message).match(/[^\s\u3000-\u9fff]+\s*|./gu) ?? []) {
        if (line && ctx.measureText(line + part).width > width) {
          result.push(line.trimEnd());
          line = '';
        }
        if (ctx.measureText(part).width <= width) { line += part; continue; }
        for (const char of part) {
          if (line && ctx.measureText(line + char).width > width) { result.push(line); line = ''; }
          line += char;
        }
      }
      if (line) result.push(line.trimEnd());
      return result;
    });
  }

  // 512px screen artwork uses the same material as the Figma desktop bubble.
  // The tip points to the existing on-screen LEEF rather than repeating its image.
  function paint(ctx, { lines, top, center = 256, tailX = center, maxWidth = 420, fontSize = 22, alpha = 1, dy = 0 }) {
    if (alpha <= 0 || !lines.length) return;
    ctx.save();
    ctx.translate(0, dy);
    ctx.globalAlpha *= alpha;
    ctx.font = '400 ' + fontSize + 'px ' + font;
    const padX = 19;
    const padY = 11;
    const lineHeight = fontSize * 1.36;
    const rows = wrap(ctx, lines, maxWidth - 2 * padX);
    if (!rows.length) { ctx.restore(); return; }
    const w = Math.min(maxWidth, Math.max(118, Math.ceil(Math.max(...rows.map(line => ctx.measureText(line).width))) + 2 * padX));
    const h = Math.ceil(lineHeight * rows.length + 2 * padY);
    const x = Math.max(19, Math.min(493 - w, center - w / 2));
    const r = Math.min(23, h / 2);
    const tip = Math.max(x + r + 7, Math.min(x + w - r - 7, tailX));

    const fill = ctx.createLinearGradient(x, top, x + w, top + h * .86);
    fill.addColorStop(0, '#4036ff');
    fill.addColorStop(.48, '#6040e1');
    fill.addColorStop(1, '#8145d4');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, top, w, h, r);
    ctx.shadowColor = '#4222b780';
    ctx.shadowBlur = 17;
    ctx.shadowOffsetY = 5;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#dec8ff60';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tip - 9, top + 1);
    ctx.lineTo(tip - 2.1, top - 8);
    ctx.quadraticCurveTo(tip, top - 10.7, tip + 2.2, top - 8);
    ctx.lineTo(tip + 9, top + 1);
    ctx.fill();

    ctx.fillStyle = '#f7ebff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    rows.forEach((line, i) => ctx.fillText(line, x + padX, top + padY + (i + .5) * lineHeight, w - 2 * padX));
    ctx.restore();
    return { x, y: top + dy, width: w, height: h };
  }

  window.LeefScreenSpeech = { paint, pose, drift };
})();
