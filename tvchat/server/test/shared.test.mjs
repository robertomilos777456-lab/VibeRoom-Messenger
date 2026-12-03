// Тесты валидации протокола. Запуск: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseClientMessage,
  normalizeName,
  normalizeRoomCode,
  isValidRoomCode,
  REACTIONS,
  REACTION_IDS,
  QUICK_PHRASES,
  LIMITS,
} from '../src/shared.mjs';

test('chat message parsed and trimmed', () => {
  const r = parseClientMessage(JSON.stringify({ type: 'chat', text: '  привет  ' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.msg, { type: 'chat', text: 'привет' });
});

test('empty chat rejected', () => {
  const r = parseClientMessage(JSON.stringify({ type: 'chat', text: '   ' }));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'text-empty');
});

test('too-long chat rejected', () => {
  const r = parseClientMessage(JSON.stringify({ type: 'chat', text: 'x'.repeat(LIMITS.maxMessageLength + 1) }));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'text-too-long');
});

test('unknown reaction rejected', () => {
  const r = parseClientMessage(JSON.stringify({ type: 'react', id: 'abc', reaction: 'nope' }));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'bad-reaction');
});

test('valid reaction accepted', () => {
  const r = parseClientMessage(JSON.stringify({ type: 'react', id: 'abc', reaction: REACTION_IDS[0] }));
  assert.equal(r.ok, true);
});

test('reactions and quick phrases non-empty', () => {
  assert.ok(REACTION_IDS.length > 0);
  assert.ok(QUICK_PHRASES.length > 0);
  for (const id of REACTION_IDS) assert.equal(typeof REACTIONS[id], 'string');
});

test('bad json rejected', () => {
  const r = parseClientMessage('not json');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'bad-json');
});

test('normalizeName trims and collapses spaces', () => {
  const r = normalizeName('  Вася   Пупкин ');
  assert.equal(r.ok, true);
  assert.equal(r.value, 'Вася Пупкин');
});

test('normalizeName rejects empty and too long', () => {
  assert.equal(normalizeName('   ').ok, false);
  assert.equal(normalizeName('x'.repeat(LIMITS.maxNameLength + 1)).ok, false);
});

test('room code normalization', () => {
  assert.equal(normalizeRoomCode(' ab-c 12 '), 'ABC12');
  assert.equal(isValidRoomCode('ABCD12'), true);
  assert.equal(isValidRoomCode('A'), false);
  assert.equal(isValidRoomCode('abc'), false);
});
