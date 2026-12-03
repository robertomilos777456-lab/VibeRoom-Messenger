// Минимальный локальный сервер для проверки веб-клиента без Cloudflare.
// Запуск: node dev-server.mjs   → http://localhost:8787
// Это НЕ продакшн: однопроцессный, без хранения, для ручного теста веб-морды.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUICK_PHRASES, REACTIONS, REACTION_IDS, LIMITS, parseClientMessage, normalizeName } from './src/shared.mjs';

const PORT = Number(process.env.PORT || 8787);
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = join(__dirname, 'public');

const rooms = new Map(); // code -> { messages: [], clients: Set<{ws, session}> }

function getRoom(code) {
  if (!rooms.has(code)) rooms.set(code, { messages: [], clients: new Set() });
  return rooms.get(code);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;

  if (path === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'tvchat-dev', version: 1, limits: LIMITS });
  }

  if (path === '/api/room') {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    getRoom(code);
    return sendJson(res, 200, { ok: true, code });
  }

  if (path.startsWith('/api/room/')) {
    const code = path.slice('/api/room/'.length).toUpperCase();
    const room = getRoom(code);
    return sendJson(res, 200, {
      ok: true,
      code,
      exists: room.messages.length > 0 || room.clients.size > 0 || rooms.has(code),
      online: [...room.clients].map((c) => c.session).filter(Boolean),
      messageCount: room.messages.length,
    });
  }

  // статика
  let file = path === '/' ? '/index.html' : path;
  if (file.includes('..')) return sendJson(res, 400, { ok: false });
  try {
    const data = await readFile(join(PUBLIC, file));
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  const code = (url.searchParams.get('code') || '').toUpperCase();
  const nameCheck = normalizeName(url.searchParams.get('name'));
  if (!code || !nameCheck.ok) {
    socket.destroy();
    return;
  }
  const role = url.searchParams.get('role') === 'tv' ? 'tv' : 'phone';
  const uid = url.searchParams.get('uid')?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || randomUUID();

  wss.handleUpgrade(req, socket, head, (ws) => {
    const room = getRoom(code);
    const session = { id: uid, name: nameCheck.value, role };
    const client = { ws, session };
    room.clients.add(client);

    const send = (payload) => ws.readyState === 1 && ws.send(JSON.stringify(payload));
    const broadcast = (payload) => {
      const data = JSON.stringify(payload);
      for (const c of room.clients) if (c.ws.readyState === 1) c.ws.send(data);
    };
    const participants = () => {
      const seen = new Map();
      for (const c of room.clients) seen.set(c.session.id, c.session);
      return [...seen.values()];
    };

    ws.on('message', (raw) => {
      const parsed = parseClientMessage(raw.toString());
      if (!parsed.ok) return send({ type: 'error', error: parsed.error });
      const m = parsed.msg;
      if (m.type === 'chat') {
        const message = {
          id: randomUUID(),
          senderId: session.id,
          senderName: session.name,
          role: session.role,
          text: m.text,
          createdAt: Date.now(),
        };
        room.messages.push(message);
        if (room.messages.length > LIMITS.maxHistory) room.messages.splice(0, room.messages.length - LIMITS.maxHistory);
        broadcast({ type: 'message', message });
      } else if (m.type === 'react') {
        broadcast({ type: 'reaction', id: m.id, userId: session.id, reaction: m.reaction, action: 'set' });
      } else if (m.type === 'typing') {
        broadcast({ type: 'typing', userId: session.id, name: session.name, active: m.active });
      } else if (m.type === 'ping') {
        send({ type: 'pong', now: Date.now() });
      }
    });

    ws.on('close', () => {
      room.clients.delete(client);
      broadcast({ type: 'presence', participants: participants() });
    });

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
  });
});

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

server.listen(PORT, () => {
  console.log(`TVChat dev server: http://localhost:${PORT}`);
  console.log(`Создать комнату:  http://localhost:${PORT}/api/room`);
});
