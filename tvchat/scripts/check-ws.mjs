// Проверка WebSocket-цикла mock-server.mjs: два клиента, сообщение, реакция.
// Запуск: node --import ./test-esm  — не нужен; просто node scripts/check-ws.mjs
// (используется встроенный WebSocket из Node 22+).

const url = 'ws://localhost:8787/ws';

function open(role, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${url}?code=TEST99&name=${encodeURIComponent(name)}&role=${role}&uid=${role}`);
    ws.onopen = () => resolve(ws);
    ws.onerror = (e) => reject(new Error('ws error'));
    setTimeout(() => reject(new Error('timeout')), 4000);
  });
}

function next(ws, pred, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error('timeout waiting ' + pred));
    }, timeout);
    function onMsg(ev) {
      const data = JSON.parse(ev.data);
      if (pred(data)) {
        clearTimeout(t);
        ws.removeEventListener('message', onMsg);
        resolve(data);
      }
    }
    ws.addEventListener('message', onMsg);
  });
}

const tv = await open('tv', 'Телик');

// Welcome мог прийти до, во время и после вызова next() — ждём его СРАЗУ.
const wPromise = next(tv, (d) => d.type === 'welcome');

const phone = await new Promise((resolve, reject) => {
  const ws = new WebSocket(`${url}?code=TEST99&name=${encodeURIComponent('Друг')}&role=phone&uid=phone`);
  ws.onopen = () => resolve(ws);
  ws.onerror = () => reject(new Error('ws error'));
  setTimeout(() => reject(new Error('timeout')), 4000);
});

const w1 = await wPromise;
console.log('welcome ok, quickPhrases:', w1.quickPhrases.length);

const msgP = next(phone, (d) => d.type === 'message');
tv.send(JSON.stringify({ type: 'chat', text: 'Привет с телевизора' }));
const got = await msgP;
console.log('delivered:', got.message.text);

const reactP = next(tv, (d) => d.type === 'reaction');
phone.send(JSON.stringify({ type: 'react', id: got.message.id, reaction: 'lol' }));
const react = await reactP;
console.log('reaction:', react.reaction, react.action);

const typingP = next(tv, (d) => d.type === 'typing');
phone.send(JSON.stringify({ type: 'typing', active: true }));
const typing = await typingP;
console.log('typing:', typing.name, typing.active);

tv.close();
phone.close();
console.log('ALL OK');
process.exit(0);
