// Durable Object: одна комната чата. На комнату — один DO-инстанс.
//
// Хранение (SQLite storage, доступна и на Free-плане):
//   messages(id INTEGER PRIMARY KEY AUTOINCREMENT, msg_id TEXT UNIQUE,
//            sender_id TEXT, sender_name TEXT, role TEXT, text TEXT, created_at INTEGER)
//   reactions(msg_id TEXT, user_id TEXT, reaction TEXT, created_at INTEGER,
//             PRIMARY KEY (msg_id, user_id))
//
// WebSocket: используется Hibernation API (ctx.acceptWebSocket), чтобы DO
// засыпал, когда все молчат, и не тратил бюджет. Состояние соединения
// (id пользователя, имя, роль) хранится в serializeAttachment().
//
// Ограничения Free-плана: 100k записей в БД в сутки. В комнате держим не больше
// maxHistory сообщений (по умолчанию 200), лишнее удаляем. Реакции — отдельная
// таблица, тоже чистим.

import { DurableObject } from 'cloudflare:workers';
import {
  LIMITS,
  QUICK_PHRASES,
  REACTION_IDS,
  REACTIONS,
  normalizeName,
  parseClientMessage,
  isValidRoomCode,
} from './shared.mjs';

const CLEANUP_EVERY_N_WRITES = 50;

