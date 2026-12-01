import { ConfigError } from '../commerce/config.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import type { TestRewardProgramme } from '../economy/reward-programme/issue.ts';
import { routeOf } from '../route/route.ts';
import { firstPostSourceTime } from './first-post.ts';

export type FirstPostTrialConfig = Readonly<{
  accountId: string;
  startsAt: string;
  credit: TestRewardProgramme & { node: string };
}>;

const variable = 'KERNEL_FIRST_POST_TRIAL';
const fields = ['accountId', 'startsAt', 'programId', 'assetId', 'issuanceSource', 'amount'];

function programmeIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(value);
}

export function readFirstPostTrialConfig(
  env: Readonly<Record<string, string | undefined>>,
): FirstPostTrialConfig | undefined {
  const setting = env[variable];
  if (setting === undefined) return undefined;
  if (setting.length > 4096) throw new ConfigError(variable);

  let input: unknown;
  try {
    input = JSON.parse(setting);
  } catch {
    throw new ConfigError(variable);
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new ConfigError(variable);
  if (Object.keys(input).length !== fields.length || !fields.every((field) => Object.hasOwn(input, field)))
    throw new ConfigError(variable);

  const { accountId, startsAt, programId, assetId, issuanceSource, amount } = input as Record<string, unknown>;
  if (
    typeof accountId !== 'string' ||
    routeOf(accountId) === null ||
    typeof startsAt !== 'string' ||
    !programmeIdentifier(programId) ||
    !programmeIdentifier(assetId) ||
    !programmeIdentifier(issuanceSource) ||
    typeof amount !== 'string' ||
    !/^[1-9][0-9]{0,18}$/.test(amount) ||
    BigInt(amount) > 9_223_372_036_854_775_807n
  )
    throw new ConfigError(variable);

  let startTime: string;
  try {
    startTime = firstPostSourceTime(startsAt);
  } catch {
    throw new ConfigError(variable);
  }

  const bookId = env.KERNEL_ECONOMY_BOOK_ID;
  const node = env.KERNEL_ECONOMY_NODE;
  if (bookId === undefined || !bookId.startsWith('test:') || !isEconomyBookId(bookId))
    throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (node === undefined || !node.trim() || node.length > 255) throw new ConfigError('KERNEL_ECONOMY_NODE');

  return {
    accountId,
    startsAt: startTime,
    credit: { mode: 'test', bookId, node, programId, assetId, issuanceSource, amount },
  };
}
