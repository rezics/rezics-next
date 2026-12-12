import {
  visualNovelJournalLimits as limits,
  visualNovelJournalStatuses,
  type VisualNovelJournal,
  type VisualNovelJournalDraft,
  type VisualNovelJournalImport,
  type VisualNovelJournalSummary,
} from '@rezics/launcher-contract';
import { opendir, unlink, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join } from 'node:path';
import { readBounded, revisionOf as digest } from '../extensions/registry.ts';
import { pathOverlaps, type LocalInstance } from '../instances.ts';
import { checkLocalDirectory, fileInfo, isMissing, Locks, pathnameId, storagePath, writeJson } from '../storage.ts';

type WithNovel = <T>(id: string, work: (instance: LocalInstance) => Promise<T>) => Promise<T>;
type Entry = VisualNovelJournalSummary & { revision: string };
type Index = { rows: Map<string, Entry>; pending: Map<string, Entry> };
type Saved = VisualNovelJournalDraft & { instanceId: string; updatedAt: string };
const maxJournalBytes = 256 * 1024;
const maxIndexBytes = 16 * 1024 * 1024;
const maxRecoveryRecords = 16;
const damaged = 'The reading journal is damaged or missing. Restore the journal files before editing.';
const invalid = 'Choose a valid reading journal file.';
const revisionPattern = /^[0-9a-f]{64}$/u;
const changed = 'The journal changed. Reload the saved journal before editing again.';

function fields(value: unknown, ...keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key))
  )
    throw new Error(invalid);
  return value as Record<string, unknown>;
}

function statusAndRating(value: Record<string, unknown>) {
  const status = visualNovelJournalStatuses.find((status) => status === value.status);
  if (!status) throw new Error('Choose a reading status.');
  const { rating } = value;
  if (rating !== null && (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 10))
    throw new Error('Choose a whole rating from 1 to 10 or leave the journal unrated.');
  return { status, rating };
}

function validateDraft(value: unknown): VisualNovelJournalDraft {
  const draft = fields(value, 'status', 'rating', 'routes', 'notes');
  const { notes, routes } = draft;
  if (typeof notes !== 'string' || notes.length > limits.notes || notes.includes('\0'))
    throw new Error(`Use up to ${limits.notes} characters for private notes.`);
  if (!Array.isArray(routes) || routes.length > limits.routes) throw new Error(`Use up to ${limits.routes} routes.`);
  const names = new Set<string>();
  const checklist = Array.from(routes, (item) => {
    const { name, completed } = fields(item, 'name', 'completed');
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > limits.routeName ||
      /[\u0000-\u001f\u007f]/u.test(name) ||
      typeof completed !== 'boolean'
    )
      throw new Error('Enter a name for each route.');
    const key = name.trim().normalize().toLowerCase();
    if (names.has(key)) throw new Error('Give each route a different name.');
    names.add(key);
    return { name: name.trim(), completed };
  });
  return { ...statusAndRating(draft), notes, routes: checklist };
}

function summarize(saved: Saved): Entry {
  const { instanceId, status, rating, updatedAt, routes } = saved;
  return {
    instanceId,
    status,
    rating,
    updatedAt,
    completedRoutes: routes.filter((route) => route.completed).length,
    totalRoutes: routes.length,
    revision: digest(saved),
  };
}

function entry(value: unknown): Entry {
  const row = fields(
    value,
    'instanceId',
    'status',
    'rating',
    'updatedAt',
    'completedRoutes',
    'totalRoutes',
    'revision',
  );
  const { instanceId, updatedAt, completedRoutes, totalRoutes, revision } = row;
  if (
    typeof instanceId !== 'string' ||
    typeof updatedAt !== 'string' ||
    new Date(updatedAt).toISOString() !== updatedAt ||
    typeof completedRoutes !== 'number' ||
    typeof totalRoutes !== 'number' ||
    !Number.isInteger(completedRoutes) ||
    !Number.isInteger(totalRoutes) ||
    completedRoutes < 0 ||
    totalRoutes < completedRoutes ||
    totalRoutes > limits.routes ||
    typeof revision !== 'string' ||
    !revisionPattern.test(revision)
  )
    throw new Error(damaged);
  return {
    instanceId: pathnameId(instanceId),
    ...statusAndRating(row),
    updatedAt,
    completedRoutes,
    totalRoutes,
    revision,
  };
}

