(() => {
  'use strict';

  const assets = new URL('.', document.currentScript.src);
  const speech = window.LeefScreenSpeech;
  const frameSize = 512;
  const idleDelay = 3000;
  const duration = 7800;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const yOffsets = [[0, -312], [.09231, 13], [.13718, 0], [.24103, -10], [.35128, 4], [.46154, -9], [.57179, 4], [.68205, -10], [.79231, 4], [.90256, -9], [1, 0]];
  const scaleX = [[0, .97], [.09231, 1.055], [.13718, 1], [1, 1]];
  const scaleY = [[0, 1.035], [.09231, .95], [.13718, 1], [1, 1]];
  const easeOut = [0, 0, .58, 1];
  const easeInOut = [.42, 0, .58, 1];
  const easeIn = [.42, 0, 1, 1];

  function loadImage(name) {
    const image = new Image();
    image.src = new URL(name, assets);
    return image;
  }
  const agent = loadImage('agent.png');
  const talk = loadImage('talk.svg');
  const voicePrompt = '按文件格式整理桌面的文件……';
  const voiceReply = ['我帮你整理好桌面的文件了。', '短按右键就能查看。'];
  const voicePanelY = [[0,295],[360,0],[1950,0],[2320,295]];
  const voicePanelScale = [[0,.72],[360,1],[1950,1],[2320,.72]];
  const voiceAgentY = [[0,0],[420,-8],[1100,3],[1950,-5],[2320,0],[2780,-7],[3450,0],[5650,0]];

  function curve(t, a, b) {
    return 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  }

  function keyframe(tracks, time, easing) {
    const index = tracks.findIndex(([at]) => time < at);
    if (index < 1) return tracks.at(-1)[1];
    const [start, from] = tracks[index - 1];
    const [end, to] = tracks[index];
    if (from === to) return from;
    const progress = (time - start) / (end - start);
    const [x1, y1, x2, y2] = easing(index);
    let min = 0;
    let max = 1;
    for (let step = 0; step < 12; step++) {
      const midpoint = (min + max) / 2;
      if (curve(midpoint, x1, x2) < progress) min = midpoint;
      else max = midpoint;
    }
    return from + (to - from) * curve((min + max) / 2, y1, y2);
  }

  function gradient(ctx, x, y, width, height, degrees, start = '#4036ff', end = '#be62ff') {
    const theta = degrees * Math.PI / 180;
    const dx = Math.sin(theta);
    const dy = -Math.cos(theta);
    const length = Math.abs(dx) * width + Math.abs(dy) * height;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const fill = ctx.createLinearGradient(cx - dx * length / 2, cy - dy * length / 2, cx + dx * length / 2, cy + dy * length / 2);
    fill.addColorStop(.14286, start);
    fill.addColorStop(.85714, end);
    return fill;
  }

  function roundRect(ctx, x, y, width, height, radius, fill) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function paintVoice(ctx, elapsed, transcript) {
    const still = motion.matches;
    const easing = index => index === 1 ? easeOut : easeIn;
    ctx.clearRect(0, 0, frameSize, frameSize);
    roundRect(ctx, 0, 0, frameSize, frameSize, 44, '#000');
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, frameSize, frameSize, 44);
    ctx.clip();
    if (elapsed < 2320) {
      ctx.save();
      ctx.translate(256, 364.5 + (still ? 0 : keyframe(voicePanelY, elapsed, easing)));
      ctx.scale(1, still ? 1 : keyframe(voicePanelScale, elapsed, easing));
      ctx.translate(-256, -147.5);
      roundRect(ctx, 0, 0, 512, 295, 44, '#9290ff');
      roundRect(ctx, 28, 34, 456, 142, 21, '#202032');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#9ba0ff';
      ctx.font = '12px "Noto Sans SC", "PingFang SC", sans-serif';
      ctx.fillText('语音转写', 44, 53);
      ctx.fillStyle = '#faf8ff';
      ctx.font = '700 26px "Noto Sans SC", "PingFang SC", sans-serif';
      ctx.fillText(transcript, 44, 80, 424);
      ctx.restore();
    }
    const agentY = still ? 0 : keyframe(voiceAgentY, elapsed, index => index === 4 || index === 5 ? easeOut : easeInOut);
    if (agent.naturalWidth) ctx.drawImage(agent, 144, 68+agentY, 224, 224);
    const speaking = elapsed >= 2480 && elapsed < 5650;
    if (speaking) {
      speech.paint(ctx, { lines: voiceReply, top: 284, tailX: 256,
        ...speech.pose(elapsed - 2480, 3170) });
    }
    const colors = speaking ? ['#4f4f4f', '#ffffff'] : ['#4036ff', '#be62ff'];
    roundRect(ctx, 21, 411, 79, 79, 40, gradient(ctx, 21, 411, 79, 79, 126.8699, ...colors));
    if (talk.naturalWidth) ctx.drawImage(talk, 40, 428, 43, 43);
    ctx.restore();
  }

  function createVoice({ canvas, onPaint = () => {}, onPhase = () => {} }) {
    const ctx = canvas.getContext('2d');
    let current, frame;
    function stop() {
      if (!current) return;
      cancelAnimationFrame(frame);
      current = undefined;
      onPhase('idle');
    }
    function start(transcript = voicePrompt) {
      if (current) return false;
      const run = { start: performance.now(), phase: 'transcript' };
      current = run;
      onPhase(run.phase, transcript);
      function draw(now) {
        if (current !== run) return;
        const elapsed = now - run.start;
        if (elapsed >= 5750) {
          stop();
          return;
        }
        if (elapsed >= 2480 && run.phase === 'transcript') {
          run.phase = 'complete';
          onPhase(run.phase, voiceReply.join(' '));
        }
        paintVoice(ctx, elapsed, transcript);
        onPaint(run.phase);
        frame = requestAnimationFrame(draw);
      }
      draw(run.start);
      return true;
    }
    return { start, stop, get phase() { return current?.phase || 'idle'; } };
  }

  function mountVoice(screen, onPhase) {
    const canvas = document.createElement('canvas');
    canvas.className = 'leef-voice-screen';
    canvas.width = canvas.height = frameSize;
    canvas.hidden = true;
    canvas.setAttribute('role','img');
    screen.append(canvas);
    return createVoice({ canvas, onPhase(phase, message) {
      canvas.hidden = phase === 'idle';
      if (message) canvas.setAttribute('aria-label',message);
      onPhase(phase, message);
    } });
  }

  function paint(ctx, elapsed, count) {
    const still = motion.matches;
    const cycle = Math.floor(elapsed / duration);
    const phase = still ? .13718 : (elapsed % duration) / duration;
    const scene = still ? 0 : cycle === 0 ? 0 : (cycle - 1) % (count ? 3 : 2) + 1;
    const easeAgent = index => index === 1 ? easeOut : easeInOut;

    ctx.clearRect(0, 0, frameSize, frameSize);
    roundRect(ctx, 0, 0, frameSize, frameSize, 44, '#000');
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, frameSize, frameSize, 44);
    ctx.clip();
    const cueElapsed = (phase - .15128) * duration;
    if (scene && cueElapsed >= 0 && cueElapsed < 2940) {
      const messages = [
        [],
        ['按一下，我帮你找回文件的情境'],
        ['长按右键，我先替你把文件收好。'],
        ['我帮你存好 ' + count + ' 份文件了，', '短按右键就能查看。']
      ];
      speech.paint(ctx, { lines: messages[scene], top: 286, tailX: 256,
        ...speech.pose(cueElapsed, 2940) });
    }
    if (agent.naturalWidth) {
      ctx.save();
      ctx.translate(256, 180 + keyframe(yOffsets, phase, easeAgent));
      ctx.scale(keyframe(scaleX, phase, easeAgent), keyframe(scaleY, phase, easeAgent));
      ctx.drawImage(agent, -112, -112, 224, 224);
      ctx.restore();
    }
    const speaking = scene && phase >= .15128 && phase < .52821;
    const colors = speaking ? ['#4f4f4f', '#ffffff'] : ['#4036ff', '#be62ff'];
    roundRect(ctx, 21, 411, 79, 79, 40, gradient(ctx, 21, 411, 79, 79, 126.8699, ...colors));
    if (talk.naturalWidth) ctx.drawImage(talk, 40, 428, 43, 43);
    ctx.restore();
  }

  function create({ element, onState, onFrame }) {
    let isIdle = true;
    let visible = false;
    let timer;
    let frame;
    let start = performance.now();
    let previous = -Infinity;
    const holds = new Set();

    function draw(now) {
      frame = undefined;
      if (!isIdle || !visible) return;
      if (now - previous >= 30 || motion.matches) {
        onFrame(now - start);
        previous = now;
      }
      if (!motion.matches) frame = requestAnimationFrame(draw);
    }

    function restartFrame() {
      cancelAnimationFrame(frame);
      frame = undefined;
      previous = -Infinity;
      draw(performance.now());
    }

    function sleep() {
      clearTimeout(timer);
      if (isIdle || holds.size) return;
      isIdle = true;
      start = performance.now();
      onState(true);
      restartFrame();
    }

    function wake() {
      clearTimeout(timer);
      if (isIdle) {
        isIdle = false;
        cancelAnimationFrame(frame);
        frame = undefined;
        onState(false);
      }
      if (!holds.size) timer = setTimeout(sleep, idleDelay);
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !visible && isIdle) start = performance.now();
      visible = entry.isIntersecting;
      restartFrame();
    });
    observer.observe(element);
    motion.addEventListener('change', restartFrame);
    agent.addEventListener('load', restartFrame);
    talk.addEventListener('load', restartFrame);
    onState(true);

    return {
      wake, sleep,
      afterIntro() {
        const remaining = isIdle && !motion.matches ? Math.max(0, duration - (performance.now() - start)) : 0;
        return remaining ? new Promise(resolve => setTimeout(resolve, remaining)) : Promise.resolve();
      },
      hold(key) { holds.add(key); wake(); },
      release(key) { holds.delete(key); if (!isIdle) wake(); },
    };
  }

  function mount({ screen, getCount, openAssistant }) {
    const layer = document.createElement('div');
    layer.className = 'leef-idle-screen';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = frameSize;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'LEEF 开屏待机画面');
    const button = document.createElement('button');
    button.className = 'leef-idle-talk';
    button.type = 'button';
    button.setAttribute('aria-label', '与 LEEF 语音对话');
    button.setAttribute('aria-haspopup', 'dialog');
    const context = canvas.getContext('2d');
    layer.append(canvas, button);
    screen.append(layer);
    paint(context, duration * .13718, getCount());

    const standby = create({
      element: screen,
      onState(idle) {
        screen.toggleAttribute('data-leef-idle', idle);
        layer.hidden = !idle;
        for (const child of screen.children) {
          if (child !== layer) child.inert = idle;
        }
      },
      onFrame: elapsed => paint(context, elapsed, getCount())
    });
    layer.addEventListener('click', event => {
      if (button.contains(event.target)) {
        if (event.isTrusted) openAssistant(button);
        return;
      }
      standby.wake();
    });
    return standby;
  }

  window.LeefIdle = { create, mount, paint, createVoice, mountVoice };
})();
