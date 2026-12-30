import { MAX_SLOT_SELECTION, type Release } from '@rezics/definitions/contract';
import { AccessUnavailableError } from '../access/contract/index.ts';
import type { CommandTransaction } from '../command/command.ts';
import type { Partition } from '../partition/partition.ts';
import { routeOf } from '../route/route.ts';
import { activeRelease, readRelease } from './definition-release-read.ts';
import { readDisclosedSlotIds } from './disclosure.ts';
import { FencePending, withoutFencedEntries } from './fences.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { relationSlotId, type Value } from './item.ts';
import { readItemTypes } from './public-subject-facts.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { effectiveGlobalSlotFactsBatch, slotId } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';

const VERSION = 'rezics:AssetVersion';
const RECORDING = 'schema:MusicRecording';
const SOURCE = 'rezics:sourceRecording';
const properties = [
  'rezics:assetKind',
  'rezics:assetSubtype',
  SOURCE,
  'rezics:licenseName',
  'schema:license',
  'schema:encodingFormat',
  'rezics:sampleRate',
  'rezics:audioChannels',
  'rezics:bpm',
  'rezics:loopMode',
  'rezics:loopStartFrame',
  'rezics:loopEndFrame',
] as const;

export type MusicVersion = {
  recordingId: string;
  licenseName?: string;
  license?: string;
  encodingFormat?: string;
  sampleRate?: number;
  channels?: number;
  bpm?: number;
  loopMode?: 'loop' | 'once';
  loopStartFrame?: number;
  loopEndFrame?: number;
};

function admits(release: Release, property: string) {
  if (!release.types[VERSION]?.properties.includes(property)) return false;
  const slot = release.properties[property];
  if (property === SOURCE)
    return (
      slot?.datatype === 'wikibase-item' &&
      slot.relation?.group === 'association' &&
      !slot.relation.slotKey &&
      slot.targets?.includes(RECORDING) &&
      !!release.types[RECORDING]
    );
  if (property === 'schema:license') return slot?.datatype === 'url';
  if (
    [
      'rezics:assetKind',
      'rezics:assetSubtype',
      'rezics:licenseName',
      'schema:encodingFormat',
      'rezics:loopMode',
    ].includes(property)
  )
    return slot?.datatype === 'string';
  return slot?.datatype === 'quantity';
}

function musicVersion(values: Map<string, unknown>, recordingId: string): MusicVersion | null {
  if (
    values.get('rezics:assetKind') !== 'audio' ||
    values.get('rezics:assetSubtype') !== 'music' ||
    values.get(SOURCE) !== recordingId
  )
    return null;
  const version: MusicVersion = { recordingId };
  for (const [key, property] of [
    ['licenseName', 'rezics:licenseName'],
    ['license', 'schema:license'],
    ['encodingFormat', 'schema:encodingFormat'],
  ] as const) {
    if (!values.has(property)) continue;
    const value = values.get(property);
    if (typeof value !== 'string' || !value.trim()) return null;
    version[key] = value;
  }
  for (const [key, property, unit] of [
    ['sampleRate', 'rezics:sampleRate', 'https://rezics.com/vocab/hertz'],
    ['channels', 'rezics:audioChannels', '1'],
    ['bpm', 'rezics:bpm', 'https://rezics.com/vocab/beatsPerMinute'],
    ['loopStartFrame', 'rezics:loopStartFrame', '1'],
    ['loopEndFrame', 'rezics:loopEndFrame', '1'],
  ] as const) {
    if (!values.has(property)) continue;
    const quantity = values.get(property) as { amount?: string; unit?: string } | undefined;
    if (quantity?.unit !== unit || typeof quantity.amount !== 'string') return null;
    const value = Number(quantity.amount);
    if (
      !Number.isFinite(value) ||
      (key !== 'bpm' && !Number.isSafeInteger(value)) ||
      (key === 'loopStartFrame' ? value < 0 : value <= 0)
    )
      return null;
    version[key] = value;
  }
  const { loopStartFrame: start, loopEndFrame: end } = version;
  if (start === undefined ? end !== undefined : end === undefined || start >= end) return null;
  const mode = values.get('rezics:loopMode');
  if (mode !== undefined && mode !== 'loop' && mode !== 'once') return null;
  if (mode === 'once' && start !== undefined) return null;
  if (mode || start !== undefined) version.loopMode = mode ?? 'loop';
  return version;
}

type Target = { recordingId: string; versionId: string };

