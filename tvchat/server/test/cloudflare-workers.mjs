// Подмена "cloudflare:workers" для Node-тестов. Используется через loader-hooks.mjs.
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
