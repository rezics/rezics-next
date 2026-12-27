import type { Pool } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { readActiveFencesInSnapshot, type SourceFenceTuple } from '../content/source-fences.ts';
import { jsonParameter } from '../database/json.ts';
import { routeOf } from '../route/route.ts';
import { LINK_KEYS_CHANGED } from './events.ts';
import { hiddenCandidateKeys, slotId, slotView } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { withReadTransaction } from './read.ts';
import { dateOrderKey, holderKeys } from './link-keys.ts';
import { readSubjectPageSourceOwners } from './subject-page-publication-store.ts';
import readHead from './link-date-head.sql';
import readPoints from './link-date-points.sql';
import advance from './link-date-advance.sql';

export const publicationDate = 'schema:datePublished';

async function dateInputs(tx: CommandTransaction, subject: string) {
  const view = await withPublicStatementReader(() => slotView(tx, subject, publicationDate));
  const facts = view.facts.filter((row) => {
    const statement = row.body as { rank?: string; value?: { type: string } };
    return row.operation === 'assert' && statement.rank !== 'deprecated' && statement.value?.type === 'value';
  });
  const candidates = facts.flatMap((row) => (row.statement_id ? [row.statement_id] : []));
  const owners = candidates.length
    ? await readSubjectPageSourceOwners(tx, { route: routeOf(subject)!, id: subject }, candidates)
    : new Map<string, { key: string }>();
  return { facts, owners };
}

/** Run in the same owner commit as the public transition or its first Source delivery. */
export async function advanceLinkDate(tx: CommandTransaction, subject: string, sourceKey?: string) {
  const key = { route: routeOf(subject)!, subject_id: subject };
  if (sourceKey !== undefined) {
    const { owners } = await dateInputs(tx, subject);
    if (![...owners.values()].some(({ key }) => key === sourceKey)) return [];
  }
  const head = await readHead.run(tx, key);
  if (!head?.revision) return [];
  if ((await advance.run(tx, key)) == null) throw new Error('Missing link date publication point');
  return (['holder', 'target'] as const).map((direction) => ({
    type: LINK_KEYS_CHANGED,
    subject,
    data: {
      subject,
      direction,
      cause: 'date',
      revision: head.revision,
      security_revision: Number(head.security),
      cursor: [],
    },
  }));
}

/** Never carry a withdrawn date in the change event. Read the public slot,
 * retained imported owners, live fences and sort clock on the same snapshot. */
export function readLinkDate(pool: Pool, subject: string) {
  return withReadTransaction(pool, async (client) => {
    const head = await readHead.run(client, { route: routeOf(subject)!, subject_id: subject });
    // A purged owner can still have delayed proposals. No data survives in their key.
    if (!head?.revision) return { version: '-1', revision: 0, type: '', date: '1' };
    const { facts, owners } = await dateInputs(client, subject);
    const keys = [...new Set([...owners.values()].map(({ key }) => key))];
    const hidden = new Set<string>();
    if (keys.length) {
      const tuples = keys.map((key): SourceFenceTuple => {
        const [route, source, external_id, field_group] = JSON.parse(key);
        return { route, source, external_id, field_group };
      });
      for (let offset = 0; offset < tuples.length; offset += 100) {
        const fences = await readActiveFencesInSnapshot(client, tuples.slice(offset, offset + 100));
        for (const [i, fence] of fences.entries()) if (fence.takenDown) hidden.add(keys[offset + i]!);
      }
    }
    const disclosed = facts.filter((row) => {
      const source = row.statement_id && owners.get(row.statement_id);
      return !source || !hidden.has(source.key);
    });
    return {
      version: head.version!,
      revision: head.revision,
      type: head.type,
      date: head.visibility === 'visible' ? holderKeys(disclosed, head.type).date : '1',
    };
  });
}

/** Resolve only this receiving page. Every exception rereads its entire proof,
 * including the clock, after releasing the common snapshot. */
export async function readLinkDates(pool: Pool, subjects: readonly string[]) {
  const dates = new Map<string, Awaited<ReturnType<typeof readLinkDate>>>();
  if (!subjects.length) return dates;
  const unique = new Set(subjects);
  if (unique.size > 200) throw new RangeError('A date page accepts at most 200 endpoints');
  const points = [...unique].map((subject, idx) => ({
    idx,
    route: routeOf(subject)!,
    subject_id: subject,
    slot_id: slotId(subject, publicationDate),
  }));
  await withReadTransaction(pool, async (client) => {
    const rows = await readPoints.run(client, { points: jsonParameter(points), property: publicationDate });
    const candidates = rows.flatMap(({ idx, candidate_id }) => {
      if (!candidate_id) return [];
      const { route, subject_id } = points[idx]!;
      return [{ route, subject_id, candidate_id }];
    });
    const hidden = await withPublicStatementReader(() => hiddenCandidateKeys(client, candidates));
    for (const row of rows) {
      if (!row.type || !row.revision || row.version == null) continue;
      const subject = points[row.idx]!.subject_id;
      const disclosed = row.candidate_id && !hidden.has(`${subject}\n${row.candidate_id}`);
      dates.set(subject, {
        type: row.type,
        revision: row.revision,
        version: row.version,
        date: disclosed ? dateOrderKey({ time: row.published_time }) : '1',
      });
    }
  });
  for (const { subject_id } of points) {
    if (!dates.has(subject_id)) dates.set(subject_id, await readLinkDate(pool, subject_id));
  }
  return dates;
}

/** Installation can race a previous walk past this address. Each committed positive
 * date copy owes one exact recheck. No key value, selection or permission travels. */
export type DateCopy = {
  holder: string;
  target: string | null;
  statement: string;
  property: string;
  filter: string;
  context: string;
  suppressed: boolean;
};

export function installedDate(
  copy: DateCopy,
  side: 'inbound' | 'outbound',
  revision: number,
  security: number,
) {
  const subject = side === 'inbound' ? copy.target! : copy.holder;
  return {
    type: LINK_KEYS_CHANGED,
    subject,
    data: {
      subject,
      direction: side === 'inbound' ? 'holder' : 'target',
      cause: 'date',
      installed: copy,
      revision,
      security_revision: security,
      cursor: [],
    },
  };
}
