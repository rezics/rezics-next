import { MAX_SLOT_SELECTION, type Release } from '@rezics/definitions/contract';
import { catalogueWatchUrl } from '@rezics/definitions/validate';
import { videoLanguageKey, type VideoOccurrence, type VideoWatchSource } from '@rezics/definitions/video';
import { readNativeSpoilerLevel } from '@rezics/filter';
import { AccessUnavailableError } from '../access/contract/index.ts';
import type { CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import type { Partition } from '../partition/partition.ts';
import { routeOf } from '../route/route.ts';
import type { ContextRecord } from './context.ts';
import { currentRelationFacts, currentRelationKey } from './current-relations.ts';
import { activeRelease, layeredRelease, readRelease } from './definition-release-read.ts';
import { readCandidateDisclosure, readDisclosedSlotIds } from './disclosure.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import type { FactRow, Value } from './item.ts';
import { readItemTypes } from './public-subject-facts.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { effectiveSlotFacts, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import lockSubject from './video-subject-lock.sql';

const WORK_TYPES = new Set(['rezics:VideoWork', 'schema:Movie', 'schema:Episode']);
const GALLERY = 'rezics:galleryVideo';
const PURPOSE = 'rezics:galleryVideoPurpose';
const WATCH = 'rezics:watchUrl';
const MAX_PROVENANCE_BYTES = 4096;

type Input = {
  subjectId: string;
  occurrence?: VideoOccurrence;
  context: string;
  defaults: ContextRecord['defaults'];
  partitions: ReadonlyMap<number, Partition>;
  routeKey: Uint8Array;
  includeWatch: boolean;
  spoilerLevel?: 0 | 1 | 2;
};

export type VideoSelection = {
  type: string;
  holderType?: string;
  purpose: string | null;
  watch: VideoWatchSource[];
};

/** Serialize a storage decision with edits, visibility changes and redirects
 * on the two named subjects. Re-read the actual placement after both locks. */
export async function lockVideoSubjects(client: CommandTransaction, work: string, holder: string) {
  for (const subject of [work, holder].sort()) {
    const route = routeOf(subject);
    if (route === null) return false;
    const result = await client.query(lockSubject.sql, nativeQueryValues(lockSubject, { route, subject }));
    if (!result.rowCount) return false;
  }
  return true;
}

type StoredPart = { property: string; value: Value };
type StoredStatement = {
  rank: string;
  value: Value;
  qualifiers: StoredPart[];
  references: { parts: StoredPart[] }[];
};

function assertion(fact: FactRow, property: string) {
  const body = fact.body as StoredStatement;
  if (
    fact.kind !== 'statement' ||
    fact.operation !== 'assert' ||
    fact.property !== property ||
    (body?.rank !== 'normal' && body?.rank !== 'preferred') ||
    body.value?.type !== 'value' ||
    !Array.isArray(body.qualifiers) ||
    !Array.isArray(body.references)
  )
    return null;
  return {
    preferred: body.rank === 'preferred',
    value: body.value.content,
    qualifiers: body.qualifiers,
    references: body.references,
  };
}

function admitsGallery(release: Release, holder: string, type: string) {
  const property = release.properties[GALLERY];
  return (
    release.types[holder]?.properties.includes(GALLERY) &&
    property?.datatype === 'wikibase-item' &&
    property.relation?.group === 'membership' &&
    property.targets?.includes(type)
  );
}

function admitsWatch(release: Release, type: string) {
  return release.types[type]?.properties.includes(WATCH) && release.properties[WATCH]?.datatype === 'url';
}

type ReleaseReader = (digest: string | null | undefined) => Promise<Release | null>;

/** Seek this exact candidate in its actual slot. The general relation reader may
 * follow a redirect, but a playback locator binds the original target as well. */
async function placement(
  client: CommandTransaction,
  input: Input,
  occurrence: VideoOccurrence,
  holder: string,
  type: string,
  current: Release,
  recorded: ReleaseReader,
) {
  if (!admitsGallery(current, holder, type)) return null;
  const { subjectId: subject, statementId: candidate } = occurrence;
  const key = {
    subject,
    candidate,
    property: GALLERY,
    target: input.subjectId,
    context: input.context,
    defaults: input.defaults,
    requireRelation: true,
  };
  const facts = await currentRelationFacts(client, input.routeKey, [key], { sourceFences: 'caller' });
  const fact = facts.get(currentRelationKey(key));
  if (!fact) return null;
  const selected = assertion(fact, GALLERY);
  if (!selected || selected.value !== input.subjectId) return null;
  const original = await recorded(fact.fact_release);
  if (!original || !admitsGallery(original, holder, type)) return null;
  if (!(await readCandidateDisclosure(client, { subject, candidate }))?.disclosed) return null;
  const entry = { route: routeOf(subject)!, subject_id: subject, candidate_id: candidate };
  if (!(await withoutFencedEntries(client, input.routeKey, [entry], MAX_PROVENANCE_BYTES)).length) return null;
  const purposes = selected.qualifiers.filter((part) => part.property === PURPOSE);
  if (!purposes.length) return { purpose: null };
  const value = purposes[0]!.value;
  if (
    purposes.length !== 1 ||
    value.type !== 'value' ||
    typeof value.content !== 'string' ||
    !value.content ||
    !current.properties[GALLERY]?.qualifiers.includes(PURPOSE) ||
    !original.properties[GALLERY]?.qualifiers.includes(PURPOSE)
  )
    return null;
  return { purpose: value.content };
}

/** Only facts from this exact statement may describe the destination. Do
 * not infer a timeline from language, duration, a provider ID or its title. */
function watchDetails(qualifiers: StoredPart[], current: Release, recorded: Release) {
  const values = (name: string) => {
    if (!current.properties[WATCH]?.qualifiers.includes(name) || !recorded.properties[WATCH]?.qualifiers.includes(name))
      return [];
    return qualifiers.flatMap((part) =>
      part.property === name &&
      part.value.type === 'value' &&
      typeof part.value.content === 'string' &&
      part.value.content.trim()
        ? [part.value.content]
        : [],
    );
  };
  const single = (name: string) => {
    const items = values(name);
    return items.length === 1 ? items[0] : undefined;
  };
  const languages = (name: string) =>
    [...new Set(values(name).filter((value) => !!videoLanguageKey(value)))].slice(0, 64);
  const audio = languages('schema:inLanguage');
  const subtitles = languages('schema:subtitleLanguage');
  const edition = single('schema:version');
  const status = single('rezics:watchStatus');
  const timeline = single('rezics:watchTimeline');
  return {
    ...(edition && [...edition].length <= 250 ? { edition } : {}),
    ...(status === 'official' || status === 'unofficial' ? { official: status === 'official' } : {}),
    ...(timeline && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(timeline) ? { timelineId: timeline } : {}),
    ...(audio.length ? { audio } : {}),
    ...(subtitles.length ? { subtitles } : {}),
  };
}

/** The scalar selection is bounded by the release limit. Never expose a hidden,
 * withdrawn or uncited URL, even when the current reader is a statement editor. */
async function readWatch(
  client: CommandTransaction,
  input: Input,
  type: string,
  current: Release,
  recorded: ReleaseReader,
): Promise<VideoSelection['watch']> {
  const { subjectId: subject, context, defaults, routeKey } = input;
  const route = routeOf(subject)!;
  const slot = slotId(subject, WATCH);
  const { facts } = await effectiveSlotFacts(client, subject, WATCH, context, defaults, slot);
  if (facts.length > MAX_SLOT_SELECTION) throw new AccessUnavailableError('contention');
  const entries = facts.flatMap((fact) => {
    const selected = assertion(fact, WATCH);
    if (!selected || !fact.statement_id || routeOf(fact.statement_id) !== route) return [];
    if (
      selected.qualifiers.some((part) => {
        if (part.property !== 'rezics:spoilerLevel') return false;
        const level = part.value.type === 'value' ? readNativeSpoilerLevel(part.value.content) : null;
        return level === null || Number(level) > (input.spoilerLevel ?? 0);
      })
    )
      return [];
    const url = catalogueWatchUrl(selected.value);
    if (
      !url ||
      !selected.references.some((reference) =>
        reference.parts.some(
          (part) =>
            part.property === 'schema:url' && part.value.type === 'value' && catalogueWatchUrl(part.value.content),
        ),
      )
    )
      return [];
    return [
      {
        route,
        subject_id: subject,
        candidate_id: fact.statement_id,
        slot_id: slot,
        url: url.href,
        preferred: selected.preferred,
        qualifiers: selected.qualifiers,
        release: fact.fact_release,
      },
    ];
  });
  const watch: VideoSelection['watch'] = [];
  const visible = await withoutFencedEntries(client, routeKey, entries, MAX_PROVENANCE_BYTES);
  const disclosed = await readDisclosedSlotIds(
    client,
    subject,
    visible.map((entry) => entry.candidate_id),
  );
  for (const entry of visible) {
    if (!disclosed.has(entry.candidate_id)) continue;
    const original = await recorded(entry.release);
    if (!original || !admitsWatch(original, type)) continue;
    watch.push({
      statementId: entry.candidate_id,
      url: entry.url,
      ...(entry.preferred ? { preferred: true } : {}),
      ...watchDetails(entry.qualifiers, current, original),
    });
  }
  return watch;
}

/** Content has checked Access for the work, optional holder, Context and audience
 * on this same snapshot. These facts only identify a selectable catalogue target. */
export async function readVideoSelection(client: CommandTransaction, input: Input): Promise<VideoSelection | null> {
  return withPublicStatementReader(async () => {
    const { subjectId, occurrence, partitions } = input;
    const ids = [...new Set(occurrence ? [subjectId, occurrence.subjectId] : [subjectId])];
    const { mappings } = await readReleasedIdentityMappingsInSnapshot(client, ids, partitions);
    const identities = await loadRelatedIdentities(client, ids);
    for (const [index, id] of ids.entries()) {
      const mapping = mappings[index];
      if (!mapping || mapping.state === 'pending' || mapping.state === 'unavailable')
        throw new AccessUnavailableError('contention');
      if (mapping.state !== 'mapped' || mapping.original !== id || mapping.terminal !== id) return null;
      const identity = identities.get(id);
      if (identity?.visibility !== 'visible' || identity.redirect !== null) return null;
    }
    const types = await readItemTypes(client, ids);
    const type = types.get(subjectId);
    if (!type || !WORK_TYPES.has(type)) return null;
    const base = await activeRelease(client);
    if (!base) throw new AccessUnavailableError('contention');
    const active = await layeredRelease(client, base, input.context);
    if (!active.release.types[type]) return null;
    const releases = new Map<string, Release | null>([
      [active.digest, active.release],
      [base.digest, base.release],
    ]);
    const recorded: ReleaseReader = async (digest) => {
      if (!digest) return null;
      if (!releases.has(digest)) releases.set(digest, await readRelease(client, digest));
      return releases.get(digest) ?? null;
    };
    try {
      let purpose = null;
      if (occurrence) {
        const holder = types.get(occurrence.subjectId);
        if (!holder || occurrence.subjectId === subjectId) return null;
        const point = await placement(client, input, occurrence, holder, type, active.release, recorded);
        if (!point) return null;
        purpose = point.purpose;
      }
      const watch =
        input.includeWatch && admitsWatch(active.release, type)
          ? await readWatch(client, input, type, active.release, recorded)
          : [];
      return { type, purpose, watch, ...(occurrence ? { holderType: types.get(occurrence.subjectId)! } : {}) };
    } catch (error) {
      if (error instanceof FencePending) throw new AccessUnavailableError('contention');
      throw error;
    }
  });
}
