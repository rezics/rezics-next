import { localCodeKey, openCode } from './local-otp';
import { decrypt, safeContent, summary } from './history';
import { indexVersion } from './credentials';
import { incomplete, position, root, type Append, type Log, type Reader, type Replica, type Rows } from './storage';
import type { Platform } from './ports';
import type { Batch, Commit, Profile } from './protocol';
import type { Content, Entry, HistoryPage, HistoryQuery, Moment, View } from './client';

type Point = Omit<Moment, 'entries'> & { ids: string[] };
type Pointer = { n: number; summary: string };
const counters = () => ({ 'v/': 0, 't/': 0, 's/': 0, 'x/': 0, 'invalid/': 0 });
// Older projections can carry invalid markers and deletion summaries derived from a particular suffix list.
const format = 2;
type Checkpoint = { format: number; length: number; latest?: string; heads: number; counts: ReturnType<typeof counters> };
type Projection = { checkpoint: Checkpoint; heads: Map<string, Entry> };
const index = (l: Log) => root(l) + 'i/';
const context = (profile: Profile, key: string) => JSON.stringify(['rezics-vault-local-index-v1', profile.id, key]);
const empty = (): Projection => ({ checkpoint: { format, length: 0, heads: 0, counts: counters() }, heads: new Map() });

async function seal(host: Platform, profile: Profile, key: string, value: unknown) {
  const [encoded] = await host.localIndex([[context(profile, key), JSON.stringify(value)]], false);
  return encoded!;
}
async function open<T>(host: Platform, profile: Profile, key: string, data: string): Promise<T> {
  const [plaintext] = await host.localIndex([[context(profile, key), data]], true);
  return JSON.parse(plaintext!);
}

