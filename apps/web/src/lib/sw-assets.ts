interface AssetsBinding {
  fetch(input: Request | string): Promise<Response>;
}

function isAssetsBinding(value: unknown): value is AssetsBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'fetch' in value &&
    typeof value.fetch === 'function'
  );
}

/**
 * Lee `/sw.js` desde un binding `ASSETS` de Cloudflare Workers cuando está disponible.
 */
export async function fetchSwFromAssetsBinding(
  assets: unknown,
  requestUrl: string,
): Promise<string | null> {
  if (!isAssetsBinding(assets)) {
    return null;
  }

  try {
    const assetUrl = new URL('/sw.js', requestUrl);
    const assetRes = await assets.fetch(new Request(assetUrl.toString()));
    if (!assetRes.ok) {
      return null;
    }
    const text = await assetRes.text();
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  }
}

/**
 * En runtime Cloudflare Workers, obtiene el bundle compilado de Serwist desde `env.ASSETS`.
 * En Node/Vitest (donde `cloudflare:workers` no existe), retorna `null` sin lanzar error.
 */
export async function readSwFromWorkerAssets(requestUrl: string): Promise<string | null> {
  try {
    const cfWorkersModuleId = 'cloudflare:workers';
    const mod: unknown = await import(/* @vite-ignore */ cfWorkersModuleId);
    if (typeof mod !== 'object' || mod === null || !('env' in mod)) {
      return null;
    }
    const cfEnv: unknown = mod.env;
    if (typeof cfEnv !== 'object' || cfEnv === null || !('ASSETS' in cfEnv)) {
      return null;
    }
    return await fetchSwFromAssetsBinding(cfEnv.ASSETS, requestUrl);
  } catch {
    return null;
  }
}
