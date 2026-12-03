// Тест Durable Object-логики на фейковом storage. Запуск:
//   node --import ./test/loader.mjs test/room.test.mjs
//
// loader.mjs подменяет "cloudflare:workers" на заглушку DurableObject,
// чтобы room.mjs можно было импортировать в Node.

import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSocket, makeStorage, installWebSocketPair } from './fakes.mjs';
import { ChatRoom } from '../src/room.mjs';

installWebSocketPair();

function makeCtx(tables) {
  const fake = { tables };
  const sockets = [];
  return {
    storage: makeStorage(fake),
    getWebSockets: () => sockets,
    acceptWebSocket: (ws) => sockets.push(ws),
    setWebSocketAutoResponse: () => {},
    __sockets: sockets,
  };
}

function makeRoom(tables) {
  const ctx = makeCtx(tables);
  const env = { MAX_HISTORY: '3' };
  const room = new ChatRoom(ctx, env);
  return { room, ctx };
}

async function join(room, ctx, { code = 'ABC123', uid, name, role }) {
  const url = new URL(`https://x/ws?code=${code}&uid=${uid}&name=${encodeURIComponent(name)}&role=${role}`);
  const request = new Request(url, { headers: { Upgrade: 'websocket' } });
  const res = await room.fetch(request);
  assert.equal(res.status, 101);
  const serverSocket = ctx.__sockets[ctx.__sockets.length - 1];
  return serverSocket;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('welcome contains history and quick phrases', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  const welcome = a.sent[0];
  assert.equal(welcome.type, 'welcome');
  assert.deepEqual(welcome.history, []);
  assert.equal(welcome.you.id, 'u1');
  assert.ok(Array.isArray(welcome.quickPhrases));
  assert.ok(welcome.quickPhrases.length > 0);
});

test('chat message is persisted and broadcast', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  const b = await join(room, ctx, { uid: 'u2', name: 'Телефон', role: 'phone' });

  b.sent.length = 0;
  a.sent.length = 0;

  await room.webSocketMessage(a, JSON.stringify({ type: 'chat', text: 'привет' }));
  const got = b.sent.find((m) => m.type === 'message');
  assert.ok(got, 'peer got message');
  assert.equal(got.message.text, 'привет');
  assert.equal(got.message.senderId, 'u1');
});

test('history survives new connection and is trimmed to maxHistory', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  for (const t of ['1', '2', '3', '4', '5']) {
    await room.webSocketMessage(a, JSON.stringify({ type: 'chat', text: t }));
  }
  // MAX_HISTORY=3, чистка раз в 50 записей — здесь она не сработает,
  // поэтому просто проверим, что история ограничена LIMIT 3 в welcome.
  const b = await join(room, ctx, { uid: 'u2', name: 'Телефон', role: 'phone' });
  const welcome = b.sent[0];
  assert.deepEqual(
    welcome.history.map((m) => m.text),
    ['3', '4', '5'],
  );
});

test('reaction set, change and remove', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  const b = await join(room, ctx, { uid: 'u2', name: 'Телефон', role: 'phone' });
  await room.webSocketMessage(a, JSON.stringify({ type: 'chat', text: 'реакция?' }));
  const msg = b.sent.find((m) => m.type === 'message').message;

  b.sent.length = 0;
  await room.webSocketMessage(b, JSON.stringify({ type: 'react', id: msg.id, reaction: 'like' }));
  let ev = a.sent.find((m) => m.type === 'reaction' && m.id === msg.id);
  assert.equal(ev.action, 'set');
  assert.equal(ev.reaction, 'like');

  a.sent.length = 0;
  await room.webSocketMessage(b, JSON.stringify({ type: 'react', id: msg.id, reaction: 'like' }));
  ev = a.sent.find((m) => m.type === 'reaction' && m.id === msg.id);
  assert.equal(ev.action, 'removed');
  assert.equal(ev.reaction, null);
});

test('presence updates on join', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  a.sent.length = 0;
  await join(room, ctx, { uid: 'u2', name: 'Телефон', role: 'phone' });
  const presence = a.sent.find((m) => m.type === 'presence');
  assert.ok(presence);
  assert.equal(presence.participants.length, 2);
});

test('invalid message gets error', async () => {
  const tables = new Map();
  const { room, ctx } = makeRoom(tables);
  const a = await join(room, ctx, { uid: 'u1', name: 'Телек', role: 'tv' });
  a.sent.length = 0;
  await room.webSocketMessage(a, JSON.stringify({ type: 'chat', text: '  ' }));
  assert.equal(a.sent[0].type, 'error');
  assert.equal(a.sent[0].error, 'text-empty');
});
