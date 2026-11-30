import { EXPORT_PRIVACY, SUBJECT_ID, type ExportArtifact, type ExportRecord } from './contract';

type SourceReference = { provider: string; recordId: string };
type PersonalNote = {
  note: string;
  subject: { id: string; href: string };
  sourceRecords: SourceReference[];
};

/** Project a completed native capture using the account ID from the current authenticated visit. */
export function createPersonalNotesArtifact(
  records: readonly ExportRecord[],
  ownerAccountId: string,
  selectedSubjectIds: readonly string[],
): ExportArtifact | null {
  if (!ownerAccountId || selectedSubjectIds.length === 0) return null;

  const selected = new Set(selectedSubjectIds.map((id) => id.toLowerCase()));
  const notes = new Map<string, PersonalNote>();

  for (const record of records) {
    if (record.section !== 'annotations' || record.accountId !== ownerAccountId) continue;
    const { note, subjectId } = record;
    if (typeof subjectId !== 'string' || !SUBJECT_ID.test(subjectId)) continue;
    const subjectKey = subjectId.toLowerCase();
    if (!selected.has(subjectKey) || typeof note !== 'string' || !note.trim()) continue;
    notes.set(subjectKey, {
      note,
      subject: { id: subjectId, href: `https://rezics.com/subjects/${subjectId}` },
      sourceRecords: [],
    });
  }

  if (notes.size === 0) return null;

  for (const record of records) {
    if (record.section !== 'provenance' || record.accountId !== ownerAccountId) continue;
    const { subjectId, observation } = record;
    if (typeof subjectId !== 'string') continue;
    const note = notes.get(subjectId.toLowerCase());
    if (!note || !observation || typeof observation !== 'object' || Array.isArray(observation)) continue;
    const { provider, recordId } = observation;
    if (typeof provider === 'string' && provider && typeof recordId === 'string' && recordId) {
      note.sourceRecords.push({ provider, recordId });
    }
  }

  const body = {
    format: 'rezics-personal-notes',
    version: 1,
    privacy: EXPORT_PRIVACY,
    notes: [...notes.values()],
  };
  return {
    filename: 'rezics-personal-notes.json',
    mediaType: 'application/json',
    bytes: new TextEncoder().encode(JSON.stringify(body, null, 2)),
  };
}
