// Клиент чата для телефона. Один файл, без сборки.
// Работает с тем же протоколом, что и Android TV-клиент (см. server/src/shared.mjs).

(() => {
  'use strict';

  // ---------- состояние ----------

  const state = {
    code: '',
    name: '',
    uid: sessionStorage.getItem('tvchat.uid') || crypto.randomUUID(),
    ws: null,
    history: [],
    participants: [],
    reactions: {},
    reactionIds: [],
    pickerFor: null,
    typingTimer: null,
    typingPeerTimer: null,
    reconnectDelay: 1000,
    reconnectTimer: null,
    alive: true,
  };
  sessionStorage.setItem('tvchat.uid', state.uid);

  const $ = (sel) => document.querySelector(sel);
  const el = {
    joinScreen: $('#screen-join'),
    chatScreen: $('#screen-chat'),
    joinForm: $('#join-form'),
    code: $('#code'),
    name: $('#name'),
    joinStatus: $('#join-status'),
    exampleLink: $('#example-link'),
    roomCode: $('#room-code'),
    presence: $('#presence'),
    connDot: $('#conn-dot'),
    messages: $('#messages'),
    typing: $('#typing'),
    composer: $('#composer'),
    text: $('#text'),
    back: $('#btn-back'),
    toast: $('#toast'),
  };

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- вход ----------

  const params = new URLSearchParams(location.search);
  const presetRoom = (params.get('room') || '').toUpperCase();
  const presetName = params.get('name') || localStorage.getItem('tvchat.name') || '';
  if (presetRoom) el.code.value = presetRoom;
  if (presetName) el.name.value = presetName;
  el.exampleLink.textContent = `${location.origin}/?room=ABC123`;

  el.joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = el.code.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const name = el.name.value.trim();
    if (code.length < 4) return setJoinStatus('Неверный код комнаты');
    if (!name) return setJoinStatus('Введи имя');
    localStorage.setItem('tvchat.name', name);
    startChat(code, name);
  });

  function setJoinStatus(text, ok = false) {
    el.joinStatus.textContent = text;
    el.joinStatus.classList.toggle('ok', ok);
  }

  // ---------- чат ----------

  function startChat(code, name) {
    state.code = code;
    state.name = name;
    el.joinScreen.classList.add('hidden');
    el.chatScreen.classList.remove('hidden');
    el.roomCode.textContent = code;
    history.replaceState(null, '', `?room=${code}`);
    connect();
  }

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const q = new URLSearchParams({ code: state.code, name: state.name, role: 'phone', uid: state.uid });
    return `${proto}//${location.host}/ws?${q}`;
  }

  function connect() {
    clearTimeout(state.reconnectTimer);
    setConnected(false);

    let ws;
    try {
      ws = new WebSocket(wsUrl());
    } catch {
      scheduleReconnect();
      return;
    }
    state.ws = ws;

    ws.addEventListener('open', () => {
      state.reconnectDelay = 1000;
      setConnected(true);
    });

    ws.addEventListener('message', (ev) => {
      let data;
      try {
        data = JSON.parse(ev.data);
      } catch {
        return;
      }
      handle(data);
    });

    ws.addEventListener('close', () => {
      setConnected(false);
      renderPresence();
      if (state.alive) scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      // close придёт следом.
    });
  }

  function scheduleReconnect() {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = setTimeout(() => {
      state.reconnectDelay = Math.min(state.reconnectDelay * 1.8, 15000);
      connect();
    }, state.reconnectDelay);
  }

  function setConnected(on) {
    el.connDot.classList.toggle('on', on);
    el.connDot.classList.toggle('off', !on);
    if (!on) el.presence.textContent = 'нет связи…';
  }

  function send(payload) {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      toast('Нет связи с сервером');
      return false;
    }
    state.ws.send(JSON.stringify(payload));
    return true;
  }

  // ---------- обработка протокола ----------

  function handle(msg) {
    switch (msg.type) {
      case 'welcome':
        state.history = msg.history || [];
        state.participants = msg.participants || [];
        state.reactions = msg.reactions || {};
        state.reactionIds = msg.reactionIds || [];
        renderMessages();
        renderPresence();
        break;

      case 'presence':
        state.participants = msg.participants || [];
        renderPresence();
        break;

      case 'message':
        state.history.push(msg.message);
        if (state.history.length > 300) state.history.shift();
        appendMessage(msg.message);
        if (msg.message.senderId === state.uid) {
          el.text.value = '';
          autoGrow();
        }
        break;

      case 'reaction':
        applyReaction(msg);
        break;

      case 'typing':
        if (msg.userId === state.uid) break;
        clearTimeout(state.typingPeerTimer);
        if (msg.active) {
          el.typing.textContent = `${msg.name} печатает…`;
          state.typingPeerTimer = setTimeout(() => (el.typing.textContent = ''), 3500);
        } else {
          el.typing.textContent = '';
        }
        break;

      case 'error':
        toast(errorText(msg.error));
        break;

      case 'pong':
        break;

      default:
        break;
    }
  }

  function errorText(code) {
    return {
      'text-too-long': 'Слишком длинное сообщение',
      'text-empty': 'Пустое сообщение',
      'bad-json': 'Ошибка протокола',
      'message-not-found': 'Сообщение уже удалено',
    }[code] || `Ошибка: ${code}`;
  }

  // ---------- отрисовка ----------

  function renderPresence() {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      el.presence.textContent = 'нет связи…';
      return;
    }
    const peers = state.participants.filter((p) => p.id !== state.uid);
    if (peers.length === 0) {
      el.presence.textContent = 'телевизор не онлайн';
    } else {
      el.presence.innerHTML = peers
        .map((p) => `<span class="online">●</span> ${esc(p.name)}`)
        .join(' &nbsp; ');
    }
  }

  function renderMessages() {
    el.messages.innerHTML = '';
    if (state.history.length === 0) {
      appendSystem('Комната пуста. Напиши первым!');
    } else {
      for (const m of state.history) appendMessage(m);
    }
    scrollToBottom(true);
  }

  function appendSystem(text) {
    const div = document.createElement('div');
    div.className = 'system-line';
    div.textContent = text;
    el.messages.appendChild(div);
  }

  function appendMessage(m) {
    // Защита от дублей после переподключения.
    if (document.querySelector(`[data-id="${CSS.escape(m.id)}"]`)) return;

    const mine = m.senderId === state.uid;
    const wrap = document.createElement('div');
    wrap.className = `msg ${mine ? 'mine' : 'peer'}`;
    wrap.dataset.id = m.id;

    wrap.innerHTML = `
      ${mine ? '' : `<div class="msg-author">${esc(m.senderName)}${m.role === 'tv' ? ' 📺' : ''}</div>`}
      <div class="bubble"></div>
      <div class="msg-meta">
        <span class="reactions"></span>
        <span class="msg-time">${formatTime(m.createdAt)}</span>
      </div>
    `;
    // Текст ставим через textContent — никакой инъекции HTML из сообщений.
    wrap.querySelector('.bubble').textContent = m.text;

    wrap.querySelector('.bubble').addEventListener('click', () => openPicker(m.id));
    renderReactions(wrap, m.id, m.reactions || []);

    el.messages.appendChild(wrap);
    scrollToBottom();
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function reactionsFor(id) {
    // Собираем из истории (она обновляется событием reaction).
    const m = state.history.find((x) => x.id === id);
    return (m && m.reactions) || [];
  }

  function renderReactions(wrap, id, reactions) {
    const box = wrap.querySelector('.reactions');
    if (!box) return;
    box.innerHTML = '';

    const counts = new Map();
    for (const r of reactions) {
      const cur = counts.get(r.reaction) || { count: 0, mine: false, emoji: state.reactions[r.reaction] || r.reaction };
      cur.count += 1;
      if (r.userId === state.uid) cur.mine = true;
      counts.set(r.reaction, cur);
    }
    for (const [key, info] of counts) {
      const chip = document.createElement('span');
      chip.className = 'reaction-chip' + (info.mine ? ' mine' : '');
      chip.textContent = `${info.emoji} ${info.count}`;
      box.appendChild(chip);
    }
  }

  function openPicker(id) {
    // Закрываем предыдущий.
    document.querySelectorAll('.picker').forEach((p) => p.remove());
    if (state.pickerFor === id) {
      state.pickerFor = null;
      return;
    }
    state.pickerFor = id;

    const wrap = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!wrap) return;
    const bubble = wrap.querySelector('.bubble');

    const picker = document.createElement('div');
    picker.className = 'picker';
    for (const key of state.reactionIds) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = state.reactions[key] || key;
      b.title = key;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        send({ type: 'react', id, reaction: key });
        picker.remove();
        state.pickerFor = null;
      });
      picker.appendChild(b);
    }
    // Клик по знаку — закрыть.
    picker.addEventListener('click', (e) => e.stopPropagation());
    bubble.appendChild(picker);
  }

  function applyReaction(ev) {
    const m = state.history.find((x) => x.id === ev.id);
    if (!m) return;
    m.reactions = (m.reactions || []).filter((r) => r.userId !== ev.userId);
    if (ev.reaction) m.reactions.push({ userId: ev.userId, reaction: ev.reaction });

    const wrap = document.querySelector(`[data-id="${CSS.escape(ev.id)}"]`);
    if (wrap) renderReactions(wrap, ev.id, m.reactions);
  }

  function scrollToBottom(force = false) {
    const nearBottom = el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight < 160;
    if (force || nearBottom) {
      requestAnimationFrame(() => (el.messages.scrollTop = el.messages.scrollHeight));
    }
  }

  // ---------- ввод ----------

  function autoGrow() {
    el.text.style.height = 'auto';
    el.text.style.height = Math.min(el.text.scrollHeight, 120) + 'px';
  }

  el.text.addEventListener('input', () => {
    autoGrow();
    clearTimeout(state.typingTimer);
    send({ type: 'typing', active: true });
    state.typingTimer = setTimeout(() => send({ type: 'typing', active: false }), 2200);
  });

  // Enter отправляет, Shift+Enter переносит строку (на десктопе).
  el.text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      el.composer.requestSubmit();
    }
  });

  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = el.text.value.trim();
    if (!text) return;
    if (send({ type: 'chat', text })) {
      el.text.value = '';
      autoGrow();
      send({ type: 'typing', active: false });
    }
  });

  // Закрыть меню реакций по клику мимо.
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.picker') && !e.target.closest('.bubble')) {
      document.querySelectorAll('.picker').forEach((p) => p.remove());
      state.pickerFor = null;
    }
  });

  el.back.addEventListener('click', () => {
    state.alive = false;
    clearTimeout(state.reconnectTimer);
    if (state.ws) state.ws.close();
    history.replaceState(null, '', '/');
    location.reload();
  });

  // ---------- тосты ----------

  let toastTimer = null;
  function toast(text, ok = false) {
    el.toast.textContent = text;
    el.toast.classList.toggle('ok', ok);
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2600);
  }

  // ---------- видимость вкладки ----------

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      send({ type: 'typing', active: false });
    }
  });

  window.addEventListener('beforeunload', () => {
    state.alive = false;
    if (state.ws) state.ws.close();
  });
})();
