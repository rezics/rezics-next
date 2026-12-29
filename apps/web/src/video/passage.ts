import { isVideoReference, videoTime, type VideoReference } from '@rezics/document/snapshot';
import type { VideoSource } from '@rezics/definitions/video';
import type { WatchChoice } from './resolve';

export const videoTypes: readonly string[] = ['rezics:VideoWork', 'schema:Movie', 'schema:Episode'];
export function videoSource(type: string) {
  return videoTypes.includes(type);
}

/** A blank start selects the whole cut. Parse up to three decimals without rounding a floating point time. */
export function parseVideoTime(input: string): number | null {
  const match = /^(?:(?:(\d{1,10}):)?(\d{1,2}):)?(\d{1,13})(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!match) return null;
  const [, h, m, s, fraction] = match;
  if (m !== undefined && (Number(m) >= 60 || s!.length > 2 || Number(s) >= 60)) return null;
  const seconds = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s);
  const ms = seconds * 1000 + Number((fraction ?? '').padEnd(3, '0'));
  return Number.isSafeInteger(ms) ? ms : null;
}

export type Passage = {
  timelineId?: string;
  sourceId?: string;
  packageRevisionId?: string;
  exact: boolean;
  start: string;
  end: string;
  durationMs?: number;
  label?: string;
  externalTiming?: 'whole' | 'approximate';
};

export function savedPassage(reference: VideoReference): Passage | undefined {
  if (!reference.timelineId && !reference.sourceId) return;
  return {
    ...(reference.timelineId && { timelineId: reference.timelineId }),
    ...(reference.sourceId && { sourceId: reference.sourceId }),
    ...(reference.packageRevisionId && { packageRevisionId: reference.packageRevisionId }),
    exact: !!reference.packageRevisionId,
    start: reference.startMs === undefined ? '' : videoTime(reference.startMs),
    end: reference.endMs === undefined ? '' : videoTime(reference.endMs),
  };
}

export function selectedPassage(
  { timelineId, publicationId, packageRevisionId, durationMs, label }: VideoSource,
  fixed = false,
): Passage {
  return {
    timelineId,
    ...(fixed && { sourceId: publicationId }),
    packageRevisionId,
    durationMs,
    label,
    exact: false,
    start: '',
    end: '',
  };
}

/** An unpinned cut prefers a seekable destination. A fixed source keeps its own evidence, even without a cut. */
export function externalPassages(choices: readonly WatchChoice[], fixed = false): Passage[] {
  const cuts = new Map<string, Passage>();
  for (const { source, statement, timelineId, edition } of choices) {
    const key = fixed ? statement : timelineId;
    if (!key) continue;
    const existing = cuts.get(key);
    const wholeCutOnly = source.provider === 'external';
    if (existing && (existing.externalTiming === 'approximate' || wholeCutOnly)) continue;
    const provider = wholeCutOnly ? new URL(source.href).hostname : 'YouTube';
    cuts.set(key, {
      ...(timelineId && { timelineId }),
      ...(fixed && { sourceId: statement }),
      label: [provider, edition].filter(Boolean).join(' · '),
      externalTiming: wholeCutOnly || !timelineId ? 'whole' : 'approximate',
      exact: false,
      start: '',
      end: '',
    });
  }
  return [...cuts.values()];
}

/** Project only the identity and timing of a citation. Never spread a delivery source into a snapshot. */
export function passageReference(subjectId: string, passage?: Passage): VideoReference | null {
  if (!passage) return isVideoReference({ subjectId }) ? { subjectId } : null;
  const { start, end, durationMs, timelineId, sourceId, packageRevisionId, exact } = passage;
  if (!timelineId && !sourceId) return null;
  const startMs = start.trim() ? parseVideoTime(start) : undefined;
  const endMs = end.trim() ? parseVideoTime(end) : undefined;
  if (startMs === null || endMs === null || (exact && !packageRevisionId)) return null;
  if (passage.externalTiming === 'whole' && (startMs !== undefined || endMs !== undefined)) return null;
  if (durationMs !== undefined && ((startMs ?? 0) >= durationMs || (endMs ?? 0) > durationMs)) return null;
  const reference = {
    subjectId,
    ...(timelineId && { timelineId }),
    ...(sourceId && { sourceId }),
    ...(exact && packageRevisionId && { packageRevisionId }),
    ...(startMs !== undefined && { startMs }),
    ...(endMs !== undefined && { endMs }),
  };
  return isVideoReference(reference) ? reference : null;
}
