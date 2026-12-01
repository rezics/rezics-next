import { createHash } from 'node:crypto';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { ConfigError } from '../src/commerce/config.ts';
import { createPool } from '../src/database/pool.ts';
import { isEconomyBookId } from '../src/economy/contract.ts';
import type { PredictionResult } from '../src/economy/prediction/contract.ts';

const statuses = { accepted: 0, invalid: 2, rejected: 3, unavailable: 6 } as const;
const maxInputBytes = 32 * 1024;
const usage = {
  kind: 'usage',
  commands: ['provision MARKET < terms.json', 'observe MARKET < observation.json', 'finalize MARKET', 'settle MARKET'],
  environment: [
    'NODE_ENV=development',
    'DATABASE_URL',
    'KERNEL_ECONOMY_BOOK_ID',
    'KERNEL_ECONOMY_NODE',
    'KERNEL_ECONOMY_PREDICTION_MODE=test',
    'KERNEL_ECONOMY_PREDICTION_ASSET_ID',
    'KERNEL_ECONOMY_PREDICTION_SOURCE_ID',
  ],
  statuses,
} as const;

const termsSchema = Type.Object(
  {
    question: Type.String({ minLength: 1, maxLength: 256 }),
    resolutionRule: Type.String({ minLength: 1, maxLength: 1024 }),
    sourceUrl: Type.String({ minLength: 1, maxLength: 2048 }),
    closeZone: Type.String({ minLength: 1, maxLength: 64 }),
    closesAt: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' }),
    challengeSeconds: Type.Integer({ minimum: 1, maximum: 604_800 }),
    collateralCap: Type.String({ pattern: '^[1-9][0-9]{0,18}$' }),
  },
  { additionalProperties: false },
);

const observationSchema = Type.Object(
  {
    observationId: Type.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' }),
    sourceReference: Type.String({ minLength: 1, maxLength: 256 }),
    sourceSnapshot: Type.String({ minLength: 1, maxLength: 2048 }),
    observedOutcome: Type.Union([Type.Literal('yes'), Type.Literal('no'), Type.Literal('ambiguous')]),
  },
  { additionalProperties: false },
);

type Action = 'provision' | 'observe' | 'finalize' | 'settle';
type Command =
  | Readonly<{ action: 'provision'; terms: Static<typeof termsSchema> }>
  | Readonly<{ action: 'observe'; observation: Static<typeof observationSchema>; sourceSha256: string }>
  | Readonly<{ action: 'finalize' | 'settle' }>;

async function readInput(): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for await (const chunk of Bun.stdin.stream()) {
      bytes += chunk.byteLength;
      if (bytes > maxInputBytes) return undefined;
      chunks.push(chunk);
    }
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
    const input = JSON.parse(json) as unknown;
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return undefined;
    if (
      Object.values(input).some((value) => typeof value === 'string' && (!value.isWellFormed() || value.includes('\0')))
    )
      return undefined;
    return input;
  } catch {
    return undefined;
  }
}

async function parseCommand(action: Action): Promise<Command | undefined> {
  if (action === 'finalize' || action === 'settle') return { action };
  const payload = await readInput();
  if (action === 'provision') return Value.Check(termsSchema, payload) ? { action, terms: payload } : undefined;
  if (!Value.Check(observationSchema, payload)) return undefined;
  const snapshot = Buffer.from(payload.sourceSnapshot, 'utf8');
  if (snapshot.byteLength > 2048) return undefined;
  return { action, observation: payload, sourceSha256: createHash('sha256').update(snapshot).digest('hex') };
}

function emit(result: object, status: number): void {
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = status;
}

function invalid(reason: string): void {
  emit({ kind: 'invalid', reason }, statuses.invalid);
}

async function main(args: readonly string[], env: NodeJS.ProcessEnv): Promise<void> {
  if (args.length === 1 && args[0] === '--help') return emit(usage, statuses.accepted);
  if (env.NODE_ENV !== 'development') return invalid('development_required');

  const [action, marketId] = args;
  if (
    args.length !== 2 ||
    marketId === undefined ||
    !isEconomyBookId(marketId) ||
    (action !== 'provision' && action !== 'observe' && action !== 'finalize' && action !== 'settle')
  )
    return invalid('arguments');

  const { DATABASE_URL: databaseUrl, KERNEL_ECONOMY_BOOK_ID: bookId, KERNEL_ECONOMY_NODE: node } = env;
  if (
    !databaseUrl?.trim() ||
    !bookId?.startsWith('test:') ||
    !isEconomyBookId(bookId) ||
    !node?.trim() ||
    node.length > 255
  )
    return invalid('configuration');

  const command = await parseCommand(action);
  if (!command) return invalid('input');

  // The root Bun invocation does not load the Kernel SQL loader.
  await import('reylo/register');
  const { createNativeEconomyPredictionOwner, readEconomyPredictionConfig } =
    await import('../src/composition/economy-prediction.ts');
  const prediction = readEconomyPredictionConfig(env);
  if (!prediction) return invalid('configuration');

  const pool = createPool(databaseUrl, { max: 1 });
  let result: PredictionResult<unknown>;
  try {
    const owner = createNativeEconomyPredictionOwner(pool, { ...prediction, bookId, node });
    switch (command.action) {
      case 'provision':
        result = await owner.provision({ ...command.terms, marketId });
        break;
      case 'observe':
        result = await owner.recordObservation({
          ...command.observation,
          marketId,
          sourceId: prediction.sourceId,
          sourceSha256: command.sourceSha256,
        });
        break;
      case 'finalize':
        result = await owner.finalize(marketId);
        break;
      case 'settle':
        result = await owner.settle(marketId);
        break;
    }
  } finally {
    await pool.end();
  }

  if (result.kind === 'ok') return emit(result, statuses.accepted);
  emit(result, result.kind === 'unavailable' ? statuses.unavailable : statuses.rejected);
}

if (import.meta.main) {
  await main(process.argv.slice(2), process.env).catch((error: unknown) => {
    if (error instanceof ConfigError) return invalid('configuration');
    emit({ kind: 'unavailable' }, statuses.unavailable);
  });
}
