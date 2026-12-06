(() => {
  'use strict';

  const statusText = {
    waiting: '等待 Stack-chan · 检查 USB',
    connected: 'Stack-chan 已连接',
    busy: '设备正在另一个工作台中使用',
    incompatible: '请启动 LEEF 联动固件',
  };
  const organizeRules = ['按文件格式', '按项目任务', '保留原文件名'];
  const keys = {4: [83, 0], 5: [65, 0], 6: [65, 550], 7: [83, 550]};
  const idle = [0, 0, 0];

  function mount(status, onKey) {
    if (location.hostname !== '127.0.0.1' || !document.documentElement.hasAttribute('data-aipc-desktop')) return;
    const fileFrames = Object.keys(window.LeefFunctionOneFlow);
    const token = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    let view = idle, stats = idle, ack = 0, gestureAck = 0, timer, connected = false, running = false;
    status.hidden = false;
    const screen = document.createElement('a');
    screen.href = '/assistant';
    screen.target = '_blank';
    screen.rel = 'noopener';
    screen.className = 'leef-linked-screen';
    screen.textContent = '打开 LEEF 触屏';
    screen.hidden = true;
    status.after(screen);

    function setStatus(state) {
      const next = statusText[state] ? state : 'waiting';
      if (status.dataset.state !== next) {
        status.dataset.state = next;
        status.textContent = statusText[next];
      }
      connected = next === 'connected';
      if (!connected) screen.hidden = true;
    }

    function schedule(ms) {
      clearTimeout(timer);
      timer = setTimeout(poll, ms);
    }

    async function handleEvents(sequence, acknowledged, queue, action) {
      if (sequence < acknowledged) acknowledged = 0;
      const first = sequence - queue.length + 1;
      for (const [offset, event] of queue.entries()) {
        if (first + offset > acknowledged) await action(event);
      }
      return sequence;
    }

    async function poll() {
      if (running) return;
      running = true;
      const requested = view;
      try {
        const response = await fetch('/__leef_hardware', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({client: token, view, stats, ack, gestureAck, portrait: 255, focused: document.hasFocus()}),
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error('Hardware link unavailable');
        const state = await response.json();
        setStatus(state.status);
        if (connected) {
          ack = await handleEvents(state.sequence, ack, state.keys, (event) => {
            if (keys[event]) onKey(...keys[event]);
          });
          screen.hidden = !Number.isInteger(state.portrait);
          if (!screen.hidden) {
            window.LeefStackChanWorkflows?.form(state.portrait);
            gestureAck = await handleEvents(state.gestureSequence, gestureAck, state.gestures,
              (event) => window.LeefStackChanWorkflows?.gesture(event));
          }
        }
      } catch {
        setStatus('waiting');
      } finally {
        running = false;
        schedule(view !== requested ? 0 : connected ? (view === idle ? 220 : 110) : 1000);
      }
    }

    function show(next, result = idle) {
      if (next.every((value, index) => value === view[index]) &&
          result.every((value, index) => value === stats[index])) return;
      view = next;
      stats = result;
      if (!running) schedule(0);
    }

    setStatus('waiting');
    schedule(0);
    window.addEventListener('focus', () => { if (!running) schedule(0); });
    return {
      organize(snapshot) {
        if (!snapshot) { show(idle); return; }
        const {key, ruleOptions, completion} = snapshot;
        const mask = organizeRules.reduce((mask, rule, index) =>
          mask | (ruleOptions.includes(rule) ? 1 << index : 0), 0);
        const result = completion ? [completion.count, completion.groups, completion.renamed] : idle;
        show([key[0] === 'A' ? 1 : 2, Number(key.slice(1)), mask], result);
      },
      file(id) {
        const index = fileFrames.indexOf(id);
        if (index >= 0) show([3, index, 0]);
        else if (!id && view[0] === 3) show(idle);
      },
    };
  }

  window.LeefPhysicalLink = {mount};
})();
