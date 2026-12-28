import { randomInt, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../../database/pool.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { lockShopAccount } from '../asset-shop.ts';
import { shopChunkBytes } from '../asset-shop-contract.ts';
import { fingerprint } from '../asset-shop-model.ts';
import clock from '../work-clock.sql';
import type { GiveawayPage, GiveawayPort, GiveawayRequest, Approval } from './contract.ts';
import type { loadGiveawayStock } from './stock.ts';
import page from './page.sql';
import lock from './lock.sql';
import record from './command.sql';
import replay from './replay.sql';
import publish from './publish.sql';
import enter from './enter.sql';
import withdraw from './withdraw.sql';
import move from './move.sql';
import decrement from './decrement.sql';
import draw from './draw.sql';
import claim from './claim.sql';
import download from './download.sql';

function conflict(): never {
  throw new ProblemError('conflict');
}
function absent(): never {
  throw new ProblemError('not_found');
}
const iso = (value: string) => new Date(value).toISOString();
const validInstant = (value: string) => Number.isFinite(Date.parse(value)) && iso(value) === value;

// Floyd's sample without replacement. Slots are dense even after withdrawals.
// Only the selected slots cross the database boundary, never the directory of entrants.
function sample(entries: number, copies: number) {
  const selected = new Set<number>();
  for (let n = entries - Math.min(entries, copies) + 1; n <= entries; n++) {
    const candidate = randomInt(1, n + 1);
    selected.add(selected.has(candidate) ? n : candidate);
  }
  return [...selected];
}

export function createGiveaways(
  pool: Pool,
  { bookId: book, node }: { bookId: string; node: string },
  stock: ReturnType<typeof loadGiveawayStock>,
): GiveawayPort {
  if (!book.startsWith('test:')) throw new Error('A test book is required.');
  const portfolio = [...stock.values()].map(({ approval }) => approval);
  const version = fingerprint([book, portfolio]);
  const approved = (approval: Approval) => fingerprint([book, approval]);
  async function transact<T>(
    request: GiveawayRequest,
    host: boolean,
    otherHost: string | undefined,
    work: (tx: PoolClient) => Promise<T>,
  ) {
    if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test')
      throw new ProblemError('platform_closed');
    const { accountId, deadline } = request;
    return withBoundedCommandConnection(pool, deadline, async (tx) => {
      await tx.query('BEGIN');
      try {
        await lockShopAccount(tx, node, accountId, host, otherHost);
        const value = await work(tx);
        await tx.query('COMMIT');
        return value;
      } catch (error) {
        await tx.query('ROLLBACK').catch(() => {});
        throw error;
      }
    });
  }
  return {
    async page(request, host, after) {
      const { accountId: reader } = request;
      const list = host ? portfolio.filter((item) => item.hostId === reader) : portfolio;
      const cursor = (index: number) => fingerprint([version, reader, host, index]);
      const start = after === undefined ? 0 : list.findIndex((_, i) => i > 0 && i % 8 === 0 && cursor(i) === after);
      if (start < 0) throw new ProblemError('invalid_request');
      const candidates = list.slice(start, start + 8);
      const next = start + 8 < list.length ? cursor(start + 8) : null;
      const rows = await transact(request, host, undefined, (tx) =>
        page.run(tx, { book, reader, ids: candidates.map((item) => item.id) }),
      );
      const visible = candidates.filter((item) => {
        const current = rows.find((row) => row.id === item.id);
        return current ? current.approval === approved(item) : host;
      });
      const titles = await request.books([...new Set(visible.map((item) => item.subjectId))]);
      const items: GiveawayPage['items'] = [];
      for (const item of visible) {
        const { hostId, limit, terms, ...listing } = item;
        const title = titles.get(item.subjectId);
        if (!title) continue;
        const row = rows.find((row) => row.id === item.id);
        const own = reader === hostId;
        const now = row ? Date.parse(row.observed) : 0;
        items.push({
          ...listing,
          own,
          title,
          review: row?.review ?? approved(item),
          allocation: host && !row ? { limit, terms } : null,
          publication: row
            ? {
                state: row.drawnAt
                  ? 'drawn'
                  : now < Date.parse(row.startsAt)
                    ? 'scheduled'
                    : now < Date.parse(row.endsAt)
                      ? 'open'
                      : 'closed',
                startsAt: iso(row.startsAt),
                endsAt: iso(row.endsAt),
                terms: row.terms,
                copies: row.copies,
                entries: row.entries,
                drawnAt: row.drawnAt ? iso(row.drawnAt) : null,
                winners: row.winners.map((ticket) => {
                  if (!ticket) throw new ProblemError('dependency_unavailable');
                  return ticket;
                }),
                claimed: row.claimed,
                ticket: row.ticket,
                claimedAt: row.claimedAt ? iso(row.claimedAt) : null,
              }
            : null,
        });
      }
      return { items, next };
    },
    async commit(request, key, command) {
      const { id, kind, review } = command;
      const { accountId: reader } = request;
      const host = kind === 'publish' || kind === 'draw';
      const item = stock.get(id)?.approval;
      if (!key || key.length > 255 || command.confirm !== true) throw new ProblemError('invalid_request');
      // An existing ticket can still be withdrawn while its Book or issuer is unavailable.
      if (kind !== 'withdraw') {
        if (!item || host !== (item.hostId === reader)) absent();
        if (!(await request.books([item.subjectId])).has(item.subjectId)) absent();
      }
      const otherHost = host || kind === 'withdraw' ? undefined : item!.hostId;
      return transact(request, host, otherHost, async (tx) => {
        const operation = { book, account: reader, key };
        const intent = fingerprint([command, kind === 'withdraw' ? null : approved(item!)]);
        const receipt = { kind, id };
        const applied = await tx.query(record.sql, nativeQueryValues(record, { ...operation, intent }));
        if (!applied.rowCount) {
          const prior = await replay.run(tx, operation);
          if (prior?.intent !== intent) throw new ProblemError('idempotency_conflict');
          return receipt;
        }
        const target = { book, id };
        if (command.kind === 'publish') {
          const { startsAt: starts, endsAt: ends, terms, copies } = command;
          if (!validInstant(starts) || !validInstant(ends) || ends <= starts || !Number.isInteger(copies) || copies < 1)
            throw new ProblemError('invalid_request');
          if (approved(item!) !== review || !item!.terms.includes(terms) || copies > item!.limit) conflict();
          const values = { ...target, approval: review, review: fingerprint(command), terms, copies, starts, ends };
          if (!(await tx.query(publish.sql, nativeQueryValues(publish, values))).rowCount) conflict();
          return receipt;
        }
        const row = await lock.run(tx, target);
        if (!row || row.review !== review || (kind !== 'withdraw' && row.approval !== approved(item!))) conflict();
        // Use the server clock after the giveaway lock. A waiter cannot enter across closing time.
        const observed = await clock.run(tx);
        if (!observed) throw new ProblemError('dependency_unavailable');
        const now = Date.parse(observed.observedAt);
        if (command.kind === 'draw') {
          if (row.drawnAt || now < Date.parse(row.endsAt)) conflict();
          await draw.run(tx, { ...target, slots: sample(row.entries, row.copies) });
        } else if (command.kind === 'claim') {
          if (!row.drawnAt) conflict();
          const values = { ...target, reader, ticket: command.ticket };
          if (!(await tx.query(claim.sql, nativeQueryValues(claim, values))).rowCount) conflict();
        } else {
          if (row.drawnAt || now < Date.parse(row.startsAt) || now >= Date.parse(row.endsAt)) conflict();
          if (command.kind === 'enter') {
            if (row.entries === 2147483647) conflict();
            const values = { ...target, reader, ticket: randomUUID(), slot: row.entries + 1 };
            if (!(await tx.query(enter.sql, nativeQueryValues(enter, values))).rowCount) conflict();
          } else {
            const values = { ...target, reader, ticket: command.ticket };
            const [removed] = (await tx.query<{ slot: number }>(withdraw.sql, nativeQueryValues(withdraw, values)))
              .rows;
            if (!removed) conflict();
            if (removed.slot !== row.entries) await move.run(tx, { ...target, last: row.entries, hole: removed.slot });
            await decrement.run(tx, target);
          }
        }
        return receipt;
      });
    },
    async download(request, { id, review, offset }) {
      const record = stock.get(id);
      if (!record) absent();
      const { approval, bytes } = record;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset >= bytes.size || offset % shopChunkBytes)
        throw new ProblemError('invalid_request');
      if (!(await request.books([approval.subjectId])).has(approval.subjectId)) absent();
      return transact(request, false, approval.hostId, async (tx) => {
        const proof = await download.run(tx, {
          book,
          id,
          reader: request.accountId,
          approval: approved(approval),
          review,
        });
        if (!proof) absent();
        const data = await bytes.read(offset).catch(() => {
          throw new ProblemError('dependency_unavailable');
        });
        return { offset, size: bytes.size, sha256: approval.file.sha256, data: data.toString('base64') };
      });
    },
  };
}
