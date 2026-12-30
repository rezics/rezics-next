import { sceneVocabulary, sceneConceptIds, type SubjectPlan } from '@rezics/operations/subject-choice';
import type { AboutSearchInput, AboutSearchPage } from './about-search.ts';
import type { MusicCall } from './music-library.ts';
import type { MusicRelease } from '@rezics/operations/music';

export type ChoiceScope = 'about' | 'catalogue' | 'music';
export type Selection = { scope: ChoiceScope; plan: SubjectPlan; language: string; basic?: boolean };
export type Choice = AboutSearchPage['hits'][number] & { release?: MusicRelease };
export type Choices = { hits: Choice[]; nextCursor: string | null };

const match = (property: string, value: string) => ({ statement: { property, in: [value] } });
const asset = { type: { in: ['rezics:AssetVersion'] } };
const recording = { type: { in: ['schema:MusicRecording'] } };
const audio = { and: [asset, match('rezics:assetKind', 'audio'), match('rezics:assetSubtype', 'music')] };
export function conceptEntry(code: string, bindings = sceneConceptIds) {
  const tag = sceneVocabulary.find((t) => t.code === code);
  if (!tag || !bindings[code]) throw new RangeError('Unbound classification');
  return { property: tag.property, id: bindings[code] };
}
function classification(code: string, bindings: Readonly<Record<string, string>>) {
  const { property, id } = conceptEntry(code, bindings);
  return match(property, id);
}

export function choiceRequest(
  { scope, plan, language, basic = false }: Selection,
  cursor?: string,
  bindings: Readonly<Record<string, string>> = sceneConceptIds,
): AboutSearchInput {
  const { minBpm, maxBpm, loop, license } = plan;
  if (plan.unresolved.length || (minBpm !== null && maxBpm !== null && minBpm > maxBpm))
    throw new RangeError('Resolve the request first');
  const and: unknown[] = [];
  const version: unknown[] = [];
  if (loop !== null) version.push(match('rezics:loopMode', loop ? 'loop' : 'once'));
  if (license) version.push(match('rezics:licenseName', license));
  if (minBpm !== null || maxBpm !== null)
    version.push({
      statement: {
        property: 'rezics:bpm',
        range: {
          type: 'quantity',
          unit: 'https://rezics.com/vocab/beatsPerMinute',
          ...(minBpm !== null && { gte: String(minBpm) }),
          ...(maxBpm !== null && { lte: String(maxBpm) }),
        },
      },
    });
  // A recording introduction can describe an exact release whose playback facts live on its version.
  // Only the approved release can confirm those facts. Never join two sibling versions.
  if (scope === 'music') {
    if (basic && (version.length || plan.required.length || plan.preferred.length))
      throw new RangeError('Advanced search required');
    const branch = version.length ? { and: [...audio.and, ...version] } : audio;
    and.push(basic ? { or: [recording, asset] } : { or: [recording, branch] });
  } else if (version.length) and.push(...audio.and, ...version);
  for (const code of plan.required) and.push(classification(code, bindings));
  const preferred = plan.preferred.filter((code) => bindings[code]).map((code) => classification(code, bindings));
  const words = new Set(plan.terms);
  for (const tag of sceneVocabulary) {
    if (plan.preferred.includes(tag.code) && !bindings[tag.code])
      words.add(tag.labels[language as keyof typeof tag.labels] ?? tag.labels.en);
  }
  const text = [...words].join(' ').trim();
  if (text.length > 512 || text.split(/\s+/u).length > 24) throw new RangeError('Too much search text');
  const soft = preferred.length > 1 ? { or: preferred } : preferred[0];
  if (scope === 'about' && (!text || soft)) throw new RangeError('About text required');
  if (!text && soft) and.push(soft);
  if (!text && !and.length) throw new RangeError('Choose a criterion');
  return {
    ...(and.length && { filter: and.length === 1 ? and[0] : { and } }),
    ...(text && { text }),
    ...(text && soft && { alternativeFilter: soft }),
    includeNames: scope !== 'about',
    language,
    limit: 12,
    ...(cursor && { cursor }),
  };
}

/** Join at most one native window. Both the search cursor and the release IDs are opaque to the caller. */
export async function chooseSubjects(
  access: { search: (input: AboutSearchInput) => Promise<AboutSearchPage>; music?: MusicCall },
  selection: Selection,
  cursor?: string,
): Promise<Choices> {
  const { scope, plan } = selection;
  if (scope === 'music' && !access.music) throw new TypeError('Select a music account');
  if (
    scope === 'music' &&
    access.music &&
    !(
      plan.terms.length ||
      plan.required.length ||
      plan.preferred.length ||
      plan.unresolved.length ||
      plan.loop !== null ||
      plan.license ||
      plan.minBpm !== null ||
      plan.maxBpm !== null
    )
  ) {
    const page = await access.music('list', { queue: 'published', ...(cursor && { cursor }) });
    return {
      nextCursor: page.next,
      hits: page.items.map((release) => ({
        subjectId: release.versionId,
        type: 'rezics:AssetVersion',
        language: selection.language,
        title: release.title,
        excerpt: release.source,
        matchedBy: 'filter' as const,
        release,
      })),
    };
  }
  const page = await access.search(choiceRequest(selection, cursor));
  if (scope !== 'music' || !page.hits.length || !access.music) return page;
  const versions = page.hits.filter((row) => row.type === 'rezics:AssetVersion').map((row) => row.subjectId);
  const recordings = page.hits.filter((row) => row.type === 'schema:MusicRecording').map((row) => row.subjectId);
  if (!versions.length && !recordings.length) return { hits: [], nextCursor: page.nextCursor };
  const { items } = await access.music('resolve', {
    ...(versions.length && { versionIds: versions }),
    ...(recordings.length && { recordingIds: recordings }),
  });
  const used = new Set<string>();
  const hits = page.hits.flatMap((row) => {
    const release = items.find((item) =>
      row.type === 'rezics:AssetVersion' ? item.versionId === row.subjectId : item.recordingId === row.subjectId,
    );
    if (
      !release ||
      used.has(release.id) ||
      (plan.license && plan.license !== release.license) ||
      (plan.loop !== null && release.loopMode !== (plan.loop ? 'loop' : 'once')) ||
      (plan.minBpm !== null && (release.bpm === undefined || release.bpm < plan.minBpm)) ||
      (plan.maxBpm !== null && (release.bpm === undefined || release.bpm > plan.maxBpm))
    )
      return [];
    used.add(release.id);
    return [{ ...row, release }];
  });
  return { hits, nextCursor: page.nextCursor };
}
