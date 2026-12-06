(() => {
  'use strict';

  // Both same-origin models use the page's dialog and conversation history.
  const parentWindow = window.parent;
  if (parentWindow !== window && location.origin !== 'null' && document.referrer) {
    const parentOrigin = new URL(document.referrer).origin;
    if (parentOrigin === location.origin) {
      window.LeefVoice = { open: (trigger, sample) => {
        if (parentWindow.LeefVoice) parentWindow.LeefVoice.open(trigger, sample);
        else open(trigger, sample);
      } };
    }
  }
  window.LeefVoice ??= { open };

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const history = [];
  const greeting = '我是 LEEF。想整理哪些文件，或找回哪段工作？';
  let dialog, input, log, status, mic, send, replay, example;
  let opener, scene, sampleFile, recognition, utterance, request, speechTimer, listenTimer;
  let phase = 'ready';
  let handsFree = false;

  function mount() {
    dialog = document.createElement('dialog');
    dialog.className = 'leef-conversation';
    dialog.setAttribute('aria-labelledby', 'leef-conversation-title');
    dialog.innerHTML = `
      <div class="voice-head"><h2 id="leef-conversation-title">LEEF 语音对话</h2><button class="voice-close" type="button" aria-label="结束并关闭对话" autofocus>×</button></div>
      <p class="voice-notice">系统听写可能使用设备厂商的语音服务。ABC AI 根据文字回答，回复可由设备朗读。</p>
      <div class="voice-log" role="log" aria-label="本次对话" aria-live="polite"></div>
      <p class="voice-state" role="status"></p>
      <div class="voice-actions"><button class="voice-mic" type="button"></button><button class="voice-replay" type="button">朗读回复</button><button class="voice-example" type="button" hidden></button></div>
      <form><input class="voice-input" type="text" maxlength="500" aria-label="发给 LEEF 的消息" placeholder="输入想问的事" autocomplete="off" enterkeyhint="send"><button class="voice-send" type="submit">发送</button></form>`;
    document.body.append(dialog);
    input = dialog.querySelector('.voice-input');
    log = dialog.querySelector('.voice-log');
    status = dialog.querySelector('.voice-state');
    mic = dialog.querySelector('.voice-mic');
    send = dialog.querySelector('.voice-send');
    replay = dialog.querySelector('.voice-replay');
    example = dialog.querySelector('.voice-example');
    example.addEventListener('click', runExample);
    new ResizeObserver(position).observe(dialog);
    line('assistant', greeting);
    dialog.querySelector('.voice-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', finish);
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      if (input.value.trim()) ask(input.value, false);
    });
    input.addEventListener('input', () => {
      if (input.value && handsFree) {
        handsFree = false;
        stopRecognition();
        stopSpeech();
        if (!request) state('ready', '可以输入后发送。');
      }
      send.disabled = Boolean(request) || !input.value.trim();
    });
    mic.addEventListener('click', () => {
      if (recognition) {
        if (phase === 'starting') {
          handsFree = false;
          stopRecognition();
          state('ready', '已取消听写。');
        } else {
          try { recognition.stop(); } catch { stopRecognition(); state('ready', '请再按一次开始听写。'); }
        }
      } else {
        handsFree = true;
        listen();
      }
    });
    replay.addEventListener('click', () => {
      handsFree = false;
      if (phase === 'speaking') {
        stopSpeech();
        state('ready', '已停止朗读。');
      } else {
        speak(history.at(-1)?.content || greeting);
      }
    });
    window.addEventListener('resize', position, { passive: true });
    window.visualViewport?.addEventListener('resize', position, { passive: true });
    window.visualViewport?.addEventListener('scroll', position, { passive: true });
    window.addEventListener('scroll', position, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && dialog.open) dialog.close();
    });
    window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); });
  }

  function state(next, message) {
    phase = next;
    const waiting = next === 'waiting';
    mic.textContent = { starting: '取消听写', listening: '说完发送', speaking: '打断并说话' }[next] || '开始系统听写';
    mic.hidden = !Recognition || !window.isSecureContext;
    mic.disabled = waiting;
    replay.hidden = !synth || Boolean(recognition) || waiting || (!history.length && next !== 'speaking');
    replay.textContent = next === 'speaking' ? '停止朗读' : '朗读回复';
    send.disabled = waiting || !input.value.trim();
    status.textContent = message;
  }

  function line(role, text, source) {
    const row = document.createElement('p');
    row.dataset.role = role;
    const speaker = document.createElement('strong');
    speaker.textContent = source || (role === 'user' ? '你　' : 'LEEF　');
    row.append(speaker, document.createTextNode(text));
    log.append(row);
    while (log.children.length > 13) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    return row;
  }

  function offerExample(text, selected) {
    // Offer an existing, reversible sample. A suggestion alone never runs it.
    let action, label;
    if (selected === 'organize' || (!selected && /整理|归类|分类/.test(text))) {
      action = 'organize';
      label = scene === 'workbench' ? '按格式整理样例' : '演示整理样例';
    } else if (scene === 'workbench' && (selected === 'recover' || (!selected && /恢复|找回.*工作/.test(text)))) {
      action = 'recover';
      label = '演示恢复工作情境';
    } else if (selected === 'file' || (!selected && /提纲|摘要|文件内容/.test(text))) {
      action = 'file';
      label = scene === 'hardware' ? '打开路演提纲' : '查看样例文件';
    }
    example.hidden = !action;
    example.dataset.action = action || '';
    example.textContent = label || '';
  }

  function runExample() {
    if (example.hidden || !opener || !dialog.open) return;
    const source = opener.ownerDocument.defaultView;
    const action = example.dataset.action;
    dialog.close();
    source.dispatchEvent(new source.CustomEvent('leef:voice-example', { detail: action }));
  }

  // Reserve the laptop column. On stacked layouts the sheet fits below or above it.
  function position() {
    if (!dialog?.open) return;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0;
    const top = viewport?.offsetTop || 0;
    const right = left + (viewport?.width || document.documentElement.clientWidth);
    const bottom = top + (viewport?.height || innerHeight);
    const inset = 10;
    let x = left + inset, y = top + inset, endX = right - inset, endY = bottom - inset;
    const computer = opener?.closest('.v4-workbench')?.querySelector('.v4-computer');
    if (computer) {
      const child = computer.ownerDocument.defaultView;
      const frame = child !== window ? child.frameElement : null;
      const frameBox = frame?.getBoundingClientRect();
      const scale = frameBox ? frameBox.width / child.innerWidth : 1;
      const r = computer.getBoundingClientRect();
      const laptopRight = (frameBox?.left || 0) + r.right * scale;
      const laptopTop = (frameBox?.top || 0) + r.top * scale;
      const laptopBottom = (frameBox?.top || 0) + r.bottom * scale;
      if (laptopTop < endY && laptopBottom > y) {
        if (endX - laptopRight - inset >= 205) x = Math.max(x, laptopRight + inset);
        else if (endY - laptopBottom >= 160 && endY - laptopBottom >= laptopTop - y) y = laptopBottom + inset;
        else if (laptopTop - y >= 160) endY = laptopTop - inset;
      }
    }
    const width = Math.min(358, endX - x);
    dialog.style.width = width + 'px';
    dialog.style.left = endX - width + 'px';
    dialog.style.maxHeight = endY - y + 'px';
    dialog.style.top = Math.max(y, endY - dialog.offsetHeight) + 'px';
  }

  function open(trigger, sample) {
    if (!dialog) mount();
    if (dialog.open) return;
    opener = trigger;
    sampleFile = sample;
    scene = trigger?.ownerDocument.querySelector('.v4-workbench') ? 'workbench' : 'hardware';
    offerExample('');
    handsFree = false;
    dialog.showModal();
    state('ready', Recognition && window.isSecureContext ? '点按开始听写，或直接打字。' : '此浏览器可打字，也可用输入法的听写键。');
    position();
  }

  function stopRecognition() {
    clearTimeout(listenTimer);
    const active = recognition;
    recognition = null;
    if (active) {
      try { active.abort(); } catch { /* The device may already have stopped. */ }
    }
  }

  function stopSpeech() {
    clearTimeout(speechTimer);
    if (!utterance) return;
    utterance = null;
    synth.cancel();
  }

  function finish() {
    if (dialog.open) return;
    handsFree = false;
    stopRecognition();
    stopSpeech();
    if (request) {
      request.controller.abort();
      restoreDraft(request);
      request = null;
    }
    opener?.focus?.({ preventScroll: true });
    opener = null;
    sampleFile = null;
  }

  function listen() {
    if (!Recognition || !dialog.open || request) return;
    stopSpeech();
    stopRecognition();
    let session;
    try { session = new Recognition(); } catch {
      handsFree = false;
      state('ready', '设备听写无法启动，可以打字发送。');
      return;
    }
    recognition = session;
    session.lang = 'zh-CN';
    session.interimResults = true;
    session.continuous = false;
    let finalText = '';
    state('starting', '正在请求设备听写…');
    function stopWith(message) {
      handsFree = false;
      stopRecognition();
      state('ready', message);
    }
    session.onstart = () => {
      if (recognition !== session) return;
      state('listening', '请说话，停顿后会自动发送。');
      clearTimeout(listenTimer);
      listenTimer = setTimeout(() => {
        if (!finalText) stopWith('暂未听清，可以再试或打字发送。');
        else session.stop();
      }, 25000);
    };
    session.onresult = event => {
      if (recognition !== session) return;
      const results = Array.from(event.results);
      finalText = results.filter(result => result.isFinal).map(result => result[0].transcript).join('').trim();
      const heard = results.map(result => result[0].transcript).join('').trim();
      if (heard) status.textContent = '听到「' + heard.slice(0, 100) + '」';
    };
    session.onerror = event => {
      if (recognition !== session) return;
      const message = {
        'not-allowed': '麦克风权限未开启。可以在浏览器设置中允许，或直接打字。',
        'service-not-allowed': '设备的听写服务未开启，可以打字发送。',
        'audio-capture': '找不到可用麦克风，可以打字发送。',
        'network': '设备听写服务连接失败，可以用输入法听写或打字发送。',
        'no-speech': '暂未听到语音，可以再试或打字发送。'
      }[event.error] || '听写已中断，可以重试或打字发送。';
      stopWith(message);
    };
    session.onend = () => {
      if (recognition !== session) return;
      recognition = null;
      clearTimeout(listenTimer);
      if (finalText) {
        if (finalText.length > 500) {
          handsFree = false;
          input.value = finalText.slice(0, 500);
          state('ready', '语音超过 500 字，请核对输入框后发送。');
        } else ask(finalText, true);
      } else {
        handsFree = false;
        state('ready', '暂未听清，可以再试或打字发送。');
      }
    };
    listenTimer = setTimeout(() => stopWith('设备听写没有启动，请检查麦克风权限或打字发送。'), 15000);
    try { session.start(); } catch { stopWith('设备听写无法启动，可以打字发送。'); }
  }

  function speak(text) {
    stopSpeech();
    if (!synth || !window.SpeechSynthesisUtterance) {
      handsFree = false;
      state('ready', '回复已显示。此设备暂不能朗读。');
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    speech.voice = voices.find(v => v.localService && /^zh/i.test(v.lang)) || voices.find(v => /^zh/i.test(v.lang)) || null;
    speech.lang = speech.voice?.lang || 'zh-CN';
    utterance = speech;
    state('speaking', '正在朗读回复。');
    function complete(ok) {
      if (utterance !== speech) return;
      clearTimeout(speechTimer);
      utterance = null;
      if (ok && handsFree && dialog.open) listen();
      else {
        handsFree = false;
        state('ready', ok ? '朗读结束。' : '设备未能朗读，回复已显示。');
      }
    }
    speech.onend = () => complete(true);
    speech.onerror = () => complete(false);
    speechTimer = setTimeout(() => { complete(false); synth.cancel(); }, Math.max(12000, text.length * 450));
    try { synth.speak(speech); } catch { complete(false); }
  }

  function restoreDraft(turn) {
    turn.row.remove();
    if (!input.value) input.value = turn.text;
  }

  function answer(text, reply, spoken, source, action) {
    line('assistant', reply, source);
    history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
    history.splice(0, Math.max(0, history.length - 6));
    offerExample(text, action);
    if (spoken) speak(reply + (example.hidden || reply.includes('确认演示') ? '' : '如需打开样例，请说确认演示。'));
    else state('ready', '已收到回复，可以继续追问。');
  }

  async function ask(value, spoken) {
    const text = value.trim();
    if (!text || request || !dialog.open) return;
    if (!example.hidden && /^确认演示[。！!.]?$/.test(text)) {
      input.value = '';
      runExample();
      return;
    }
    offerExample('');
    handsFree = spoken;
    stopRecognition();
    stopSpeech();
    input.value = '';
    const row = line('user', text);
    if (sampleFile && text.includes('路演提纲') &&
        /摘要|主要(展示|内容|讲|写)|讲了什么|写了什么|包含什么/.test(text) &&
        !/建议|优化|重写|改写|比较|对比/.test(text)) {
      answer(text, sampleFile.summary, spoken, '样例文件卡片　');
      return;
    }
    const active = {controller: new AbortController(), text, row};
    request = active;
    state('waiting', 'LEEF 正在回答…');
    const fields = new FormData();
    fields.set('text', text);
    fields.set('scene', scene);
    fields.set('history', JSON.stringify(history));
    const timer = setTimeout(() => active.controller.abort(), 26000);
    try {
      const response = await fetch('/api/voice/turn', { method: 'POST', body: fields, signal: active.controller.signal, cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (request !== active || !dialog.open) return;
      if (!response.ok || !data?.reply) throw new Error(data?.error || '暂时连不上 LEEF，请稍后重试。');
      request = null;
      answer(text, data.reply, spoken, undefined, data.action);
    } catch (error) {
      if (request !== active || !dialog.open) return;
      request = null;
      handsFree = false;
      restoreDraft(active);
      const message = error.name === 'AbortError' ? '这次等待超时，请重试。' : error.name === 'TypeError' ? '网络连接中断，可以重试。' : error.message;
      state('ready', message);
    } finally {
      clearTimeout(timer);
      position();
    }
  }
})();
