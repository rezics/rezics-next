import { captureSource, clip, sourceAddress } from '@rezics/web-clipper';
import { highlightError, highlightLimit, location, savedText } from './highlights';
import { readingParts, researchSet, type ResearchSet, type SavedClip } from './saved';
import { validPlace } from './position';
import { passageFormat } from './reading';
import { setLimit } from './selection';

const backupFormat = 'rezics-clip-library-1';
export const maxBytes = 16 * 1024 * 1024;
export const maxClips = 5000;
export const maxSets = 1000;
export const capacity =
  'The backup and resulting library must each fit within 5,000 clips, 1,000 sets and 16 MiB. Nothing changed.';
export type Library = { clips: SavedClip[]; sets: ResearchSet[] };
type Copy = Omit<SavedClip, 'id' | 'revision' | 'highlightDraft'>;
export type Backup = {
  format: typeof backupFormat;
  clips: Copy[];
  sets: { name: string; members: number[] }[];
};

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid record.');
}

function text(value: unknown, max: number) {
  requireValid(typeof value === 'string' && value.length <= max);
  return value;
}

function date(value: string) {
  requireValid(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(text(value, 24)));
  requireValid(new Date(value).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value));
  return value;
}

// Project both sides in the same order. No device keys, revisions or arbitrary file fields cross the boundary.
function copyOf(item: Copy): Copy {
  const { mode, quote, reading, highlights, identifiers, subjectId, subjectTie } = item;
  requireValid(['article', 'selection', 'template', 'citation'].includes(mode));
  const url = text(item.url, 4096);
  requireValid(sourceAddress(captureSource(url)) === url);
  const title = text(item.title, 512);
  requireValid(title.trim());
  const author = text(item.author, 512);
  const site = text(item.site, 512);
  const published = text(item.published, 512);
  const captured = date(item.captured);
  requireValid(Array.isArray(identifiers) && identifiers.length <= 12);
  requireValid(subjectId === '' || /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(text(subjectId, 36)));
  requireValid(subjectTie === undefined || typeof subjectTie === 'boolean');
  const markdown = text(item.markdown, 1_000_000);
  requireValid(mode === 'citation' ? !markdown && !reading : markdown.trim());
  let passage = null;
  if (mode === 'selection') {
    requireValid(quote && text(quote.exact, 32_768).trim());
    passage = { exact: quote.exact, prefix: text(quote.prefix, 64), suffix: text(quote.suffix, 64) };
    const rebuilt = clip(
      { kind: 'reading', mode, quote: passage, title, author, site, published, parts: [], metadata: [] },
      url,
      captured,
    );
    requireValid(markdown === rebuilt.markdown);
  } else requireValid(quote === null);

  const body = savedText(item);
  const parts = readingParts(body);
  if (reading !== undefined) {
    requireValid(validPlace(reading, body, parts));
    date(reading.added);
  }
  if (highlights !== undefined) {
    requireValid(Array.isArray(highlights) && highlights.length <= highlightLimit);
    requireValid(highlights.every((mark) => typeof mark.note === 'string') && !highlightError(body, highlights));
    for (const { start, end } of highlights) {
      const { offset, part } = location(parts, start);
      requireValid(end <= offset + parts[part]!.length);
    }
  }
  return {
    mode,
    title,
    author,
    site,
    published,
    captured,
    url,
    markdown,
    quote: passage,
    identifiers: identifiers.map(({ source, value }) => ({ source: text(source, 64), value: text(value, 256) })),
    originalTitle: item.originalTitle === undefined ? undefined : text(item.originalTitle, 512),
    note: text(item.note, 32_768),
    tags: text(item.tags, 256),
    subjectId,
    subjectHint: item.subjectHint === undefined ? undefined : text(item.subjectHint, 4096),
    subjectTie,
    reading: reading && { added: reading.added, part: reading.part, start: reading.start, finished: reading.finished },
    highlights: highlights?.map(({ start, end, note }) => ({ start, end, note })),
  };
}

function validate(input: Backup): Backup {
  if (!Array.isArray(input?.clips) || !Array.isArray(input.sets) || !input.clips.length)
    throw Error('Choose a Connect backup with saved clips.');
  if (input.clips.length > maxClips || input.sets.length > maxSets) throw Error(capacity);
  const clips = input.clips.map((item, i) => {
    try {
      return copyOf(item);
    } catch {
      throw Error('Cannot transfer clip ' + (i + 1) + '. Check its source, saved text and reading details.');
    }
  });
  const keys = new Set<string>();
  const sets = input.sets.map((set, i) => {
    try {
      const { name, members } = set;
      requireValid(Array.isArray(members) && members.length <= setLimit);
      requireValid(members.every((n) => Number.isInteger(n) && n >= 0 && n < clips.length));
      const canonical = researchSet(text(name, 80), members.map(String));
      requireValid(!keys.has(canonical.key) && canonical.name === name);
      keys.add(canonical.key);
      return { name, members };
    } catch {
      throw Error('Invalid or incomplete set ' + (i + 1) + '. Check its name and members.');
    }
  });
  return { format: backupFormat, clips, sets };
}

