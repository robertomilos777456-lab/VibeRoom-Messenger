// Заглушка сервера для тестов Android-клиента без Cloudflare.
// Только стандартная библиотека Node — никаких зависимостей.
// Запуск: node mock-server.mjs   → http://localhost:8787
// (Это простой чат без сохранения истории; нужен, чтобы проверить UI.)

import { createServer } from 'node:http';

const PORT = Number(process.env.PORT || 8787);

const REACTIONS = { like: '👍', lol: '😂', heart: '❤️', fire: '🔥', wow: '😮', wtf: '🤔' };
const REACTION_IDS = Object.keys(REACTIONS);
const QUICK_PHRASES = [
  'Привет! 👋',
  'Я не смотрю, пиши позже',
  'Переключи канал 😄',
  'Дай посмотреть!',
  'Что смотришь?',
  'Хороший фильм',
  'Это фигня какая-то',
  'Перезвони',
  'Я на месте',
  'Захвати пива 🤣',
  'Жди, собираюсь',
  'Спокойной ночи 🌙',
];
const LIMITS = { maxMessageLength: 500, maxNameLength: 24, maxHistory: 200, maxQuickPhrases: 12 };

const rooms = new Map();

function getRoom(code) {
  if (!rooms.has(code)) rooms.set(code, { messages: [], sockets: new Map() });
  return rooms.get(code);
}

function wsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function wsClose(code = 1000) {
  const b = Buffer.alloc(4);
  b[0] = 0x88;
  b[1] = 2;
  b.writeUInt16BE(code, 2);
  return b;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function randomId() {
  return crypto.randomUUID();
}

async function readFrame(socket, buffered) {
  // Возвращает { opcode, payload, rest }.
  while (buffered.length < 2) {
    const chunk = await socket._nextChunk();
    if (!chunk) return null;
    buffered = Buffer.concat([buffered, chunk]);
  }
  const b0 = buffered[0];
  const b1 = buffered[1];
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let len = b1 & 0x7f;
  let offset = 2;
  if (len === 126) {
    while (buffered.length < offset + 2) {
      const chunk = await socket._nextChunk();
      if (!chunk) return null;
      buffered = Buffer.concat([buffered, chunk]);
    }
    len = buffered.readUInt16BE(offset);
    offset += 2;
  } else if (len === 127) {
    while (buffered.length < offset + 8) {
      const chunk = await socket._nextChunk();
      if (!chunk) return null;
      buffered = Buffer.concat([buffered, chunk]);
    }
    len = Number(buffered.readBigUInt64BE(offset));
    offset += 8;
  }
  let mask = null;
  if (masked) {
    while (buffered.length < offset + 4) {
      const chunk = await socket._nextChunk();
      if (!chunk) return null;
      buffered = Buffer.concat([buffered, chunk]);
    }
    mask = buffered.subarray(offset, offset + 4);
    offset += 4;
  }
  while (buffered.length < offset + len) {
    const chunk = await socket._nextChunk();
    if (!chunk) return null;
    buffered = Buffer.concat([buffered, chunk]);
  }
  const payload = Buffer.from(buffered.subarray(offset, offset + len));
  if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
  const rest = buffered.subarray(offset + len);
  return { opcode, payload, rest };
}

// Сокеты — дуплексы в flowing-режиме: если не подписаться на 'data' сразу,
// данные могут потеряться до момента первого чтения. Поэтому подписываемся
// один раз и складываем пришедшее в очередь сокета.
function drainToBuffer(socket) {
  socket._chunks = [];
  socket._pending = null;
  socket._closed = false;
  socket.on('data', (chunk) => {
    if (socket._pending) {
      const resolve = socket._pending;
      socket._pending = null;
      resolve(chunk);
    } else {
      socket._chunks.push(chunk);
    }
  });
  socket.on('close', () => {
    socket._closed = true;
    if (socket._pending) {
      const resolve = socket._pending;
      socket._pending = null;
      resolve(null);
    }
  });
  socket._nextChunk = () => {
    if (socket._chunks.length > 0) return Promise.resolve(socket._chunks.shift());
    if (socket._closed) return Promise.resolve(null);
    return new Promise((resolve) => {
      socket._pending = resolve;
    });
  };
}

async function handleWs(socket, reqUrl) {
  drainToBuffer(socket);
  const code = (reqUrl.searchParams.get('code') || '').toUpperCase();
  const name = (reqUrl.searchParams.get('name') || '').slice(0, 24) || 'Гость';
  const role = reqUrl.searchParams.get('role') === 'tv' ? 'tv' : 'phone';
  const uid = reqUrl.searchParams.get('uid') || randomId();

  const room = getRoom(code);
  const session = { id: uid, name, role };
  room.sockets.set(socket, session);

  const send = (payload) => {
    if (!socket.destroyed) socket.write(wsFrame(JSON.stringify(payload)));
  };
  const broadcast = (payload) => {
    for (const s of room.sockets.keys()) {
      if (!s.destroyed) s.write(wsFrame(JSON.stringify(payload)));
    }
  };
  const participants = () => {
    const seen = new Map();
    for (const s of room.sockets.values()) seen.set(s.id, s);
    return [...seen.values()];
  };

  send({
    type: 'welcome',
    version: 1,
    room: code,
    you: session,
    participants: participants(),
    history: room.messages,
    reactions: REACTIONS,
    reactionIds: REACTION_IDS,
    quickPhrases: QUICK_PHRASES,
    limits: LIMITS,
  });
  broadcast({ type: 'presence', participants: participants() });

  let buffered = Buffer.alloc(0);
  try {
    for (;;) {
      const frame = await readFrame(socket, buffered);
      if (!frame) break;
      buffered = frame.rest;
      if (frame.opcode === 0x8) break; // close
      if (frame.opcode === 0x1) {
        let msg;
        try {
          msg = JSON.parse(frame.payload.toString('utf8'));
        } catch {
          continue;
        }
        if (msg.type === 'ping') {
          send({ type: 'pong', now: Date.now() });
        } else if (msg.type === 'chat' && typeof msg.text === 'string' && msg.text.trim()) {
          const message = {
            id: randomId(),
            senderId: session.id,
            senderName: session.name,
            role: session.role,
            text: msg.text.trim().slice(0, LIMITS.maxMessageLength),
            createdAt: Date.now(),
            reactions: [],
          };
          room.messages.push(message);
          if (room.messages.length > LIMITS.maxHistory) room.messages.shift();
          broadcast({ type: 'message', message });
        } else if (msg.type === 'react' && msg.id && REACTION_IDS.includes(msg.reaction)) {
          const m = room.messages.find((x) => x.id === msg.id);
          if (m) {
            m.reactions = (m.reactions || []).filter((r) => r.userId !== session.id);
            m.reactions.push({ userId: session.id, reaction: msg.reaction });
            broadcast({ type: 'reaction', id: msg.id, userId: session.id, reaction: msg.reaction, action: 'set' });
          }
        } else if (msg.type === 'typing') {
          broadcast({ type: 'typing', userId: session.id, name: session.name, active: msg.active === true });
        }
      }
    }
  } catch {
    // соединение оборвалось
  }
  room.sockets.delete(socket);
  broadcast({ type: 'presence', participants: participants() });
  try { socket.write(wsClose()); } catch {}
  socket.destroy();
}

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (url.pathname === '/api/health') {
    return res.end(JSON.stringify({ ok: true, service: 'tvchat-mock', version: 1 }));
  }
  if (url.pathname === '/api/room') {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    getRoom(code);
    return res.end(JSON.stringify({ ok: true, code }));
  }
  if (url.pathname.startsWith('/api/room/')) {
    const code = url.pathname.split('/').pop().toUpperCase();
    const room = getRoom(code);
    return res.end(JSON.stringify({
      ok: true,
      code,
      exists: true,
      online: [...room.sockets.values()],
      messageCount: room.messages.length,
    }));
  }
  res.writeHead(404);
  res.end(JSON.stringify({ ok: false, error: 'not-found' }));
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const key = req.headers['sec-websocket-key'];
  const sha1 = sha1Base64(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${sha1}\r\n\r\n`,
  );
  handleWs(socket, url);
});

// SHA-1 через node:crypto
import { createHash } from 'node:crypto';
function sha1Base64(s) {
  return createHash('sha1').update(s).digest('base64');
}

server.listen(PORT, () => {
  console.log(`TVChat mock server: http://localhost:${PORT}`);
  console.log('WebSocket: ws://localhost:' + PORT + '/ws?code=ABC123&name=Друг&role=phone');
});