function rowsOf(value: unknown) {
  if (!Array.isArray(value)) throw new Error(damaged);
  const rows = new Map<string, Entry>();
  for (const item of value) {
    const row = entry(item);
    if (rows.has(row.instanceId)) throw new Error(damaged);
    rows.set(row.instanceId, row);
  }
  return rows;
}

async function json(file: string, limit: number): Promise<unknown> {
  const info = await fileInfo(file);
  if (!info) return undefined;
  if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw new Error(damaged);
  const bytes = await readBounded(file, limit);
  if (bytes.length !== info.size) throw new Error(damaged);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function journalPath(folder: string, revision: string) {
  return join(folder, `journal-${revision}.json`);
}

function serialize({ rows, pending }: Index) {
  const journals = [...rows.values()];
  const writing = [...pending.values()];
  const data = writing.length
    ? { version: 1, journals, writing, checksum: digest(journals, writing) }
    : { version: 1, journals, checksum: digest(journals) };
  if (Buffer.byteLength(JSON.stringify(data)) > maxIndexBytes) throw new Error('The reading journal index is full.');
  return data;
}

async function loadRecord(folder: string, instanceId: string, revision: string) {
  const value = await json(journalPath(folder, revision), maxJournalBytes);
  const { instanceId: owner, updatedAt, draft } = fields(value, 'instanceId', 'updatedAt', 'draft');
  if (owner !== instanceId || typeof updatedAt !== 'string' || new Date(updatedAt).toISOString() !== updatedAt)
    throw new Error(damaged);
  const data = { instanceId, updatedAt, ...validateDraft(draft) };
  const row = summarize(data);
  if (revision !== row.revision) throw new Error(damaged);
  return { journal: { ...data, revision }, row };
}

// A crash can leave either the next record awaiting publication or an old one awaiting cleanup.
// Validate the committed row first. A missing reference cannot be repaired by guessing from other files.
async function inspect(folder: string, instanceId: string, previous: Entry | undefined) {
  try {
    const committed = previous && (await loadRecord(folder, instanceId, previous.revision));
    if (committed && JSON.stringify(committed.row) !== JSON.stringify(previous)) throw new Error(damaged);
    let recovered: typeof committed;
    const records: string[] = [];
    if (previous) records.push(previous.revision);
    for await (const file of await opendir(folder)) {
      const revision = /^journal-([a-f0-9]{64})\.json$/u.exec(file.name)?.[1];
      if (!revision || revision === previous?.revision) continue;
      if (records.length >= maxRecoveryRecords) throw new Error(damaged);
      const candidate = await loadRecord(folder, instanceId, revision);
      records.push(revision);
      const time = Date.parse(candidate.row.updatedAt);
      if (previous && time < Date.parse(previous.updatedAt)) continue;
      if (recovered || (previous && time === Date.parse(previous.updatedAt))) throw new Error(damaged);
      recovered = candidate;
    }
    const journal: VisualNovelJournal = (recovered ?? committed)?.journal ?? {
      instanceId,
      revision: null,
      updatedAt: null,
      status: 'plan',
      rating: null,
      routes: [],
      notes: '',
    };
    return { journal, records, recovered: recovered?.row };
  } catch {
    throw new Error(damaged);
  }
}

// Footprints use a Subject ID. Multiple installations of one title can share this total.
async function recordedSeconds(root: string, subject: string): Promise<number> {
  const directory = join(root, 'footprints');
  await checkLocalDirectory(directory, 'footprints');
  const files = await opendir(directory).catch((error: unknown) => {
    if (!isMissing(error)) throw error;
  });
  let seconds = 0;
  if (!files) return seconds;
  async function durationFor(name: string) {
    const value = await json(join(directory, name), 1024);
    const row = fields(value, 'originId', 'targetId', 'startedAt', 'endedAt', 'durationSeconds');
    if (row.targetId !== subject) return 0;
    const duration = row.durationSeconds;
    if (
      row.originId !== name.slice(0, -5) ||
      typeof duration !== 'number' ||
      !Number.isInteger(duration) ||
      duration < 0 ||
      duration > 31 * 86400
    )
      throw new Error('Unavailable playtime.');
    return duration;
  }

  const batch: string[] = [];
  async function addBatch() {
    for (const duration of await Promise.all(batch.splice(0).map(durationFor))) seconds += duration;
  }
  for await (const file of files) {
    if (!file.isFile() || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\.json$/u.test(file.name)) continue;
    batch.push(file.name);
    if (batch.length === 8) await addBatch();
  }
  await addBatch();
  return seconds;
}

export class VisualNovelJournalStore {
  private readonly locks = new Locks();
  private readonly instances: string;
  private readonly indexFile: string;

  constructor(
    private readonly root: string,
    private readonly withNovel: WithNovel,
    private readonly footprintStatus: () => Promise<{ enabled: boolean }>,
  ) {
    this.instances = join(root, 'instances');
    this.indexFile = join(this.instances, '.visual-novel-journals.json');
  }

  private async index(): Promise<Index> {
    try {
      await checkLocalDirectory(this.instances, 'instances');
      const value = await json(this.indexFile, maxIndexBytes);
      if (value === undefined) return { rows: new Map(), pending: new Map() };
      const interrupted = value !== null && typeof value === 'object' && Object.hasOwn(value, 'writing');
      const { version, journals, checksum, writing } = fields(
        value,
        'version',
        'journals',
        'checksum',
        ...(interrupted ? ['writing'] : []),
      );
      if (version !== 1 || (interrupted ? digest(journals, writing) : digest(journals)) !== checksum)
        throw new Error(damaged);
      const rows = rowsOf(journals);
      const pending = rowsOf(interrupted ? writing : []);
      if (interrupted && !pending.size) throw new Error(damaged);
      for (const [id, target] of pending) {
        const previous = rows.get(id);
        if (previous && Date.parse(target.updatedAt) <= Date.parse(previous.updatedAt)) throw new Error(damaged);
      }
      return { rows, pending };
    } catch {
      throw new Error('The reading journal index is damaged. Restore it before editing.');
    }
  }

  private indexSnapshot() {
    // A reader must not race the file identity checks with publication from another installation.
    return this.locks.run('index', () => this.index());
  }

  // Call only with the installation lock followed by the index lock.
  private async current(id: string, index: Index) {
    const found = await inspect(join(this.instances, id), id, index.rows.get(id));
    const expected = index.pending.get(id);
    if (expected && found.recovered && JSON.stringify(expected) !== JSON.stringify(found.recovered))
      throw new Error(damaged);
    const interrupted = index.pending.delete(id);
    if (found.recovered) index.rows.set(id, found.recovered);
    if (interrupted || found.recovered) await writeJson(this.indexFile, serialize(index));
    return found;
  }

  private async saved(id: string) {
    return this.locks.run('index', async () => (await this.current(id, await this.index())).journal);
  }

  async list(): Promise<VisualNovelJournalSummary[]> {
    let index = await this.indexSnapshot();
    if (index.pending.size) {
      // Release the index lock before taking an installation lock. Archived games recover on restoration.
      for (const id of index.pending.keys()) {
        if (await fileInfo(join(this.instances, id))) await this.withNovel(id, () => this.saved(id));
      }
      index = await this.indexSnapshot();
    }
    return Array.from(index.rows.values(), ({ revision: _, ...summary }) => summary);
  }

  private async time(subjectId: string | undefined, requested: boolean) {
    if (!subjectId) return {};
    try {
      if (!(await this.footprintStatus()).enabled) return {};
      if (!requested) return { recordedSeconds: 'available' as const };
      const total = await recordedSeconds(this.root, subjectId);
      return (await this.footprintStatus()).enabled ? { recordedSeconds: total } : {};
    } catch {
      return requested ? { recordedSeconds: 'unavailable' as const } : {};
    }
  }

  async read(id: string, checkRecordedTime = false): Promise<VisualNovelJournal> {
    const { journal, subjectId } = await this.withNovel(pathnameId(id), async (instance) => ({
      journal: await this.saved(id),
      subjectId: instance.subjectId,
    }));
    return { ...journal, ...(await this.time(subjectId, checkRecordedTime)) };
  }

  async update(
    id: string,
    value: unknown,
    revision: string | null,
  ): Promise<VisualNovelJournal & { revision: string; updatedAt: string }> {
    const draft = validateDraft(value);
    return this.withNovel(pathnameId(id), (instance) =>
      this.locks.run('index', async () => {
        const folder = join(this.instances, id);
        const index = await this.index();
        const { journal: previous, records } = await this.current(id, index);
        if (revision !== previous.revision) throw new Error(changed);
        const updatedAt = new Date(
          Math.max(Date.now(), previous.updatedAt ? Date.parse(previous.updatedAt) + 1 : 0),
        ).toISOString();
        const saved = { instanceId: id, updatedAt, ...draft };
        const row = summarize(saved);
        // Make the affected installation discoverable without scanning every profile on library startup.
        index.pending.set(id, row);
        const pending = serialize(index);
        index.pending.delete(id);
        index.rows.set(id, row);
        const next = serialize(index);
        try {
          await writeJson(this.indexFile, pending);
          await writeJson(journalPath(folder, row.revision), { instanceId: id, updatedAt, draft });
          await writeJson(this.indexFile, next);
        } catch {
          // Never remove a complete record if its publication failed. Reconcile before accepting a retry.
          throw new Error('Could not finish saving the journal. Check available space and reload the journal.');
        }
        // Only an explicitly reviewed save retires older private records.
        for (const revision of records) await unlink(journalPath(folder, revision)).catch(() => {});
        return { ...saved, revision: row.revision, ...(await this.time(instance.subjectId, false)) };
      }),
    );
  }

  private async checkTransfer(file: string) {
    if (
      !isAbsolute(file) ||
      extname(file).toLowerCase() !== '.json' ||
      pathOverlaps(await storagePath(this.root), await storagePath(file))
    )
      throw new Error('Choose a JSON file outside the Launcher data folder.');
  }

  async preview(file: string): Promise<VisualNovelJournalImport> {
    await this.checkTransfer(file);
    try {
      const data = fields(await json(file, maxJournalBytes), 'format', 'version', 'title', 'draft');
      if (
        data.format !== 'rezics-visual-novel-journal' ||
        data.version !== 1 ||
        typeof data.title !== 'string' ||
        !data.title.trim() ||
        data.title.length > 120 ||
        data.title.includes('\0')
      )
        throw new Error(invalid);
      const raw = fields(data.draft, 'status', 'rating', 'notes', 'routes');
      const draft = validateDraft({ ...raw, notes: raw.notes ?? '' });
      return { title: data.title, draft: { ...draft, notes: raw.notes === null ? null : draft.notes } };
    } catch {
      throw new Error(invalid);
    }
  }

  async export(id: string, revision: string, includeNotes: boolean, file: string) {
    await this.checkTransfer(file);
    const data = await this.withNovel(pathnameId(id), async (instance) => {
      const saved = await this.saved(id);
      if (!saved.revision || saved.revision !== revision) throw new Error(changed);
      const { status, rating, routes, notes } = saved;
      return {
        format: 'rezics-visual-novel-journal',
        version: 1,
        title: instance.name,
        draft: { status, rating, routes, notes: includeNotes === true ? notes : null },
      };
    });
    try {
      await writeFile(file, JSON.stringify(data, null, 2), { flag: 'wx', flush: true, mode: 0o600 });
    } catch {
      throw new Error('Choose a new, writable JSON file. Existing files are kept.');
    }
  }
}
