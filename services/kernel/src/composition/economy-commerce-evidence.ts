import type { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../access/index.ts';
import {
  isCommerceTestMoney,
  readCreatorFinancialSource,
  type CommerceTestMoney,
} from '../commerce/financial-evidence.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import { readMinorUnits } from '../economy/settlement/posting.ts';
import {
  postApprovedCreatorAccrual,
  registerCommerceEvidence,
  type TestCreatorAccrualApproval,
  type TestCreatorAccrualResult,
} from '../economy/storage/commerce-evidence.ts';
import { routeOf } from '../route/route.ts';
import { createNativeEconomyDatabase } from './economy.ts';

/** Internal evidence intake. The caller names a prior Commerce fact and supplies no economics. */
export function createNativeEconomyCommerceEvidence(
  pool: Pool,
  config: CommerceTestMoney & Readonly<{ bookId: string }>,
) {
  const environment = process.env.NODE_ENV;
  if (
    (environment !== 'development' && environment !== 'test') ||
    !isEconomyBookId(config.bookId) ||
    !isCommerceTestMoney(config)
  )
    throw new TypeError('Invalid Economy Commerce test evidence bindings');

  const { bookId, namespace, currency, mode } = config;
  const binding = { namespace, currency, mode, unit: Object.freeze({ ...config.unit }) };
  return {
    async register(input: Readonly<{ orderId: string; movementId: string; deadline: number }>) {
      const database = createNativeEconomyDatabase(pool, input.deadline);
      const result = await database.read(async (client) => ({
        kind: 'ok',
        value: await readCreatorFinancialSource(client, binding, input),
      }));
      if (result.kind !== 'ok') return result;
      const source = result.value;
      if (source.kind !== 'ok') return source;
      return registerCommerceEvidence(database, bookId, namespace, source.value);
    },
  };
}

type TestCreatorAccrualConfig = CommerceTestMoney &
  Readonly<{ bookId: string; node: string; assetId: string; approval: TestCreatorAccrualApproval }>;

/** Trusted test owner configures one named, already approved accrual component. */
export function createNativeEconomyCreatorAccrual(pool: Pool, config: TestCreatorAccrualConfig) {
  const { bookId, node, assetId, namespace, currency } = config;
  const approval = { ...config.approval };
  const unit = { ...config.unit };
  const amount = readMinorUnits(approval.units);
  const environment = process.env.NODE_ENV;
  if (
    (environment !== 'development' && environment !== 'test') ||
    !isCommerceTestMoney(config) ||
    !bookId.startsWith('test:') ||
    !isEconomyBookId(bookId) ||
    !isEconomyBookId(assetId) ||
    !node.trim() ||
    node.length > 255 ||
    routeOf(approval.creatorId) === null ||
    routeOf(approval.orderId) === null ||
    !/^txn_[A-Za-z0-9]{1,250}$/.test(approval.movementId) ||
    !/^[0-9a-f]{64}$/.test(approval.economicDigest) ||
    !/^[\x20-\x7e]{1,255}$/.test(approval.expenseReference) ||
    amount === null ||
    amount === 0n
  )
    throw new TypeError('Invalid Economy Commerce test accrual bindings');

  return {
    async accrue({ deadline }: Readonly<{ deadline: number }>): Promise<TestCreatorAccrualResult> {
      const database = createNativeEconomyDatabase(pool, deadline);
      const result = await database.transaction<TestCreatorAccrualResult>(async (tx) => {
        const admission = await lockNativeEconomyAdmission(tx, { node, accountId: approval.creatorId });
        if (admission !== 'allowed')
          return { kind: 'ok', value: { kind: admission === 'unavailable' ? 'unavailable' : 'not_admitted' } };
        const value = await postApprovedCreatorAccrual(tx, { bookId, assetId, namespace, currency, unit, approval });
        return { kind: 'ok', value };
      });
      return result.kind === 'ok' ? result.value : result;
    },
  };
}
