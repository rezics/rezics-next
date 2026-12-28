import { decodeLibraryArchive, LIBRARY_ARCHIVE_LIMITS } from '../../../services/kernel/src/library/library-archive.ts';
import { localBytes } from '../../local-file.ts';

const [before, after, ...subjects] = process.argv.slice(2);
if (
  !before ||
  !after ||
  !subjects.length ||
  subjects.length > 100 ||
  new Set(subjects).size !== subjects.length ||
  subjects.some((id) => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
)
  throw new Error('Choose two private Library archives and 1–100 distinct exact Subject IDs.');

async function selection(file: string) {
  const archive = decodeLibraryArchive(await localBytes(file, LIBRARY_ARCHIVE_LIMITS().uploadBytes));
  const labels = new Map<string, string>();
  const selected = new Map(subjects.map((subject) => [subject, new Map<string, string>()]));
  for (const row of archive.records) {
    if (row.section === 'labels') labels.set(String(row.label_id), String(row.normalized_name));
    if (row.section === 'assignments') {
      const id = String(row.label_id);
      selected.get(String(row.subject_id))?.set(id, labels.get(id)!);
    }
  }
  return { capturedAt: archive.manifest.capturedAt, selected };
}

const first = await selection(before);
const second = await selection(after);
const names = new Map<string, { before: string | null; after: string | null }>();
const rows = subjects.map((subjectId) => {
  const old = first.selected.get(subjectId)!;
  const current = second.selected.get(subjectId)!;
  const labels = Array.from(new Set([...old.keys(), ...current.keys()]), (id) => {
    // A label may be shared across all selected editions. Emit the names just once.
    const name = names.get(id) ?? { before: null, after: null };
    name.before ??= old.get(id) ?? null;
    name.after ??= current.get(id) ?? null;
    names.set(id, name);
    return {
      id,
      state: !old.has(id)
        ? 'added'
        : !current.has(id)
          ? 'removed'
          : old.get(id) === current.get(id)
            ? 'kept'
            : 'renamed',
    };
  });
  return { subjectId, labels };
});
console.log(
  JSON.stringify({ before: first.capturedAt, after: second.capturedAt, names: Object.fromEntries(names), rows }),
);
