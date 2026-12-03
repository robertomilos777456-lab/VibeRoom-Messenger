// Минимальная реализация хранилища и WebSocket-«поверхности» Durable Object,
// чтобы юнит-тестами проверить логику комнаты без wrangler/workerd.
// Это только тестовая заглушка: продакшн-код работает на настоящем workerd.

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// Тесты гоняют room.mjs, который начинается с `import { DurableObject } from "cloudflare:workers"`.
// У node нет такого модуля, поэтому тест подменяет его через loader (см. test/loader.mjs).

// Заглушка WebSocketPair для Node: возвращает объект с полями client/server.
export function installWebSocketPair() {
  globalThis.WebSocketPair = class WebSocketPair {
    constructor() {
      this[0] = new FakeSocket(null);
      this[1] = new FakeSocket(null);
    }
  };

  // Node's undici Response не принимает 101. Для теста подменяем конструктор:
  // даём {} вместо Response и собираем нужные поля.
  const NativeResponse = globalThis.Response;
  globalThis.Response = class FakeResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.ok = this.status >= 200 && this.status < 300;
      this.webSocket = init.webSocket ?? null;
      this.headers = new Map();
    }
  };
  globalThis.__nativeResponse = NativeResponse;
}

export class FakeSocket {
  constructor(attachment) {
    this.attachment = attachment;
    this.sent = [];
    this.closed = false;
  }
  send(data) {
    if (this.closed) throw new Error('socket closed');
    this.sent.push(typeof data === 'string' ? JSON.parse(data) : data);
  }
  close() {
    this.closed = true;
  }
  serializeAttachment(a) {
    this.attachment = a;
  }
  deserializeAttachment() {
    return this.attachment;
  }
}

export function makeSql(storageRef) {
  // Очень урезанный SQL-движок на JS. Поддерживает ровно те запросы,
  // которые использует room.mjs.
  const tables = storageRef.tables;
  const ensure = (name, make) => {
    if (!tables.has(name)) tables.set(name, make());
    return tables.get(name);
  };

  return {
    exec(query, ...params) {
      const q = query.replace(/\s+/g, ' ').trim();
      const messages = ensure('messages', () => ({ rows: [], nextId: 1 }));
      const reactions = ensure('reactions', () => ({ rows: [] }));
      const meta = ensure('meta', () => ({ rows: [] }));

      // --- messages ---
      let m;
      if (/^CREATE TABLE IF NOT EXISTS messages/i.test(q)) return result([]);
      if (/^CREATE INDEX IF NOT EXISTS idx_messages_created/i.test(q)) return result([]);
      if (/^CREATE TABLE IF NOT EXISTS reactions/i.test(q)) return result([]);
      if (/^CREATE TABLE IF NOT EXISTS meta/i.test(q)) return result([]);

      if ((m = q.match(/^INSERT INTO messages .*VALUES \(\?.*/i))) {
        const [msg_id, sender_id, sender_name, role, text, created_at] = params;
        messages.rows.push({ id: messages.nextId++, msg_id, sender_id, sender_name, role, text, created_at });
        return result([]);
      }
      if (/^SELECT msg_id, sender_id, sender_name, role, text, created_at FROM messages ORDER BY id DESC LIMIT \?/i.test(q)) {
        const limit = Number(params[0]);
        const rows = [...messages.rows].reverse().slice(0, limit).map((r) => ({ ...r }));
        return result(rows);
      }
      if (/^SELECT msg_id FROM messages WHERE msg_id = \?/i.test(q)) {
        return result(messages.rows.filter((r) => r.msg_id === params[0]).map((r) => ({ msg_id: r.msg_id })));
      }
      if (/^DELETE FROM messages WHERE id NOT IN \( SELECT id FROM messages ORDER BY id DESC LIMIT \? \)/i.test(q)) {
        const limit = Number(params[0]);
        const keep = new Set([...messages.rows].reverse().slice(0, limit).map((r) => r.id));
        messages.rows = messages.rows.filter((r) => keep.has(r.id));
        return result([]);
      }
      if (/^SELECT COUNT\(\*\) AS n FROM messages/i.test(q)) {
        return result([{ n: messages.rows.length }]);
      }

      // --- reactions ---
      if ((m = q.match(/^INSERT INTO reactions .*VALUES \(\?.*/i))) {
        const [msg_id, user_id, reaction, created_at] = params;
        reactions.rows.push({ msg_id, user_id, reaction, created_at });
        return result([]);
      }
      if (/^SELECT reaction FROM reactions WHERE msg_id = \? AND user_id = \?/i.test(q)) {
        return result(
          reactions.rows
            .filter((r) => r.msg_id === params[0] && r.user_id === params[1])
            .map((r) => ({ reaction: r.reaction })),
        );
      }
      if (/^DELETE FROM reactions WHERE msg_id = \? AND user_id = \?/i.test(q)) {
        reactions.rows = reactions.rows.filter((r) => !(r.msg_id === params[0] && r.user_id === params[1]));
        return result([]);
      }
      if (/^UPDATE reactions SET reaction = \?, created_at = \? WHERE msg_id = \? AND user_id = \?/i.test(q)) {
        const [reaction, created_at, msg_id, user_id] = params;
        for (const r of reactions.rows) {
          if (r.msg_id === msg_id && r.user_id === user_id) {
            r.reaction = reaction;
            r.created_at = created_at;
          }
        }
        return result([]);
      }
      if (/^SELECT msg_id, user_id, reaction FROM reactions WHERE msg_id IN \(SELECT msg_id FROM messages ORDER BY id DESC LIMIT \?\)/i.test(q)) {
        const limit = Number(params[0]);
        const ids = new Set([...messages.rows].reverse().slice(0, limit).map((r) => r.msg_id));
        return result(reactions.rows.filter((r) => ids.has(r.msg_id)).map((r) => ({ ...r })));
      }
      if (/^DELETE FROM reactions WHERE msg_id NOT IN \(SELECT msg_id FROM messages\)/i.test(q)) {
        const ids = new Set(messages.rows.map((r) => r.msg_id));
        reactions.rows = reactions.rows.filter((r) => ids.has(r.msg_id));
        return result([]);
      }

      // --- meta ---
      if (/^SELECT value FROM meta WHERE key = 'created_at'/i.test(q)) {
        return result(meta.rows.filter((r) => r.key === 'created_at').map((r) => ({ value: r.value })));
      }
      if (/^INSERT INTO meta \(key, value\) VALUES \('code', \?\)/i.test(q)) {
        meta.rows.push({ key: 'code', value: params[0] });
        return result([]);
      }
      if (/^INSERT INTO meta \(key, value\) VALUES \('created_at', \?\)/i.test(q)) {
        meta.rows.push({ key: 'created_at', value: params[0] });
        return result([]);
      }
      if (/^SELECT key, value FROM meta/i.test(q)) {
        return result(meta.rows.map((r) => ({ ...r })));
      }

      throw new Error(`FakeSql: unsupported query: ${q}`);
    },
  };
}

function result(rows) {
  return { toArray: () => rows };
}

export function makeStorage(fake) {
  return {
    sql: makeSql(fake),
  };
}
