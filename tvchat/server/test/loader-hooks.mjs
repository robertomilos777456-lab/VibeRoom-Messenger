// ESM loader-хуки: подменяют "cloudflare:workers" заглушкой для Node-тестов.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'cloudflare:workers') {
    return {
      url: new URL('./cloudflare-workers.mjs', import.meta.url).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('cloudflare:')) {
    return {
      format: 'module',
      source: 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
