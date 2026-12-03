// Cloudflare Worker: маршрутизация, создание комнат, раздача веб-клиента.
//
//   GET /                          → веб-клиент (статические ассеты из ./public)
//   GET /api/room                  → создать новую комнату { code }
//   GET /api/room/:code            → информация о комнате (существует? кто онлайн)
//   GET /ws?code=..&name=..&role=..→ WebSocket чата (проксируется в Durable Object)

import { ChatRoom } from './room.mjs';
import { isValidRoomCode, normalizeRoomCode, randomRoomCode, LIMITS } from './shared.mjs';

export { ChatRoom };

const CODE_TTL_SECONDS = 60 * 60 * 24 * 30; // карта код→комната живёт 30 дней

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function roomStub(env, code) {
  return env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(code));
}

async function createRoom(env) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomRoomCode();
    // Код уже занят? Тогда пробуем ещё.
    const existing = await env.ROOM_CODES.get(code);
    if (existing) continue;

    const stub = roomStub(env, code);
    const created = await stub.createRoom(code, Date.now());
    if (!created) continue;

    await env.ROOM_CODES.put(code, code, { expirationTtl: CODE_TTL_SECONDS });
    return code;
  }
  throw new Error('could not allocate room code');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // --- API ------------------------------------------------------------

    if (path === '/api/health') {
      return json({ ok: true, service: 'tvchat', version: 1, limits: LIMITS });
    }

    if (path === '/api/room' || path === '/api/room/') {
      if (request.method !== 'POST' && request.method !== 'GET') {
        return json({ ok: false, error: 'method-not-allowed' }, 405);
      }
      try {
        const code = await createRoom(env);
        return json({ ok: true, code });
      } catch (e) {
        return json({ ok: false, error: 'create-failed', detail: String(e) }, 500);
      }
    }

    if (path.startsWith('/api/room/')) {
      const code = normalizeRoomCode(decodeURIComponent(path.slice('/api/room/'.length)));
      if (!isValidRoomCode(code)) {
        return json({ ok: false, error: 'bad-code' }, 400);
      }
      const known = await env.ROOM_CODES.get(code);
      const stub = roomStub(env, code);
      try {
        const info = await stub.roomInfo(code);
        return json({ ...info, exists: Boolean(known) || info.exists });
      } catch (e) {
        return json({ ok: false, error: 'room-error', detail: String(e) }, 500);
      }
    }

    // --- WebSocket ------------------------------------------------------

    if (path === '/ws') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return new Response('Upgrade: websocket required', { status: 426 });
      }
      const code = normalizeRoomCode(url.searchParams.get('code') || '');
      if (!isValidRoomCode(code)) {
        return new Response('bad room code', { status: 400 });
      }
      // Создаём комнату на лету: по ссылке/коду можно войти даже если
      // карта в KV истекла, но история в DO сохранилась.
      const known = await env.ROOM_CODES.get(code);
      if (!known) {
        const stub = roomStub(env, code);
        const created = await stub.createRoom(code, Date.now());
        if (created) {
          await env.ROOM_CODES.put(code, code, { expirationTtl: CODE_TTL_SECONDS });
        }
      }
      return roomStub(env, code).fetch(request);
    }

    // --- Статика --------------------------------------------------------

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Static assets are not configured', { status: 404 });
  },
};
