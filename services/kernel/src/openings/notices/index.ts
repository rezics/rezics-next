import { OPENING_REQUEST_LIMIT, type OpeningNotice, type OpeningPage, type OpeningReceipt } from '@rezics/openings';
import { jsonArrayParameter } from '../../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../../database/native-source-query.ts';
import type { AccessClient } from '../../request/access.ts';
import { newId } from '../../route/route.ts';
import { activeAccounts, conflict, type Participant, type Venue } from '../store.ts';
import clearSql from './clear-prompt.sql';
import closeSql from './close-prompts.sql';
import deliverSql from './deliver.sql';
import pageSql from './page.sql';
import recipientsSql from './recipients.sql';
import seenSql from './seen.sql';

type Kind = OpeningNotice['kind'];
type Delivery = { account_id: string; kind: Kind };
type Notice = {
  notice_id: string;
  venue_id: string;
  round_id: string;
  kind: Kind;
  created_at: number;
  owner_id: string | null;
  title: string | null;
  venue: string | null;
  deadline: number | null;
  admitted: boolean | null;
};

export async function readNotices(
  db: AccessClient,
  account_id: string,
  after: string,
  next: (id: string) => string,
  now: number,
): Promise<OpeningPage> {
  const { rows } = await db.query<Notice>(pageSql.sql, nativeQueryValues(pageSql, { account_id, after }));
  const selected = rows.slice(0, 20);
  const owners = await activeAccounts(
    db,
    selected.map((row) => row.owner_id),
  );
  const notices: OpeningNotice[] = [];
  for (const row of selected) {
    const { owner_id, title, venue, deadline, kind } = row;
    if (!row.admitted || !owner_id || !owners.has(owner_id) || !title || !venue) continue;
    if ((kind === 'poll' || kind === 'confirm') && (deadline === null || deadline <= now)) continue;
    notices.push({
      noticeId: row.notice_id,
      id: row.venue_id,
      roundId: row.round_id,
      kind,
      title,
      venue,
      createdAt: row.created_at,
      ...(deadline !== null ? { deadline } : {}),
    });
  }
  return { items: [], notices, nextCursor: rows.length > 20 ? next(rows[19]!.notice_id) : null };
}

export async function seeNotice(
  db: AccessClient,
  head: Venue,
  account_id: string,
  notice_id: string,
): Promise<OpeningReceipt> {
  const { id, version } = head;
  const result = await db.query(seenSql.sql, nativeQueryValues(seenSql, { id, account_id, notice_id }));
  if (result.rowCount !== 1) conflict();
  return { id, version };
}

function slot(kind: Kind) {
  if (kind === 'ready') return 'host';
  if (kind === 'poll' || kind === 'confirm' || kind === 'released') return 'participant';
  return 'booking';
}

async function deliver(db: AccessClient, head: Venue, round_id: string, updates: Delivery[], now: number) {
  if (!updates.length) return;
  if (updates.length > OPENING_REQUEST_LIMIT) throw new Error('Opening notice bound exceeded');
  await nativeSourceQuery(db, deliverSql, {
    id: head.id,
    host_id: head.owner_id,
    round_id,
    now: BigInt(now),
    changes: jsonArrayParameter(
      updates.map(({ account_id, kind }) => ({
        account_id,
        slot: slot(kind),
        notice_id: newId(0),
        kind,
      })),
    ),
  });
}

export async function clearPrompt(db: AccessClient, id: string, account_id: string) {
  await nativeSourceQuery(db, clearSql, { id, account_id });
}

// A late request joins a poll independently. Only the host's transition
// to a concrete offer closes the other outstanding availability prompts.
export async function notifyPrompt(db: AccessClient, head: Venue, accounts: readonly string[], now: number) {
  const { roundId, windowId, deadline } = head.current_round!;
  if (windowId) await nativeSourceQuery(db, closeSql, { id: head.id, round_id: roundId });
  if (deadline <= now) return;
  const kind = windowId ? 'confirm' : 'poll';
  await deliver(
    db,
    head,
    roundId,
    accounts.map((account_id) => ({ account_id, kind })),
    now,
  );
}

export async function notifyReady(db: AccessClient, head: Venue, now: number) {
  await deliver(db, head, head.current_round!.roundId, [{ account_id: head.owner_id, kind: 'ready' }], now);
}

export async function notifySettlement(db: AccessClient, head: Venue, changed: readonly Participant[], now: number) {
  const { roundId } = head.current_round!;
  await nativeSourceQuery(db, closeSql, { id: head.id, round_id: roundId });
  const updates = changed.map<Delivery>((row) => ({
    account_id: row.account_id,
    kind: row.booking === roundId ? 'booked' : 'released',
  }));
  await deliver(db, head, roundId, updates, now);
}

export async function notifyResolution(
  db: AccessClient,
  head: Venue,
  roundId: string,
  kind: 'cancelled' | 'fulfilled',
  now: number,
) {
  // The recipient may already have dismissed the booking. Resolve from
  // the original seats even when fulfillment just cleared the request.
  const { rows } = await db.query<{ account_id: string }>(
    recipientsSql.sql,
    nativeQueryValues(recipientsSql, { id: head.id, round_id: roundId }),
  );
  await deliver(
    db,
    head,
    roundId,
    rows.map(({ account_id }) => ({ account_id, kind })),
    now,
  );
}
