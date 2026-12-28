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
type ProviderSpec = Static<typeof registry>[number];
export type Provider = { maxPicoUsd: bigint } & (
  | (Extract<ProviderSpec, { mediaOrigin: string }> & { costPicoUsd: bigint })
  | (Exclude<ProviderSpec, { mediaOrigin: string }> & { inputPicoUsd: bigint; outputPicoUsd: bigint })
);

/** Parse the canonical spelling of registry numbers, including small values written with an exponent. */
function exact(value: string | number, places: 6 | 12): bigint | undefined {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa!.split('.');
  const shift = places + Number(exponent) - fraction.length;
  if (shift < 0) return undefined;
  return BigInt(whole! + fraction) * 10n ** BigInt(shift);
}

function dailyCap(value?: string) {
  if (value === undefined) return null;
  if (!/^(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,12})?$/.test(value)) return undefined;
  const cap = exact(value, 12);
  return cap !== undefined && cap > 0n && cap <= 1_000_000_000_000_000_000n ? cap : undefined;
}

export function operatorSponsorship(env: ProviderEnvironment, accountId: string) {
  if (env.KERNEL_BENCHMARK_SPONSOR !== 'operator') return null;
  const ids = env.KERNEL_BENCHMARK_ACCOUNTS?.split(',').map((id) => id.trim());
  if (!ids || !ids.every((id) => routeOf(id) !== null) || !ids.includes(accountId)) return null;
  const dailyPicoUsd = dailyCap(env.KERNEL_BENCHMARK_DAILY_USD);
  const accountDailyPicoUsd = dailyCap(env.KERNEL_BENCHMARK_ACCOUNT_DAILY_USD);
  if (dailyPicoUsd === undefined || accountDailyPicoUsd === undefined) return null;
  return { dailyPicoUsd, accountDailyPicoUsd };
}

function priced(entry: ProviderSpec): Provider | undefined {
  const maxPicoUsd = exact(entry.maxCostUsd, 12);
  if (maxPicoUsd === undefined) return;
  if ('mediaOrigin' in entry) {
    const costPicoUsd = exact(entry.costUsd, 12);
    if (costPicoUsd === undefined) return;
    return { ...entry, maxPicoUsd, costPicoUsd };
  }
  // One millionth of a USD per million tokens is one picoUSD per token.
  const inputPicoUsd = exact(entry.inputUsdPerMillion, 6);
  const outputPicoUsd = exact(entry.outputUsdPerMillion, 6);
  if (inputPicoUsd === undefined || outputPicoUsd === undefined) return;
  return { ...entry, maxPicoUsd, inputPicoUsd, outputPicoUsd };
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
  const providers: Provider[] = [];
  for (const entry of entries) {
    if (routeOf(entry.releaseId) === null) return [];
    const key = [entry.releaseId, entry.provider, entry.outputType].join('/');
    if (seen.has(key) || entry.provider !== entry.provider.trim() || !httpsOrigin(entry.endpoint)) return [];
    if ('mediaOrigin' in entry && httpsOrigin(entry.mediaOrigin) !== entry.mediaOrigin) return [];
    seen.add(key);
    const provider = priced(entry);
    if (!provider) return [];
    if (/^[!-~]{1,4096}$/.test(env[entry.keyEnv] ?? '')) providers.push(provider);
  }
  return providers;
}