/** The caller has checked Global and both exact Subjects for the account and the
 * public reader on this same snapshot. Only publicly selected facts can bind a file. */
export async function readMusicVersions(
  client: CommandTransaction,
  input: { targets: Target[]; routeKey: Uint8Array; partitions: ReadonlyMap<number, Partition> },
): Promise<Map<Target, MusicVersion>> {
  const { targets, routeKey, partitions } = input;
  const ids = [...new Set(targets.flatMap(({ recordingId, versionId }) => [recordingId, versionId]))];
  const result = new Map<Target, MusicVersion>();
  if (!ids.length) return result;
  return withPublicStatementReader(async () => {
    const { mappings } = await readReleasedIdentityMappingsInSnapshot(client, ids, partitions);
    const identities = await loadRelatedIdentities(client, ids);
    const types = await readItemTypes(client, ids);
    const versions = new Set<string>();
    const recordings = new Set<string>();
    for (const [index, id] of ids.entries()) {
      const mapping = mappings[index];
      if (!mapping || mapping.state === 'pending' || mapping.state === 'unavailable')
        throw new AccessUnavailableError('contention');
      if (mapping.state !== 'mapped' || mapping.original !== id || mapping.terminal !== id) continue;
      const identity = identities.get(id);
      if (identity?.visibility !== 'visible' || identity.redirect !== null) continue;
      if (types.get(id) === RECORDING) recordings.add(id);
      if (types.get(id) === VERSION) versions.add(id);
    }
    const pairs = targets.filter(
      ({ versionId, recordingId }) => versions.has(versionId) && recordings.has(recordingId),
    );
    if (!pairs.length) return result;
    const current = await activeRelease(client);
    if (!current) throw new AccessUnavailableError('contention');
    const releases = new Map<string, Release | null>([[current.digest, current.release]]);
    // Association statements are keyed by target in both compact and editorial storage.
    const slots = pairs.flatMap(({ versionId: subject, recordingId }) =>
      properties.map((property) => ({
        subject,
        property,
        slot: property === SOURCE ? relationSlotId(subject, property, recordingId) : slotId(subject, property),
      })),
    );
    const views = await effectiveGlobalSlotFactsBatch(client, slots);
    for (const [index, pair] of pairs.entries()) {
      const subject = pair.versionId;
      const route = routeOf(subject)!;
      const facts = views.slice(index * properties.length, (index + 1) * properties.length);
      // A hidden selected claim cannot become an absent optional license or a
      // different loop. Require one unambiguous value in each populated slot.
      if (
        facts.some(({ basis, facts }) => {
          const selected = Array.isArray(basis) ? basis.length : basis?.mode === 'replace' ? basis.selection.length : 0;
          return selected > 1 || facts.length !== selected;
        })
      )
        continue;
      const entries = facts.flatMap((view, idx) =>
        view.facts.map((fact) => ({
          route,
          subject_id: subject,
          candidate_id: fact.statement_id!,
          slot_id: slots[index * properties.length + idx]!.slot,
          fact,
        })),
      );
      if (
        entries.length > MAX_SLOT_SELECTION ||
        entries.some((entry) => !entry.candidate_id || routeOf(entry.candidate_id) !== route)
      )
        continue;
      try {
        const visible = await withoutFencedEntries(client, routeKey, entries, 4096);
        if (visible.length !== entries.length) continue;
        const disclosed = await readDisclosedSlotIds(
          client,
          subject,
          entries.map((entry) => entry.candidate_id),
        );
        if (disclosed.size !== entries.length) continue;
      } catch (error) {
        if (error instanceof FencePending) throw new AccessUnavailableError('contention');
        throw error;
      }
      const values = new Map<string, unknown>();
      for (const { fact } of entries) {
        const { property, fact_release: digest } = fact;
        const body = fact.body as { value: Value; rank: string };
        if (
          !property ||
          !digest ||
          body?.value?.type !== 'value' ||
          (body.rank !== 'normal' && body.rank !== 'preferred') ||
          !admits(current.release, property)
        )
          break;
        if (!releases.has(digest)) releases.set(digest, await readRelease(client, digest));
        const original = releases.get(digest);
        if (!original || !admits(original, property)) break;
        values.set(property, body.value.content);
      }
      if (values.size !== entries.length) continue;
      const version = musicVersion(values, pair.recordingId);
      if (version) result.set(pair, version);
    }
    return result;
  });
}
