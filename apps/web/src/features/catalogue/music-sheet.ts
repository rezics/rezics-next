import { useLayoutEffect, useState } from 'react';
import * as v from 'valibot';
import type { WorkConnectionsProps } from '../pages/semantic-render-port';
import { isRecord, spoilerLevel } from '../pages/shared';
import type { ConnectionRead } from '../pages/subject-connections-window';
import { connectionWindowFragment } from '../pages/subject-visit-navigation';
import { musicUsed, sceneUses } from './music-scenes';
import { recordingType } from './recording-reader/model';
import { workOccurrences, type WorkOccurrence } from './work-connection-model';

export const sheetLimit = 6;
const id = v.pipe(v.string(), v.uuid());
const locator = v.strictObject({
  holder: id,
  statement: id,
  target: id,
  inbound: v.boolean(),
  reading: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
  page: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
});
const sheet = v.pipe(v.array(locator), v.maxLength(sheetLimit));
export type CuePoint = v.InferOutput<typeof locator>;
export type CueScope = Pick<WorkConnectionsProps, 'context' | 'realm' | 'digest' | 'locale' | 'spoiler'> & {
  viewer?: string | undefined;
};
export type Credit = {
  row: WorkOccurrence;
  source: { id: string; type: string; label: string };
  reading: string;
};

export function cueKey(cue: CuePoint) {
  return cue.holder + cue.statement;
}

export function cueFragment(cue: CuePoint) {
  return connectionWindowFragment({
    stream: cue.inbound ? sceneUses : musicUsed,
    reading: cue.reading,
    holder: cue.holder,
    focus: cue.statement,
    ...(cue.cursor && { history: [{ cursor: cue.cursor, reading: cue.reading, page: cue.page }], index: 0 }),
    ...(cue.cursor && { cursor: cue.cursor }),
  }).replace('#connections?', '#work-parts?');
}

// Only deliberate picks persist for this tab. Never store labels, evidence, spoiler grants or account credentials.
export function useCueSheet({ viewer, context, realm, locale, digest }: CueScope, active: boolean) {
  const key = 'rezics:music-cues:' + JSON.stringify([viewer, context, realm, locale, digest]);
  const [points, setPoints] = useState<CuePoint[]>([]);
  const [blocked, setBlocked] = useState(false);
  useLayoutEffect(() => {
    if (!active) return;
    try {
      const raw = sessionStorage.getItem(key);
      const saved = raw && raw.length <= 110000 ? v.safeParse(sheet, JSON.parse(raw)) : undefined;
      if (saved?.success && new Set(saved.output.map(cueKey)).size === saved.output.length)
        setPoints(saved.output.filter((point) => cueFragment(point) !== '#connections'));
    } catch {
      setBlocked(true);
    }
  }, [key, active]);

  function save(next: CuePoint[]) {
    try {
      if (next.length) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
      setPoints(next);
      setBlocked(false);
    } catch {
      setBlocked(true);
    }
  }
  return {
    points,
    blocked,
    remove: (point: CuePoint) => save(points.filter((p) => p !== point)),
    update: (point: CuePoint, reading: string) => save(points.map((p) => (p === point ? { ...p, reading } : p))),
    keep: (point: CuePoint) => {
      if (
        points.length < sheetLimit &&
        !points.some((p) => cueKey(point) === cueKey(p)) &&
        v.is(locator, point) &&
        cueFragment(point) !== '#connections'
      )
        save([...points, point]);
    },
  };
}

// One current read per distinct saved window. A cursor is never transferred to the other end of a credit.
export async function reviewCues(points: CuePoint[], scope: CueScope, read: ConnectionRead, signal: AbortSignal) {
  const { locale, context, realm, viewer, digest, spoiler = 0 } = scope;
  const windows = new Map<string, CuePoint[]>();
  for (const point of points) {
    const key = JSON.stringify([point.inbound, point.inbound ? point.target : point.holder, point.cursor]);
    const group = windows.get(key) ?? [];
    group.push(point);
    windows.set(key, group);
  }
  const credits = new Map<string, Credit>();
  for (const group of windows.values()) {
    if (signal.aborted) break;
    const { inbound, target, holder, cursor } = group[0]!;
    const id = inbound ? target : holder;
    const stream = inbound ? sceneUses : musicUsed;
    const visit = await read(
      {
        id,
        locale,
        context,
        realm,
        viewer,
        release: digest,
        only: 'relations',
        selection: { relations: { stream, ...(cursor && { cursor }) } },
      },
      signal,
    ).catch(() => undefined);
    if (
      !visit?.ok ||
      visit.id !== id ||
      (digest && visit.release !== digest) ||
      !visit.source ||
      (inbound && visit.source.type !== recordingType)
    )
      continue;
    const current = visit.sections.relations;
    if (!current?.section.ok || current.stream.key !== stream || !current.reading) continue;
    const { freshness } = current.section.body;
    if (isRecord(freshness) && freshness.caught_up === false) continue;
    const rows = workOccurrences(id, current);
    for (const point of group) {
      const row = rows?.find(
        (r) =>
          r.holder === point.holder &&
          r.statement.id === point.statement &&
          r.id === (inbound ? point.holder : point.target),
      );
      if (row && spoilerLevel(row.statement) <= spoiler)
        credits.set(cueKey(point), { row, source: { id, ...visit.source }, reading: current.reading });
    }
  }
  return credits;
}
