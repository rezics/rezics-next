import type { VideoPublication, VideoPublicationScope, VideoRequest } from '@rezics/definitions/video';
import type { CommandTransaction } from '../../command/command.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { newId } from '../../route/route.ts';
import { query, directoryKeys } from './database.ts';
import {
  MAX_RELEASES,
  conflict,
  invalid,
  missing,
  route,
  stale,
  type Policy,
  type Release,
  type Submission,
} from './model.ts';
import { text, timestamp } from './rules.ts';
import publications from './publications.sql';
import releaseLock from './release-lock.sql';
import withdraw from './withdraw.sql';
import shorten from './shorten.sql';
import publish from './publish.sql';
import ensureWork from './ensure-work.sql';
import lockWork from './lock-work.sql';
import setWork from './set-work.sql';
import retireReleases from './retire-releases.sql';
import featured from './featured.sql';
import bump from './bump.sql';
import timeline from './timeline.sql';
import approveCut from './approve-cut.sql';
import touchRelease from './touch-release.sql';

export function releaseState(p: Release, now: number): VideoPublication['state'] {
  if (p.withdrawn_at) return 'withdrawn';
  if (p.ends_at && p.ends_at.getTime() <= now) return 'expired';
  return p.starts_at.getTime() > now ? 'scheduled' : 'active';
}
export function releaseValue(p: Release, now: number): VideoPublication {
  return {
    id: p.id,
    revision: p.revision,
    packageRevisionId: p.package_id,
    subjectId: p.subject_id,
    timelineId: p.timeline_id,
    context: p.context_id,
    ...(p.realm_id ? { realmId: p.realm_id } : {}),
    audience: p.audience,
    state: releaseState(p, now),
    featured: p.featured,
    startsAt: p.starts_at.toISOString(),
    ...(p.ends_at ? { endsAt: p.ends_at.toISOString() } : {}),
  };
}
export async function releasesFor(db: CommandTransaction, packages: Pick<Submission, 'id' | 'subject_id'>[]) {
  if (packages.length > 12) invalid();
  if (!packages.length) return [];
  return (await query<Release>(db)(publications, { targets: directoryKeys(packages) })).rows;
}
export function isOpen(p: Release, now: number) {
  return !p.withdrawn_at && (!p.ends_at || p.ends_at.getTime() > now);
}

export function sameScope(p: Release, scope: VideoPublicationScope) {
  return p.context_id === scope.context && p.realm_id === (scope.realmId ?? null) && p.audience === scope.audience;
}

/** Only the publication owner mutates this directory. Concurrent submitters serialize on this work alone. */
async function workLock(db: CommandTransaction, subject: string) {
  await query(db)(ensureWork, { subject });
  return (await query<Policy>(db)(lockWork, { subject })).rows[0] ?? missing();
}

async function close(db: CommandTransaction, id: string, revision: number, at: string) {
  if (!(await query(db)(withdraw, { id, revision, at })).rowCount) stale();
}

