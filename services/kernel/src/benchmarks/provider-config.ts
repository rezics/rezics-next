import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { parseStrictJson } from '../http/strict-json.ts';
import { routeOf } from '../route/contract.ts';

export type ProviderEnvironment = Readonly<Record<string, string | undefined>>;

const closed = { additionalProperties: false } as const;
const common = {
  releaseId: Type.String(),
  provider: Type.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9 ._-]{0,79}$' }),
  model: Type.String({ pattern: '^[!-~]{1,256}$' }),
  endpoint: Type.String({ maxLength: 2048 }),
  keyEnv: Type.String({ pattern: '^KERNEL_BENCHMARK_KEY_[A-Z0-9_]{1,64}$' }),
  maxCostUsd: Type.Number({ exclusiveMinimum: 0, maximum: 1_000_000 }),
};
const usd = Type.Number({ minimum: 0, maximum: 1_000_000 });
const registry = Type.Array(
  Type.Union([
    Type.Object(
      {
        ...common,
        outputType: Type.Union([Type.Literal('text'), Type.Literal('code')]),
        inputUsdPerMillion: usd,
        outputUsdPerMillion: usd,
      },
      closed,
    ),
    Type.Object(
      {
        ...common,
        outputType: Type.Union([Type.Literal('image'), Type.Literal('video')]),
        mediaOrigin: Type.String({ maxLength: 256 }),
        costUsd: usd,
      },
      closed,
    ),
  ]),
  { maxItems: 256 },
);
export type Provider = Static<typeof registry>[number];

export function allowedAccount(env: ProviderEnvironment, accountId: string): boolean {
  const ids = env.KERNEL_BENCHMARK_ACCOUNTS?.split(',').map((id) => id.trim());
  return !!ids && ids.every((id) => routeOf(id) !== null) && ids.includes(accountId);
}

/** Neither upstream credentials nor published media belong in a URL's userinfo or query. */
export function httpsOrigin(address: string): string | null {
  if (!address.startsWith('https://') || /[?#\s\\]/.test(address) || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.username || url.password) return null;
  return url.origin;
}

export function configuredProviders(env: ProviderEnvironment): Provider[] {
  const raw = env.KERNEL_BENCHMARK_PROVIDERS;
  if (!raw) return [];
  let entries: unknown;
  try {
    entries = parseStrictJson(raw);
  } catch {
    return [];
  }
  if (!Value.Check(registry, entries)) return [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (routeOf(entry.releaseId) === null) return [];
    const key = [entry.releaseId, entry.provider, entry.outputType].join('/');
    if (seen.has(key) || entry.provider !== entry.provider.trim() || !httpsOrigin(entry.endpoint)) return [];
    if ('mediaOrigin' in entry && httpsOrigin(entry.mediaOrigin) !== entry.mediaOrigin) return [];
    seen.add(key);
  }
  return entries.filter(({ keyEnv }) => /^[!-~]{1,4096}$/.test(env[keyEnv] ?? ''));
}
