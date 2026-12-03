// Точка входа для тестов: регистрирует loader, подменяющий "cloudflare:workers".
// Запуск: node --import ./test/loader-register.mjs test/room.test.mjs
import { register } from 'node:module';
register('./loader-hooks.mjs', import.meta.url);
