import {
  EXPORT_PRIVACY,
  SUBJECT_ID,
  type ExportArtifact,
  type ExportManifest,
  type ExportRecord,
  type ExportSection,
} from './contract';

type PersonalNote = {
  note: string;
  subject: { id: string; href: string };
  sourceRecords: { provider: string; recordId: string }[];
};

export function readOwnedPersonalNote(record: ExportRecord | null, owner: string) {
  if (record?.section !== 'annotations' || record.accountId !== owner) return null;
  const { note, subjectId } = record;
  if (typeof subjectId !== 'string' || !SUBJECT_ID.test(subjectId) || typeof note !== 'string' || !note.trim()) {
    return null;
  }
  return { note, subjectId };
}

/** Project the selected rows of the existing, verified capture. */
export function createPersonalNotesArtifact(
  manifest: ExportManifest,
  readRecord: (section: ExportSection, row: number) => ExportRecord | null,
  owner: string,
  selectedRows: readonly number[],
): ExportArtifact | null {
  const notes = new Map<string, PersonalNote>();
  for (const row of new Set(selectedRows)) {
    const selected = readOwnedPersonalNote(readRecord('annotations', row), owner);
    if (!selected) return null;
    const { note, subjectId } = selected;
    notes.set(subjectId.toLowerCase(), {
      note,
      subject: { id: subjectId, href: `https://rezics.com/subjects/${subjectId}` },
      sourceRecords: [],
    });
  }
  if (notes.size === 0) return null;

  for (let row = 0; row < manifest.sectionTotals.provenance.rows; row++) {
    const record = readRecord('provenance', row);
    if (record?.section !== 'provenance' || record.accountId !== owner || typeof record.subjectId !== 'string')
      continue;
    const note = notes.get(record.subjectId.toLowerCase());
    const { observation } = record;
    if (!note || !observation || typeof observation !== 'object' || Array.isArray(observation)) continue;
    const { provider, recordId } = observation;
    if (typeof provider === 'string' && provider && typeof recordId === 'string' && recordId) {
      note.sourceRecords.push({ provider, recordId });
    }
  }

  const body = { format: 'rezics-personal-notes', version: 1, privacy: EXPORT_PRIVACY, notes: [...notes.values()] };
  return {
    filename: 'rezics-personal-notes.json',
    mediaType: 'application/json',
    bytes: new TextEncoder().encode(JSON.stringify(body, null, 2)),
  };
}
