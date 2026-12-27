import { readingDay } from '@rezics/operations/resource';
import * as v from 'valibot';
import { readGuideCalendar, readGuideDeadline } from './guide-start-query';

export const planLimit = 12;
const day = v.pipe(v.string(), v.check(readingDay));
const id = v.pipe(v.string(), v.uuid());
export const deadlineSchema = v.strictObject({
  id,
  day,
  title: v.pipe(v.string(), v.maxLength(4096)),
  chapter: v.pipe(v.string(), v.maxLength(1000)),
});
const snapshot = v.strictObject({
  entries: v.pipe(v.array(deadlineSchema), v.minLength(1), v.maxLength(planLimit)),
  from: day,
  through: v.nullable(day),
  visible: v.pipe(v.array(id), v.maxLength(100)),
});

export type Deadline = v.InferOutput<typeof deadlineSchema>;
export type SavedPlan = v.InferOutput<typeof snapshot>;

function key(collectionId: string) {
  return 'rezics:reading-plan:' + collectionId;
}

export function savedPlan(collectionId: string) {
  try {
    const raw = localStorage.getItem(key(collectionId));
    if (!raw || raw.length > 200_000) return;
    const plan = v.parse(snapshot, JSON.parse(raw));
    if (new Set(plan.entries.map((row) => row.id)).size === plan.entries.length) return plan;
  } catch {
    // Local memory is optional. The public agenda and file still work.
  }
}

export function storePlan(collectionId: string, plan: SavedPlan | null) {
  try {
    if (plan) localStorage.setItem(key(collectionId), JSON.stringify(v.parse(snapshot, plan)));
    else localStorage.removeItem(key(collectionId));
    return true;
  } catch {
    return false;
  }
}

export async function checkPlan(
  collectionId: string,
  choices: Deadline[],
  previous: SavedPlan | undefined,
  signal: AbortSignal,
) {
  const days = choices.map(({ day }) => day).sort();
  const from = days[0]!;
  const page = await readGuideCalendar({
    data: { collectionId, readingFrom: from, cursor: null, review: true },
    signal,
  });
  if (page.kind !== 'ready') throw new Error('Reading window unavailable');
  const current = new Map(page.rows.map((row) => [row.id, row]));
  // A sparse page, a changed date or a continuation never proves removal.
  const outside = choices.filter(({ id }) => !current.has(id));
  for (let i = 0; i < outside.length; i += 3) {
    signal.throwIfAborted();
    await Promise.all(
      outside.slice(i, i + 3).map(async ({ id }) => {
        const row = await readGuideDeadline({ data: { collectionId, memberId: id }, signal });
        if (row) current.set(id, row);
      }),
    );
  }
  const entries = choices.flatMap(({ id }) => current.get(id) ?? []).sort((a, b) => a.day.localeCompare(b.day));
  const missing = choices.filter(({ id }) => !current.has(id));
  // A continuation can split a day. Only compare days fully covered by the previous read.
  const last = page.rows.at(-1)?.day;
  const until = entries.at(-1)?.day;
  const partial =
    !!page.next && (!last || !until || last <= until || (!!previous?.through && last <= previous.through));
  const through = partial ? (page.rows.findLast(({ day }) => day !== last)?.day ?? null) : (until ?? null);
  const visible = page.rows.filter((row) => through && row.day <= through).map(({ id }) => id);
  const known = new Set([
    ...(previous?.visible ?? []),
    ...choices.map(({ id }) => id),
    ...(previous?.entries.map(({ id }) => id) ?? []),
  ]);
  const additions = page.rows.filter(
    ({ id, day }) => previous?.through && previous.from <= day && day <= previous.through && !known.has(id),
  );
  return {
    plan: { entries, from, through, visible },
    missing,
    additions,
    partial: partial || (!!previous && (!previous.through || previous.through < previous.entries.at(-1)!.day)),
    window: page.rows,
  };
}

export type Review = Awaited<ReturnType<typeof checkPlan>>;