export async function publishVideo(db: CommandTransaction, s: Submission, input: VideoRequest['publish'], at: string) {
  if (s.state !== 'ready' || s.review !== 'approved' || s.digest !== input.digest || s.suspended) conflict();
  const subject = s.subject_id ?? missing();
  if (
    input.context !== s.draft.context ||
    ((input.audience === 'members' || input.context !== GLOBAL_CONTEXT) && !input.realmId)
  )
    invalid();
  const policy = await workLock(db, subject);
  if (policy.work_suspended) conflict('Video work suspended');
  // The first release fixes duration on the work home. Separate reviewers
  // may have approved replacements before either publisher acquired the lock.
  const duration = s.plan?.durationMs ?? missing();
  const cut = { subject, timeline: s.timeline_id };
  await query(db)(approveCut, { ...cut, duration, id: s.id });
  const recorded = (await query<{ duration_ms: number }>(db)(timeline, cut)).rows[0];
  if (recorded?.duration_ms !== duration) conflict('A different edit needs a new timeline');
  const now = Date.parse(at);
  const r = s.draft.rights;
  const [earliest, latest] = [r.startsAt ? Date.parse(r.startsAt) : 0, r.endsAt ? Date.parse(r.endsAt) : Infinity];
  const first = input.startsAt ? Math.max(now, Date.parse(timestamp(input.startsAt))) : Math.max(now, earliest);
  const last = input.endsAt ? Date.parse(timestamp(input.endsAt)) : latest;
  if (first < earliest || last > latest || last <= first) invalid('Release outside the rights window');
  const starts = new Date(first).toISOString();
  const ends = Number.isFinite(last) ? new Date(last).toISOString() : null;
  const existing = await releasesFor(db, [s]);
  if (existing.length >= MAX_RELEASES) conflict('Video release capacity exceeded');
  if (
    existing.some(
      (p) => sameScope(p, input) && isOpen(p, first) && p.starts_at.getTime() < last && p.id !== input.replace?.id,
    )
  )
    conflict('The package is already published in this scope');
  if (input.replace) {
    const previous = (await query<Release>(db)(releaseLock, { id: input.replace.id, subject })).rows[0] ?? missing();
    if (previous.revision !== input.replace.revision || !isOpen(previous, now)) stale();
    if (!sameScope(previous, input) || previous.featured !== input.featured) invalid('Release scope changed');
    // A scheduled upgrade leaves the current selection usable up to the actual switch.
    if (first > now && previous.starts_at.getTime() < first) {
      if (previous.ends_at && previous.ends_at.getTime() <= first) conflict('Replaced release ends before cutover');
      if (!(await query(db)(shorten, { id: previous.id, revision: previous.revision, end_at: starts })).rowCount)
        stale();
    } else await close(db, previous.id, previous.revision, at);
    // Release state participates in both Studio revisions, even across custody homes.
    if (
      previous.package_id !== s.id &&
      !(await query(db)(touchRelease, { id: previous.package_id, subject, at })).rowCount
    )
      stale();
  }
  if (input.featured) {
    const overlapping = await query(db)(featured, {
      subject,
      context: input.context,
      realm: input.realmId ?? '00000000-0000-0000-0000-000000000000',
      audience: input.audience,
      starts,
      ends,
    });
    if (overlapping.rowCount) conflict('Replace the current featured release by revision');
  }
  const id = newId(route(subject));
  await query(db)(publish, {
    id,
    package: s.id,
    subject,
    timeline: s.timeline_id,
    context: input.context,
    realm: input.realmId ?? null,
    audience: input.audience,
    featured: input.featured,
    starts,
    ends,
  });
  await query(db)(bump, { id: s.id, subject, suspended: s.suspended, at });
  return { publicationId: id };
}

export async function withdrawVideo(
  db: CommandTransaction,
  s: Submission,
  input: VideoRequest['withdraw'],
  at: string,
) {
  text(input.reason, 2000);
  const subject = s.subject_id ?? missing();
  await workLock(db, subject);
  const p = (await query<Release>(db)(releaseLock, { id: input.publicationId, subject })).rows[0] ?? missing();
  if (p.package_id !== s.id) missing();
  if (!isOpen(p, Date.parse(at))) stale();
  await close(db, p.id, input.publicationRevision, at);
  await query(db)(bump, { id: s.id, subject, suspended: s.suspended, at });
}

export async function moderateVideo(
  db: CommandTransaction,
  s: Submission,
  input: VideoRequest['moderate'],
  at: string,
) {
  text(input.reason, 2000);
  if (s.state !== 'ready') conflict();
  const subject = s.subject_id ?? missing();
  await workLock(db, subject);
  if (s.suspended === input.suspended) conflict();
  if (input.suspended) await query(db)(retireReleases, { id: s.id, subject, at });
  await query(db)(bump, { id: s.id, subject, suspended: input.suspended, at });
}

export async function restrictWork(db: CommandTransaction, input: VideoRequest['restrict']) {
  text(input.reason, 2000);
  const subject = input.subjectId;
  const current = await workLock(db, subject);
  if (current.work_revision !== input.workRevision) stale();
  if (current.work_suspended === input.suspended) conflict();
  if (!(await query(db)(setWork, { subject, suspended: input.suspended, revision: current.work_revision })).rowCount)
    stale();
  return current.work_revision + 1;
}
