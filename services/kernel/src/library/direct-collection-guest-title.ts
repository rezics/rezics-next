import type { StandardQueryV1 } from 'reylo';
import { correlateSql, sqlParameter } from '../database/pg-parameters.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import type { WorkDimensions } from './contract/index.ts';
import decision from './direct-collection-guest.sql';
import { cutCost } from './direct-collection-head.ts';
import { unavailable } from './direct-collection-proof.ts';
import head from './direct-collection-title-head.sql';
import { titleHeadCost, type TitleHead } from './direct-collection-title.ts';

type GuestInput = (typeof decision)['~reylo']['input'];
type GuestRow = NonNullable<Awaited<ReturnType<typeof decision.run>>> & { readTitle?: () => TitleHead };
export type GuestQuery = StandardQueryV1<GuestInput, GuestRow | null, 'postgres'> & { sql: string };
type Closing = { generation: string; basis: { digest: string }; verify(row: TitleHead): void };
export type Available = (axis: keyof WorkDimensions) => number;

export function guestDecisionCost() {
  return {
    decisionBytes: statementBytes(decision) + cutCost.bytes,
    decisionPoints: cutCost.nativePoints + 2,
    decisionRows: cutCost.nativeRows + 24,
  };
}

// Cache only static SQL. Every invocation gets its own values, deadline and decoder.
let openingSql: string | undefined;
let closingSql: string | undefined;

// Only the opener can skip the header. At close, recheck the original
// generation and basis even if the current parent disappeared or changed.
function pairedSql(closing: boolean) {
  const n = decision.params.length;
  const title = correlateSql(head, {
    route: sqlParameter(decision, 'route'),
    collection_id: sqlParameter(decision, 'collection_id'),
    owner_id: sqlParameter(decision, 'owner_id'),
    generation: closing ? '$' + (n + 2) : 'd.generation',
    basis: closing ? '$' + (n + 3) : "(d.basis->>'digest')",
    format: '$' + (n + 1),
  });
  const scalar = `(SELECT json_build_array(h.build,h.revision,h.installation,h.publication,h.lineage,h.stamp)
    FROM (${title}) h)`;
  const probe = closing
    ? scalar
    : `CASE WHEN d.matched AND d.opened AND d.eligible AND d.generation IS NOT NULL THEN ${scalar} END`;
  return `WITH paired AS MATERIALIZED (
    SELECT ${probe} AS title, d.* FROM (${decision.sql.trim().replace(/;$/, '')}) d
  ) SELECT clock_timestamp()::text, paired.* FROM paired`;
}

function decodeTitle(text: string | null): TitleHead {
  if (text === null) return null;
  const fields: unknown = JSON.parse(text);
  if (!Array.isArray(fields) || fields.length !== 6 || fields.some((v) => typeof v !== 'string')) unavailable();
  return head['~standard'].query.decode([fields]) ?? unavailable();
}

/** The opening lease is paid. At close the caller must still buy it. The
 * opening CASE can run only with a complete parent (one fence miss). */
export function pairGuestTitle(available: Available, format: string, closing?: Closing) {
  const { decisionBytes, decisionPoints, decisionRows } = guestDecisionCost();
  const points = decisionPoints + titleHeadCost.nativePoints;
  const rows = decisionRows + titleHeadCost.nativeRows;
  const misses = closing
    ? decisionPoints + titleHeadCost.emptySeeks
    : Math.max(decisionPoints, cutCost.emptySeeks + titleHeadCost.emptySeeks);
  if (
    typeof format !== 'string' ||
    !/^[0-9a-f]{64}$/.test(format) ||
    available('nativePoints') < points + Number(!!closing) ||
    available('nativeRows') < rows ||
    available('statements') < 1 ||
    available('emptySeeks') < misses ||
    available('bytes') < decisionBytes + titleHeadCost.bytes
  )
    return;

  const sql = closing ? (closingSql ??= pairedSql(true)) : (openingSql ??= pairedSql(false));
  // Both basis columns are capped at 4 KiB of jsonb text. Leave 2 KiB
  // for the fixed binds and 2 KiB for other guest scalars and framing.
  // Even a moved Global with no opening probe keeps its entire locator.
  if (statementBytes(sql) + 8192 > decisionBytes) return;
  const guest = decision['~standard'].query;
  const query: GuestQuery = {
    sql,
    '~standard': {
      version: 1,
      vendor: 'rezics',
      query: {
        dialect: 'postgres',
        text: sql,
        encode: (input) => [
          ...guest.encode(input),
          format,
          ...(closing ? [closing.generation, closing.basis.digest] : []),
        ],
        decode(rows) {
          if (rows.length !== 1) unavailable();
          const [checkedAt, title, ...parent] = rows[0]!;
          if (!checkedAt || title === undefined) unavailable();
          const observed = guest.decode([parent]) ?? unavailable();
          return { ...observed, checkedAt, readTitle: () => decodeTitle(title) };
        },
      },
    },
  };
  return {
    query,
    format,
    name: closing ? 'library_guest_title_close_v1' : 'library_guest_title_open_v1',
    points,
    rows,
    misses,
    closing,
  };
}
export type GuestTitlePair = NonNullable<ReturnType<typeof pairGuestTitle>>;