export class Timeline {
  readonly profile: Profile;
  readonly directory: Replica['directory'];
  constructor(
    readonly reader: Reader,
    readonly host: Platform,
    readonly replica: Replica,
    readonly valid: () => boolean,
    readonly cache: Summaries = new Map(),
  ) {
    this.profile = reader.disk.profile!;
    this.directory = replica.directory;
  }
  check() {
    if (!this.valid()) throw Error('Vault changed. Try again.');
  }
  private get logs() {
    return [this.replica.pending, this.replica.commits];
  }
  private async pointer(l: Log, id: string) {
    const key = index(l) + 'v/' + id;
    const p = await this.reader.json<Pointer>(key);
    if (!p || p.n > l.length) return;
    return { l, key, p };
  }
  async find(id: string) {
    for (const l of this.logs) {
      const pointer = await this.pointer(l, id);
      if (pointer) return pointer;
    }
  }
  async describe(id: string) {
    const found = await this.find(id);
    if (!found) return;
    const e = await open<Entry>(this.host, this.profile, found.key, found.p.summary);
    if (e.id !== id) throw incomplete();
    return e;
  }
  async revision(id: string) {
    const found = await this.find(id);
    if (!found) return;
    const batch = await this.reader.batch(found.l, found.p.n);
    const revision = batch.revisions.find((r) => r.id === id);
    if (!revision) throw incomplete();
    return { batch, revision };
  }
  async entry(id: string): Promise<Entry | undefined> {
    this.check();
    let result: Entry | undefined;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      const row = await this.revision(id);
      if (!row) break;
      const entry = await decrypt(this.host, this.profile.id, this.directory, row.batch, row.revision);
      this.check();
      result ??= entry;
      if (entry.redacted || entry.item !== result.item) break;
      if (!entry.deleted) {
        const value = entry.value.kind === 'recovery' ? await this.withSpent(entry.value, entry.item) : entry.value;
        const opened = await openCode(this.host, this.reader, this.directory.id, entry.item, value);
        this.check();
        return { ...result, value: opened };
      }
      id = entry.restoredFrom ?? entry.parents[0] ?? '';
    }
    return result && { ...result, redacted: true };
  }
  async entries(ids: string[]) {
    const out: Entry[] = [];
    for (const id of ids) {
      const entry = await this.entry(id);
      if (entry) out.push(entry);
    }
    this.check();
    return out;
  }
  private async spent(l: Log, item: string) {
    const key = index(l) + 's/' + item;
    const row = await this.reader.get(key);
    return row ? open<string[]>(this.host, this.profile, key, row) : [];
  }
  async withSpent(value: Content, item: string) {
    if (!value.secret) return safeContent(value, []);
    const codes = new Set(value.spent ?? []);
    for (const l of this.logs) for (const code of await this.spent(l, item)) codes.add(code);
    return safeContent(codes.size ? { ...value, spent: [...codes] } : value, []);
  }
  private async load(l: Log): Promise<Projection> {
    const prefix = index(l);
    const data = await this.reader.get(prefix + 'done');
    if (!data) {
      if (l.length && (await this.reader.store.host.count(this.reader.manifest, prefix))) {
        await this.reader.store.cache(this.reader.disk, [], [], [prefix]);
      }
      return empty();
    }
    const checkpoint = await open<Checkpoint>(this.host, this.profile, prefix + 'done', data);
    if (checkpoint.format !== format || checkpoint.length > l.length) throw incomplete();
    const expected = { ...checkpoint.counts, 'm/': checkpoint.length };
    await Promise.all(
      Object.entries(expected).map(async ([suffix, total]) => {
        if ((await this.reader.store.host.count(this.reader.manifest, prefix + suffix)) !== total) throw incomplete();
      }),
    );
    const heads = new Map<string, Entry>();
    let after = '';
    for (;;) {
      this.check();
      const page = await this.reader.store.host.scan(this.reader.manifest, prefix + 'h/', after, 128);
      if (!page.length) break;
      const ids = page.map(([key]) => key.slice((prefix + 'h/').length));
      const values = await this.host.localIndex(
        page.map(([, row], i) => [context(this.profile, prefix + 'v/' + ids[i]), row]),
        true,
      );
      for (const [i, value] of values.entries()) {
        const e = JSON.parse(value) as Entry;
        if (e.id !== ids[i]) throw incomplete();
        heads.set(e.id, e);
      }
      if (page.length < 128) break;
      after = page.at(-1)![0];
    }
    if (heads.size !== checkpoint.heads) throw incomplete();
    return { checkpoint, heads };
  }

  // Each interval starts when a batch changes the item's set of heads and ends
  // at its next change. Several branches can be live in the same interval.
  private async extend(l: Log, prior: Projection, append?: Append): Promise<Projection> {
    if (prior.checkpoint.length === l.length) return prior;
    const prefix = index(l);
    const heads = new Map(prior.heads);
    const byItem = new Map<string, Set<string>>();
    function group(item: string) {
      let ids = byItem.get(item);
      if (!ids) byItem.set(item, (ids = new Set()));
      return ids;
    }
    for (const e of heads.values()) group(e.item).add(e.id);
    let n = prior.checkpoint.length;
    let latest = prior.checkpoint.latest;
    const counts = { ...prior.checkpoint.counts };
    const checkpoint = (): Checkpoint => ({ format, length: n, latest, heads: heads.size, counts });
    const changes = new Map<string, string | null>();
    const spent = new Map<string, Set<string>>();
    const recent = new Map<string, Entry>();
    const batches = append ? (append.batches as (Batch | Commit)[]) : this.reader.batches<Batch | Commit>(l, n);
    for await (const batch of batches) {
      this.check();
      const pos = position(++n);
      latest = batch.id;
      const point: Point = {
        id: batch.id,
        seq: 'seq' in batch ? batch.seq : null,
        created: batch.created,
        recorded: 'recorded' in batch ? batch.recorded : batch.created,
        actor: 'actor' in batch ? batch.actor : this.profile.id,
        device: 'device' in batch ? batch.device : '',
        ids: [],
      };
      const changed = new Set<string>();
      for (const r of batch.revisions) {
        let e = await decrypt(this.host, this.profile.id, this.directory, batch, r, !!append);
        this.check();
        if (e.invalid) {
          const key = prefix + 'invalid/' + e.item;
          if (!changes.has(key) && !(await this.reader.get(key))) {
            changes.set(key, '1');
            counts['invalid/']++;
          }
        }
        if (e.destroyed) changes.set(prefix + 'purge/' + e.item, '1');
        if (e.deleted && !e.destroyed) {
          const source = e.restoredFrom ?? e.parents[0];
          const parent = source && (recent.get(source) ?? (await this.describe(source)));
          e =
            parent && parent.item === e.item && !parent.redacted
              ? { ...e, value: parent.value, credential: parent.credential }
              : { ...e, redacted: true };
        }
        if (e.value.spent?.length) {
          let codes = spent.get(e.item);
          if (!codes) {
            const previous = await this.spent(l, e.item);
            if (!previous.length) counts['s/']++;
            spent.set(e.item, (codes = new Set(previous)));
          }
          for (const code of e.value.spent) codes.add(code);
        }
        e = summary(e);
        if (e.hasSecret && e.value.kind === 'password') {
          const parent = e.parents.length === 1 ? e.parents[0] : undefined;
          e = indexVersion(e, parent ? (recent.get(parent) ?? (await this.describe(parent))) : undefined);
        }
        recent.set(e.id, e);
        const key = prefix + 'v/' + e.id;
        const data = await seal(this.host, this.profile, key, e);
        counts['v/']++;
        changes.set(key, JSON.stringify({ n, summary: data }));
        for (const parent of e.parents) {
          if (heads.delete(parent)) {
            changes.set(prefix + 'h/' + parent, null);
            group(e.item).delete(parent);
          } else if (l.key === this.replica.pending.key) {
            const shadow = prefix + 'x/' + parent;
            if (!changes.has(shadow) && !(await this.reader.get(shadow))) {
              changes.set(shadow, String(n));
              counts['x/']++;
            }
          }
        }
        group(e.item).add(e.id);
        heads.set(e.id, e);
        changes.set(prefix + 'h/' + e.id, data);
        changed.add(e.item);
        if (e.item !== this.directory.id || e.invalid) point.ids.push(e.id);
      }
      counts['t/'] += changed.size;
      for (const item of changed) changes.set(prefix + 't/' + item + '/' + pos, JSON.stringify([...group(item)]));
      changes.set(prefix + 'm/' + pos, JSON.stringify(point));
      changes.set(prefix + 'a/' + point.actor, '1');
      if (point.device) changes.set(prefix + 'd/' + point.device, '1');
      if (n % 64 === 0 || n === l.length) {
        for (const [item, codes] of spent) {
          const key = prefix + 's/' + item;
          changes.set(key, await seal(this.host, this.profile, key, [...codes]));
        }
        const key = prefix + 'done';
        changes.set(key, await seal(this.host, this.profile, key, checkpoint()));
        const rows: Rows = [],
          remove: string[] = [];
        for (const [key, value] of changes) value === null ? remove.push(key) : rows.push([key, value]);
        this.check();
        if (append) append.index = { rows, remove };
        else await this.reader.store.cache(this.reader.disk, rows, remove);
        changes.clear();
        recent.clear();
        spent.clear();
      }
    }
    return { heads, checkpoint: checkpoint() };
  }

  async prepare(cache: Summaries, batch: Batch) {
    const log = this.replica.pending;
    const prior = cache.get(log.key) ?? (log.length ? await this.load(log) : empty());
    if (prior.checkpoint.length !== log.length) throw incomplete();
    const pending = { ...log, length: log.length + 1 };
    const append: Append = { log, batches: [batch] };
    const next = await this.extend(pending, prior, append);
    this.check();
    return { pending, append, next };
  }
  // Another installation can edit a title without having the key to reseal.
  // Its revision still uses the original reference. Erase only after indexing
  // every surviving version, including edits queued on this installation.
  private async purgeCodes() {
    const vault = this.directory.id;
    if (this.reader.disk.unsent?.some((group) => group.directory.id === vault)) return;
    const prefix = index(this.replica.commits) + 'purge/';
    const remove: string[] = [];
    for await (const [marker] of this.reader.scan(prefix)) {
      this.check();
      remove.push(marker);
      const item = marker.slice(prefix.length);
      const codes = localCodeKey(vault, item, '');
      const candidates = new Map<string, string>();
      for await (const [key] of this.reader.scan(codes, '', false, true)) {
        const id = key.slice(codes.length);
        if ((await this.describe(id))?.destroyed) candidates.set(id, key);
      }
      for (const log of this.logs) {
        if (!candidates.size) break;
        for await (const [, versions] of this.reader.scan(index(log) + 't/' + item + '/')) {
          this.check();
          for (const entry of await this.descriptions(log, JSON.parse(versions))) {
            if (!entry.deleted && entry.value.localOtp) candidates.delete(entry.value.localOtp.id);
          }
          if (!candidates.size) break;
        }
      }
      remove.push(...candidates.values());
    }
    this.check();
    if (remove.length) await this.reader.store.cache(this.reader.disk, [], remove);
  }
  async project(): Promise<View> {
    const { commits, pending } = this.replica;
    const previous = this.cache.get(commits.key);
    const ensure = async (l: Log) => {
      let prior = this.cache.get(l.key);
      if (!prior) {
        try {
          prior = await this.load(l);
        } catch (error) {
          this.check();
          if (!(await this.reader.get(index(l) + 'done'))) throw error;
          // Rebuild only the derived rows. Canonical records never disappear on cache failure.
          await this.reader.store.cache(this.reader.disk, [], [], [index(l)]);
          prior = empty();
        }
      }
      const result = await this.extend(l, prior);
      this.check();
      this.cache.set(l.key, result);
      return result;
    };
    const accepted = await ensure(commits),
      queued = await ensure(pending);
    if (accepted !== previous && commits.length) await this.purgeCodes();
    const rows = await this.combine([...accepted.heads.values()], [...queued.heads.values()], pending.length);
    let name = 'Shared vault';
    for (const row of rows) if (row.item === this.directory.id && !row.invalid) name = row.value.title;
    return {
      directory: this.directory,
      name,
      published: this.replica.published,
      queued: pending.length,
      heads: rows.filter((e) => !e.destroyed && (e.item !== this.directory.id || e.invalid)),
      latest: queued.checkpoint.latest ?? accepted.checkpoint.latest,
      total: commits.length + pending.length,
    };
  }
  private async combine(committed: Entry[], pending: Entry[], through: number) {
    if (!through) return committed;
    const prefix = index(this.replica.pending) + 'x/';
    const shadow = await this.reader.rows(committed.map((e) => prefix + e.id));
    return [...committed.filter((e) => !(Number(shadow.get(prefix + e.id)) <= through)), ...pending];
  }
  private async locate(id: string) {
    for (const l of this.logs) {
      const n = Number(await this.reader.get(root(l) + 'q/' + id));
      if (n >= 1 && n <= l.length) return { l, n };
    }
    throw Error('This point in history is no longer available.');
  }
  private async descriptions(log: Log, ids: string[]) {
    const results: Entry[] = [];
    for (let i = 0; i < ids.length; i += 128) {
      this.check();
      const keys = ids.slice(i, i + 128).map((id) => index(log) + 'v/' + id);
      const pointers = await this.reader.rows(keys);
      const values = await this.host.localIndex(
        keys.map((key) => {
          const raw = pointers.get(key);
          if (!raw) throw incomplete();
          const p = JSON.parse(raw) as Pointer;
          if (p.n < 1 || p.n > log.length) throw incomplete();
          return [context(this.profile, key), p.summary] as [string, string];
        }),
        true,
      );
      if (values.length !== keys.length) throw incomplete();
      for (const value of values) {
        const entry = JSON.parse(value) as Entry;
        if (entry.id !== ids[results.length]) throw incomplete();
        results.push(entry);
      }
    }
    return results;
  }
  async at(id: string): Promise<Entry[]> {
    const { l, n } = await this.locate(id);
    const { commits, pending } = this.replica;
    const through = l === pending ? n : 0;
    const snapshot = async (log: Log, end: number) => {
      if (!end) return [];
      const projection = this.cache.get(log.key) ?? (await this.load(log));
      if (projection.checkpoint.length !== log.length) throw incomplete();
      const heads = [...projection.heads.values()];
      const visible = (entry: Entry) => entry.item !== this.directory.id || entry.invalid;
      if (end === log.length) return heads.filter(visible);
      const items = [...new Set(heads.map((e) => e.item))];
      const rows: Entry[] = [];
      for (let start = 0; start < items.length; start += 32) {
        this.check();
        const interval = new Map<string, string>();
        const hits = await Promise.all(
          items.slice(start, start + 32).map(async (item) => {
            const prefix = index(log) + 't/' + item + '/';
            const [hit] = await this.reader.store.host.scan(
              this.reader.manifest,
              prefix,
              prefix + position(end + 1),
              1,
              true,
            );
            return { item, ids: hit ? (JSON.parse(hit[1]) as string[]) : [] };
          }),
        );
        for (const { item, ids } of hits) for (const id of ids) interval.set(id, item);
        for (const e of await this.descriptions(log, [...interval.keys()])) {
          if (e.item !== interval.get(e.id)) throw incomplete();
          if (visible(e)) rows.push(e);
        }
      }
      return rows;
    };
    const result = await this.combine(
      await snapshot(commits, l === commits ? n : commits.length),
      await snapshot(pending, through),
      through,
    );
    this.check();
    return result;
  }
  async choices() {
    const actors = new Set<string>(),
      devices = new Set<string>();
    for (const l of this.logs) {
      for (const [name, set] of [
        ['a/', actors],
        ['d/', devices],
      ] as const) {
        for await (const [key] of this.reader.scan(index(l) + name, '', false, true)) set.add(key.split('/').at(-1)!);
      }
    }
    this.check();
    return { actors: [...actors], devices: [...devices] };
  }
  async moment(id: string): Promise<Moment> {
    const { l, n } = await this.locate(id);
    const row = await this.reader.json<Point>(index(l) + 'm/' + position(n));
    if (!row || row.id !== id) throw incomplete();
    const { ids, ...point } = row;
    const entries = await this.descriptions(l, ids);
    this.check();
    return { ...point, entries };
  }
  async history(query: HistoryQuery): Promise<HistoryPage> {
    const { pending, commits } = this.replica;
    const page: HistoryPage = { moments: [] };
    const materialize = async (log: Log, points: Point[]) => {
      const all = await this.descriptions(
        log,
        points.flatMap((point) => point.ids),
      );
      let offset = 0;
      return points.map(({ ids, ...m }) => {
        const entries = all.slice(offset, offset + ids.length);
        offset += ids.length;
        return { ...m, entries };
      });
    };
    if (query.selected) page.selected = await this.moment(query.selected);
    for (const l of [pending, commits]) {
      if (l === pending && (query.stream === 'accepted' || (query.cutoff !== undefined && this.replica.published)))
        continue;
      if (l === commits && query.stream === 'pending') continue;
      const offset = l === pending ? commits.length : 0;
      const end = Math.min((query.before ?? Infinity) - offset, l.length + 1);
      if (end <= 1) continue;
      const prefix = index(l) + (query.item ? 't/' + query.item + '/' : 'm/');
      const points: Point[] = [];
      for await (const [key, json] of this.reader.scan(prefix, prefix + position(end), true, !!query.item)) {
        this.check();
        const m = query.item
          ? await this.reader.json<Point>(index(l) + 'm/' + key.slice(prefix.length))
          : (JSON.parse(json) as Point);
        if (!m) throw incomplete();
        if ((query.device && m.device !== query.device) || (query.actor && m.actor !== query.actor)) continue;
        if (query.cutoff !== undefined && !(Date.parse(m.recorded) <= query.cutoff)) continue;
        if (page.moments.length + points.length === 50) {
          page.next = offset + Number(key.slice(prefix.length)) + 1;
          break;
        }
        points.push(m);
      }
      page.moments.push(...(await materialize(l, points)));
      if (page.next) break;
    }
    this.check();
    return page;
  }
  async isHead(id: string) {
    for (const l of this.logs) {
      if (await this.reader.get(index(l) + 'h/' + id)) return true;
      if (await this.reader.get(index(l) + 'x/' + id)) return false;
    }
    return false;
  }
  async invalid(item?: string) {
    for (const l of this.logs) {
      const prefix = index(l) + 'invalid/';
      if (
        item
          ? !!(await this.reader.get(prefix + item))
          : (await this.reader.store.host.scan(this.reader.manifest, prefix, '', 1)).length > 0
      )
        return true;
    }
    return false;
  }
}
export type Summaries = Map<string, Projection>;
