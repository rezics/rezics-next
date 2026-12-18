import { appendSql } from '../database/pg-parameters.ts';
import type { CommandTransaction } from './command.ts';
import readReceipt from './read-receipt.sql';

/** The registered owner contributes fixed SQL and encoded parameters. The
 * executor owns the receipt lookup and the guard on the volatile allocation.
 * The following enrollment is limited to this transaction's own allocation.
 */
type Opening = Readonly<{
  sql: string;
  values: readonly unknown[];
  enroll(): Promise<boolean>;
  accept(json: string): void;
}>;
type Plan = (tx: CommandTransaction, storageKey: string) => Opening | undefined;
const plans = new WeakMap<object, Plan>();
export function bindSubjectOpening(body: object, plan: Plan) {
  plans.set(body, plan);
}

export function hasSubjectOpening(body: object) {
  return plans.has(body);
}

export function subjectOpening(body: object, tx: CommandTransaction, storageKey: string) {
  return plans.get(body)?.(tx, storageKey);
}

export async function openAfterReceiptLookup(
  tx: CommandTransaction,
  input: (typeof readReceipt)['~reylo']['input'],
  opening: Opening,
) {
  const receipt = readReceipt['~standard'].query;
  const values: unknown[] = [...receipt.encode(input)];
  const allocate = appendSql(values, opening.sql, opening.values);
  const [response, enrollment] = await Promise.allSettled([
    tx.query<(string | null)[]>({
      name: 'core_open_subject_v1',
      text: `WITH replay AS MATERIALIZED (${readReceipt.sql.trim().replace(/;$/, '')})
        SELECT existing::integer, CASE WHEN NOT existing THEN (${allocate}) END, replay.*
        FROM (SELECT EXISTS (SELECT FROM replay) AS existing) guard LEFT JOIN replay ON true`,
      values,
      rowMode: 'array',
      types: { getTypeParser: () => (value: string) => value },
    }),
    opening.enroll(),
  ]);
  if (response.status === 'rejected') throw response.reason;
  if (enrollment.status === 'rejected') throw enrollment.reason;
  const rows = response.value.rows;
  if (rows.length !== 1) throw new TypeError('Missing Subject receipt observation');
  const [present, original, ...stored] = rows[0]!;
  if (present === '1' && original === null && !enrollment.value) {
    const replay = receipt.decode([stored]);
    if (!replay) throw new TypeError('Missing existing Subject receipt');
    return replay;
  }
  if (present !== '0' || original === undefined) throw new TypeError('Invalid Subject receipt observation');
  if (original !== null) opening.accept(original);
  if ((original !== null) !== enrollment.value) throw new TypeError('Invalid Subject receipt allocation');
  return null;
}
