// Общая логика протокола. Импортируется и воркером, и Durable Object.
// Держим здесь всё, что должно совпадать у сервера, веб-клиента и Android-клиента.

export const PROTOCOL_VERSION = 1;

export const LIMITS = {
  maxMessageLength: 500,
  maxNameLength: 24,
  maxHistory: 200,
  maxQuickPhrases: 12,
};

/** Допустимые реакции. Идентификатор стабильный, эмодзи может меняться. */
export const REACTIONS = {
  like: '👍',
  lol: '😂',
  heart: '❤️',
  fire: '🔥',
  wow: '😮',
  wtf: '🤔',
};

export const REACTION_IDS = Object.keys(REACTIONS);

/** Заготовленные фразы для телевизора: набирать с пульта долго. */
export const QUICK_PHRASES = [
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

/**
 * Нормализует и проверяет имя участника.
 * Возвращает { ok: true, value } или { ok: false, error }.
 */
export function normalizeName(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'name-required' };
  const value = raw.trim().replace(/\s+/g, ' ');
  if (value.length === 0) return { ok: false, error: 'name-required' };
  if (value.length > LIMITS.maxNameLength) return { ok: false, error: 'name-too-long' };
  return { ok: true, value };
}

/**
 * Разбирает и валидирует входящее сообщение клиента.
 * Возвращает { ok: true, msg } или { ok: false, error }.
 */
export function parseClientMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'bad-json' };
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    return { ok: false, error: 'bad-message' };
  }

  switch (msg.type) {
    case 'ping':
      return { ok: true, msg: { type: 'ping' } };

    case 'chat': {
      if (typeof msg.text !== 'string') return { ok: false, error: 'text-required' };
      const text = msg.text.trim();
      if (text.length === 0) return { ok: false, error: 'text-empty' };
      if (text.length > LIMITS.maxMessageLength) return { ok: false, error: 'text-too-long' };
      return { ok: true, msg: { type: 'chat', text } };
    }

    case 'react': {
      if (typeof msg.id !== 'string' || msg.id.length === 0) return { ok: false, error: 'id-required' };
      if (typeof msg.reaction !== 'string' || !REACTION_IDS.includes(msg.reaction)) {
        return { ok: false, error: 'bad-reaction' };
      }
      return { ok: true, msg: { type: 'react', id: msg.id, reaction: msg.reaction } };
    }

    case 'typing':
      return { ok: true, msg: { type: 'typing', active: msg.active === true } };

    case 'hello':
      return {
        ok: true,
        msg: {
          type: 'hello',
          code: typeof msg.code === 'string' ? msg.code : '',
          name: typeof msg.name === 'string' ? msg.name : '',
          role: msg.role === 'tv' ? 'tv' : 'phone',
        },
      };

    default:
      return { ok: false, error: 'unknown-type' };
  }
}

/** Короткий заметный код комнаты, 6 символов, без похожих друг на друга. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRoomCode(length = 6) {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

/** Нормализует код, который ввели/отсканировали. */
export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidRoomCode(code) {
  return typeof code === 'string' && /^[A-Z0-9]{4,10}$/.test(code);
}