export function createBackup(library: Library) {
  if (!library.clips.length) throw Error('No saved clips yet. You can restore from another browser.');
  const positions = new Map(library.clips.map(({ id }, i) => [id, i]));
  const sets = library.sets.map(({ name, ids }) => ({
    name,
    members: ids.map((id) => {
      const position = positions.get(id);
      if (position === undefined) throw Error('Open “' + name + '” and remove missing clips before backing up.');
      return position;
    }),
  }));
  const backup = validate({ format: backupFormat, clips: library.clips, sets });
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
  if (blob.size > maxBytes) throw Error(capacity);
  return { backup, blob };
}

// Project by membership, never by the order or contents of a results page.
export function createSetBackup(set: ResearchSet, records: ReadonlyMap<string, SavedClip>) {
  let bytes = recordBytes(set);
  const clips = set.ids.map((id, i) => {
    const clip = records.get(id);
    if (!clip || clip.id !== id) throw Error('Clip ' + (i + 1) + ' is missing. Repair the set before backing up.');
    bytes += recordBytes(clip);
    if (bytes > maxBytes) throw Error(capacity);
    return clip;
  });
  return createBackup({ clips, sets: [set] });
}

export async function readBackup(file: File): Promise<Backup> {
  if (file.size > maxBytes) throw Error(capacity);
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  } catch {
    throw Error('Cannot read this backup. Choose a complete JSON file and try again.');
  }
  if (data?.format === passageFormat) throw Error('This is a shared passage. Open it in Read later.');
  if (data?.format !== backupFormat) throw Error('Choose a supported Connect clip library backup (.json).');
  return validate(data);
}

const encoder = new TextEncoder();
export function recordBytes(item: SavedClip | ResearchSet) {
  return encoder.encode(JSON.stringify(item)).byteLength;
}

export function libraryVersion({ clips, sets }: Library) {
  return JSON.stringify([clips.map((c) => [c.id, c.revision]), sets.map((s) => [s.key, s.revision])]);
}

export function planRestore(backup: Backup, local: Library) {
  const additions: Library = { clips: [], sets: [] };
  const available = new Map<string, string[]>();
  const sources = new Set<string>();
  for (const clip of local.clips) {
    const key = JSON.stringify(copyOf(clip));
    const ids = available.get(key) ?? [];
    ids.push(clip.id);
    available.set(key, ids);
    sources.add(clip.url);
  }

  // Pair identical occurrences one to one in device key order, including the new keys.
  // Otherwise the second import could reverse two indistinguishable members of an ordered set.
  const positions = new Map<string, number[]>();
  backup.clips.forEach((clip, i) => {
    const key = JSON.stringify(clip);
    const indices = positions.get(key) ?? [];
    indices.push(i);
    positions.set(key, indices);
  });
  const ids: string[] = [];
  const status: string[] = [];
  for (const [key, indices] of positions) {
    const existing = available.get(key) ?? [];
    const matches = new Set(existing);
    while (existing.length < indices.length) existing.push(crypto.randomUUID());
    existing.sort();
    indices.forEach((index, n) => {
      const id = existing[n]!;
      ids[index] = id;
      const clip = backup.clips[index]!;
      if (matches.has(id)) status[index] = 'Already here';
      else {
        status[index] = sources.has(clip.url) ? 'Keep both' : 'Add';
        additions.clips.push({ ...clip, id, revision: 1 });
      }
    });
  }

  const taken = new Map(local.sets.map((set) => [set.key, set]));
  const used = new Set<string>();
  const reserved = new Set(backup.sets.map((set) => set.name.normalize().toLowerCase()));
  const sets = backup.sets.map(({ name, members }) => {
    const order = members.map((i) => ids[i]!);
    let label = name;
    for (let n = 1; ; n++) {
      const key = label.normalize().toLowerCase();
      if (!used.has(key) && (n === 1 || !reserved.has(key))) {
        const existing = taken.get(key);
        if (!existing || JSON.stringify(existing.ids) === JSON.stringify(order)) {
          used.add(key);
          const record = existing ?? researchSet(label, order);
          if (!existing) additions.sets.push(record);
          return { record, add: !existing };
        }
      }
      const suffix = ' (' + (n + 1) + ')';
      const stem = name
        .slice(0, 80 - suffix.length)
        .replace(/[\uD800-\uDBFF]$/, '')
        .trimEnd();
      label = stem + suffix;
    }
  });
  if (local.clips.length + additions.clips.length > maxClips || local.sets.length + additions.sets.length > maxSets)
    throw Error(capacity);
  let bytes = 0;
  for (const records of [local.clips, local.sets, additions.clips, additions.sets]) {
    for (const record of records) {
      bytes += recordBytes(record);
      if (bytes > maxBytes) throw Error(capacity);
    }
  }
  return { version: libraryVersion(local), additions, status, sets };
}

export type Restore = ReturnType<typeof planRestore>;