export class ChatRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.writesSinceCleanup = 0;
    this._initSchema();
  }

  _initSchema() {
    // Храним одну запись с флагом инициализации, чтобы не гонять CREATE TABLE на каждый
    // холодный старт. На практике CREATE TABLE IF NOT EXISTS дешёвый, но лишние записи
    // на Free-плане лишними не бывают.
    const sql = this.ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      msg_id TEXT UNIQUE NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`);
    sql.exec(`CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS reactions (
      msg_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      reaction TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (msg_id, user_id)
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`);
  }

  // ------------------------------------------------------------------ RPC

  /**
   * Создать комнату с заданным кодом. Вызывается из воркера, когда PDF-кода
   * в KV нет. Возвращает true, если комната была создана этим вызовом.
   */
  async createRoom(code, createdAt) {
    const existing = this.ctx.storage.sql
      .exec(`SELECT value FROM meta WHERE key = 'created_at'`)
      .toArray();
    if (existing.length > 0) return false;
    this.ctx.storage.sql.exec(
      `INSERT INTO meta (key, value) VALUES ('code', ?)`,
      code,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO meta (key, value) VALUES ('created_at', ?)`,
      String(createdAt),
    );
    return true;
  }

  /**
   * Отдать ответ на GET /api/room/<code>: существует ли комната, когда создана,
   * какие участники в ней (по WebSocket-атачментам — даже во сне они живут).
   */
  async roomInfo(code) {
    const rows = this.ctx.storage.sql
      .exec(`SELECT key, value FROM meta`)
      .toArray();
    const meta = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const createdAt = meta.created_at ? Number(meta.created_at) : null;

    const online = [];
    const seen = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      online.push({ id: a.id, name: a.name, role: a.role });
    }

    return {
      ok: true,
      code,
      exists: Boolean(createdAt),
      createdAt,
      online,
      messageCount: this._messageCount(),
    };
  }

  // ------------------------------------------------------------ WebSocket

  async fetch(request) {
    const url = new URL(request.url);

    // Основное: upgrade в WebSocket.
    if (url.pathname === '/ws') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return new Response('Upgrade: websocket required', { status: 426 });
      }

      const code = url.searchParams.get('code') || '';
      if (!isValidRoomCode(code)) {
        return new Response('bad room code', { status: 400 });
      }

      const nameCheck = normalizeName(url.searchParams.get('name'));
      if (!nameCheck.ok) {
        return new Response(nameCheck.error, { status: 400 });
      }

      const role = url.searchParams.get('role') === 'tv' ? 'tv' : 'phone';
      const userId =
        (url.searchParams.get('uid') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) ||
        crypto.randomUUID();

      await this.createRoom(code, Date.now());

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      // ВАЖНО: acceptWebSocket (hibernation), а не server.accept().
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ id: userId, name: nameCheck.value, role });

      // Новому клиенту сразу отправляем состояние комнаты.
      this._send(server, {
        type: 'welcome',
        version: 1,
        room: code,
        you: { id: userId, name: nameCheck.value, role },
        participants: this._participants(),
        history: this._history(),
        reactions: REACTIONS,
        reactionIds: REACTION_IDS,
        quickPhrases: QUICK_PHRASES,
        limits: LIMITS,
      });

      // Остальным сообщаем об изменении состава участников.
      this._broadcast({ type: 'presence', participants: this._participants() }, server);

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(ws, raw) {
    const session = ws.deserializeAttachment();
    if (!session) {
      try {
        ws.close(1011, 'no session');
      } catch {}
      return;
    }

    const parsed = parseClientMessage(typeof raw === 'string' ? raw : '');
    if (!parsed.ok) {
      this._send(ws, { type: 'error', error: parsed.error });
      return;
    }

    const msg = parsed.msg;

    switch (msg.type) {
      case 'ping':
        this._send(ws, { type: 'pong', now: Date.now() });
        return;

      case 'hello':
        // Клиент может обновить имя.
        {
          const check = normalizeName(msg.name);
          if (check.ok && check.value !== session.name) {
            session.name = check.value;
            ws.serializeAttachment(session);
            this._broadcast({ type: 'presence', participants: this._participants() });
          }
        }
        return;

      case 'chat': {
        const message = this._appendMessage(session, msg.text);
        this._beforeWrite();
        this._broadcast({ type: 'message', message });
        return;
      }

      case 'react': {
        const target = this.ctx.storage.sql
          .exec(`SELECT msg_id FROM messages WHERE msg_id = ?`, msg.id)
          .toArray();
        if (target.length === 0) {
          this._send(ws, { type: 'error', error: 'message-not-found' });
          return;
        }

        const existing = this.ctx.storage.sql
          .exec(
            `SELECT reaction FROM reactions WHERE msg_id = ? AND user_id = ?`,
            msg.id,
            session.id,
          )
          .toArray();

        let action = 'set';
        if (existing.length > 0 && existing[0].reaction === msg.reaction) {
          this.ctx.storage.sql.exec(
            `DELETE FROM reactions WHERE msg_id = ? AND user_id = ?`,
            msg.id,
            session.id,
          );
          action = 'removed';
        } else if (existing.length > 0) {
          this.ctx.storage.sql.exec(
            `UPDATE reactions SET reaction = ?, created_at = ? WHERE msg_id = ? AND user_id = ?`,
            msg.reaction,
            Date.now(),
            msg.id,
            session.id,
          );
        } else {
          this.ctx.storage.sql.exec(
            `INSERT INTO reactions (msg_id, user_id, reaction, created_at) VALUES (?, ?, ?, ?)`,
            msg.id,
            session.id,
            msg.reaction,
            Date.now(),
          );
        }
        this._beforeWrite();

        this._broadcast({
          type: 'reaction',
          id: msg.id,
          userId: session.id,
          reaction: action === 'removed' ? null : msg.reaction,
          action,
        });
        return;
      }

      case 'typing':
        this._broadcast(
          { type: 'typing', userId: session.id, name: session.name, active: msg.active },
          ws,
        );
        return;

      default:
        this._send(ws, { type: 'error', error: 'unknown-type' });
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {}
    // Подчищать выход не нужно: после close соединение исчезает из
    // ctx.getWebSockets(), поэтому и presence уйдёт сам.
    this._broadcast({ type: 'presence', participants: this._participants() });
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'error');
    } catch {}
  }

  // ------------------------------------------------------------- storage

  _appendMessage(session, text) {
    const createdAt = Date.now();
    const msgId = crypto.randomUUID();
    this.ctx.storage.sql.exec(
      `INSERT INTO messages (msg_id, sender_id, sender_name, role, text, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      msgId,
      session.id,
      session.name,
      session.role,
      text,
      createdAt,
    );
    return {
      id: msgId,
      senderId: session.id,
      senderName: session.name,
      role: session.role,
      text,
      createdAt,
    };
  }

  /** Вызывается после каждой записи: периодически чистим старьё. */
  _beforeWrite() {
    this.writesSinceCleanup += 1;
    if (this.writesSinceCleanup < CLEANUP_EVERY_N_WRITES) return;
    this.writesSinceCleanup = 0;
    const limit = this.env.MAX_HISTORY ? Number(this.env.MAX_HISTORY) : LIMITS.maxHistory;
    this.ctx.storage.sql.exec(
      `DELETE FROM messages WHERE id NOT IN (
         SELECT id FROM messages ORDER BY id DESC LIMIT ?
       )`,
      limit,
    );
    // Реакции на удалённые сообщения больше не нужны.
    this.ctx.storage.sql.exec(
      `DELETE FROM reactions WHERE msg_id NOT IN (SELECT msg_id FROM messages)`,
    );
  }

  _messageCount() {
    const rows = this.ctx.storage.sql.exec(`SELECT COUNT(*) AS n FROM messages`).toArray();
    return rows[0] ? rows[0].n : 0;
  }

  _history() {
    const limit = this.env.MAX_HISTORY ? Number(this.env.MAX_HISTORY) : LIMITS.maxHistory;
    const rows = this.ctx.storage.sql
      .exec(
        `SELECT msg_id, sender_id, sender_name, role, text, created_at
         FROM messages ORDER BY id DESC LIMIT ?`,
        limit,
      )
      .toArray();

    // Реакции для этих сообщений.
    const reactionRows = this.ctx.storage.sql
      .exec(
        `SELECT msg_id, user_id, reaction FROM reactions
         WHERE msg_id IN (SELECT msg_id FROM messages ORDER BY id DESC LIMIT ?)`,
        limit,
      )
      .toArray();

    const reactionsByMsg = new Map();
    for (const r of reactionRows) {
      if (!reactionsByMsg.has(r.msg_id)) reactionsByMsg.set(r.msg_id, []);
      reactionsByMsg.get(r.msg_id).push({ userId: r.user_id, reaction: r.reaction });
    }

    // Возвращаем в хронологическом порядке.
    return rows
      .reverse()
      .map((r) => ({
        id: r.msg_id,
        senderId: r.sender_id,
        senderName: r.sender_name,
        role: r.role,
        text: r.text,
        createdAt: r.created_at,
        reactions: reactionsByMsg.get(r.msg_id) || [],
      }));
  }

  _participants() {
    const out = [];
    const seen = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || seen.has(a.id)) continue;
      seen.add(a.id);
      out.push({ id: a.id, name: a.name, role: a.role });
    }
    return out;
  }

  // ------------------------------------------------------------- helpers

  _send(ws, payload) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Сокет мог умереть между выборками — молча пропускаем.
    }
  }

  _broadcast(payload, exceptWs = null) {
    const data = JSON.stringify(payload);
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      if (ws === exceptWs) continue;
      try {
        ws.send(data);
      } catch {
        try {
          ws.close(1011, 'send-failed');
        } catch {}
      }
    }
  }
}
