import { conceptEntry } from '@rezics/client/subject-choice';
import { musicDigest, sendRecording, type MusicCall } from '@rezics/client/music-library';
import { MUSIC_LICENSES, type MusicDraft, type MusicSubmission } from '@rezics/operations/music';
import type { InitialSubject } from '../features/catalogue/create-subject';
import type { StatementInput } from '../features/catalogue/statement-editor';
import type { ExpectedReader } from '../session/expected-reader';

export type Draft = {
  file: File;
  title: string;
  description: string;
  recordingId: string;
  versionId: string;
  tags: string[];
  bpm: number | null;
  loop: boolean | null;
  start: string;
  end: string;
};
export type Batch = Pick<MusicDraft, 'license' | 'source' | 'attribution'> & { locale: string; evidence: string };
export type Transfer = {
  key: string;
  keys: { recording: string; asset: string; version: string };
  draft: Draft;
  recordingId?: string;
  assetId?: string;
  versionId?: string;
  row?: MusicSubmission;
};

export function entries(draft: Draft, batch: Batch) {
  const { evidence, locale } = batch;
  const { title, description, loop, bpm, start, end } = draft;
  const labels = { [locale]: title.trim() };
  const summary = description.trim() ? { descriptions: { [locale]: description.trim() } } : {};
  const mediaType = /\.wav$/i.test(draft.file.name) ? 'audio/wav' : 'audio/mpeg';
  function facts(entries: [string, unknown][]) {
    const statements: Record<string, StatementInput[]> = {};
    for (const [id, content] of entries) {
      const statement: StatementInput = {
        property: { id },
        value: { type: 'value', content },
        rank: 'normal',
        references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: evidence } }] }],
      };
      (statements[id] ??= []).push(statement);
    }
    return statements;
  }
  const tags = draft.tags.map((code): [string, string] => {
    const t = conceptEntry(code);
    return [t.property, t.id];
  });
  const audio: [string, string][] = [
    ['rezics:assetKind', 'audio'],
    ['rezics:assetSubtype', 'music'],
  ];
  const quantity = (value: number, unit = '1') => ({ amount: '+' + value, unit });
  const extra: [string, unknown][] = [];
  if (bpm !== null) extra.push(['rezics:bpm', quantity(bpm, 'https://rezics.com/vocab/beatsPerMinute')]);
  if (loop !== null) extra.push(['rezics:loopMode', loop ? 'loop' : 'once']);
  if (loop && start && end)
    extra.push(['rezics:loopStartFrame', quantity(Number(start))], ['rezics:loopEndFrame', quantity(Number(end))]);
  return {
    mediaType,
    recording: (): InitialSubject => ({
      type: 'schema:MusicRecording',
      labels,
      ...summary,
      ...(tags.length && { statements: facts(tags) }),
    }),
    asset: (): InitialSubject => ({ type: 'rezics:CreativeAsset', labels, ...summary, statements: facts(audio) }),
    version: (assetId: string, recordingId: string): InitialSubject => ({
      type: 'rezics:AssetVersion',
      labels,
      ...summary,
      statements: facts([
        ...audio,
        ['rezics:versionOfAsset', assetId],
        ['rezics:sourceRecording', recordingId],
        ['schema:encodingFormat', mediaType],
        ['rezics:licenseName', batch.license],
        ['schema:license', MUSIC_LICENSES[batch.license]],
        ...tags,
        ...extra,
      ]),
    }),
  } as const;
}

export type CreateEntry = (item: InitialSubject, key: string) => Promise<string>;
export function creator(reader: ExpectedReader): CreateEntry {
  return async (item, key) => {
    const { createCatalogueSubject } = await import('../features/catalogue/create-subject-actions');
    const result = await createCatalogueSubject({
      data: { item, key, expectedReader: reader.expectedReader },
      headers: { 'X-CSRF-Token': reader.expectedCredential },
    });
    if (!result.ok) throw new Error(result.reason);
    return result.id;
  };
}

/** Persist every acknowledgement to the visit before attempting its successor. Never create a second identity on retry. */
export async function transfer(
  call: MusicCall,
  create: CreateEntry,
  job: Transfer,
  batch: Batch,
  signal: AbortSignal,
  report: (next: Transfer) => void,
) {
  let progress = { ...job };
  function accepted(delta: Partial<Transfer>) {
    progress = { ...progress, ...delta };
    report(progress);
    signal.throwIfAborted();
  }
  const { draft, key } = job;
  const { mediaType, recording, asset, version } = entries(draft, batch);
  const sha256 = await musicDigest(draft.file);
  signal.throwIfAborted();
  const recordingId = progress.recordingId || draft.recordingId || (await create(recording(), job.keys.recording));
  accepted({ recordingId });
  let versionId = progress.versionId || draft.versionId;
  if (!versionId) {
    const assetId = progress.assetId || (await create(asset(), job.keys.asset));
    accepted({ assetId });
    versionId = await create(version(assetId, recordingId), job.keys.version);
  }
  accepted({ versionId });
  const submission =
    progress.row ??
    (await call(
      'create',
      {
        recordingId,
        versionId,
        title: draft.title.trim(),
        sha256,
        byteCount: draft.file.size,
        mediaType,
        attribution: batch.attribution,
        source: batch.source,
        license: batch.license,
        rightsConfirmed: true,
      },
      key,
    ));
  accepted({ row: submission });
  await sendRecording(call, submission, draft.file, signal, (row) => accepted({ row }));
}
