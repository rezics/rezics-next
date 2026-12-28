import type {
  VisualNovelCatalogApi,
  VisualNovelCatalogDetails,
  VisualNovelCatalogEntry,
  VisualNovelCatalogPage,
} from '@rezics/launcher-contract';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { CatalogRequestError, getJson } from '../catalog.ts';
import { readBounded, revisionOf } from '../extensions/registry.ts';
import type { Instances } from '../instances.ts';
import { fileInfo, pathnameId, writeJson, type Locks } from '../storage.ts';

const plain = (max: number) =>
  v.pipe(
    v.string(),
    v.maxLength(max),
    v.regex(/^[^\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]*$/u),
    v.trim(),
  );
const name = v.pipe(plain(300), v.minLength(1));
const vndbId = v.pipe(plain(13), v.regex(/^v[1-9]\d{0,11}$/u));
const producerId = v.pipe(plain(13), v.regex(/^p[1-9]\d{0,11}$/u));

function releaseDate(value: string) {
  if (!value || value === 'TBA') return true;
  if (!/^[1-9]\d{3}(?:-\d{2}(?:-\d{2})?)?$/u.test(value)) return false;
  const full = value + (value.length === 4 ? '-01-01' : value.length === 7 ? '-01' : '');
  const date = new Date(full);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(full);
}

const details = v.strictObject({
  title: name,
  originalTitle: plain(300),
  developer: plain(600),
  released: v.pipe(plain(10), v.check(releaseDate)),
  vndbId: v.union([v.literal(''), vndbId]),
  developerIds: v.pipe(
    plain(480),
    v.check((value) => {
      if (!value) return true;
      const ids = value.split(',').map((id) => id.trim());
      return ids.length <= 32 && ids.length === new Set(ids).size && ids.every((id) => v.is(producerId, id));
    }),
  ),
});

function validated(value: unknown): VisualNovelCatalogDetails {
  const parsed = v.safeParse(details, value);
  if (!parsed.success) {
    const field = parsed.issues[0]?.path?.[0]?.key;
    if (field === 'released') throw new Error('Use a valid release date (YYYY, YYYY-MM, YYYY-MM-DD) or TBA.');
    if (field === 'vndbId') throw new Error('Enter a VNDB ID such as v17, or leave it blank.');
    if (field === 'developerIds') throw new Error('Enter distinct developer IDs such as p1, p2, or leave them blank.');
    throw new Error('Check the catalog title and text fields.');
  }
  return parsed.output;
}

export interface VisualNovelCatalogSource {
  search(query: string, signal: AbortSignal, page: number): Promise<VisualNovelCatalogPage>;
}

const response = v.object({
  more: v.boolean(),
  results: v.pipe(
    v.array(
      v.object({
        id: vndbId,
        title: name,
        titles: v.pipe(v.array(v.object({ main: v.boolean(), title: name })), v.maxLength(128)),
        released: v.nullable(plain(10)),
        developers: v.pipe(v.array(v.object({ id: producerId, name })), v.maxLength(32)),
      }),
    ),
    v.maxLength(8),
  ),
});

export function vndbSource(fetcher: typeof fetch): VisualNovelCatalogSource {
  return {
    async search(query, signal, page) {
      const exact = v.is(vndbId, query);
      try {
        const raw = await getJson(fetcher, new URL('https://api.vndb.org/kana/vn'), signal, {
          filters: [exact ? 'id' : 'search', '=', query],
          fields: 'title,titles{main,title},developers{id,name},released',
          sort: exact ? 'id' : 'searchrank',
          results: 8,
          page,
        });
        signal.throwIfAborted();
        const { results, more } = v.parse(response, raw);
        if (exact && more) throw new Error('Invalid exact VNDB result.');
        if (new Set(results.map((item) => item.id)).size !== results.length) throw new Error('Duplicate VNDB result.');
        const matches = results.map((item) => {
          const original = item.titles.filter((title) => title.main);
          if (original.length !== 1 || (exact && item.id !== query)) throw new Error('Invalid VNDB result.');
          return validated({
            vndbId: item.id,
            title: item.title,
            originalTitle: original[0]!.title,
            developer: item.developers.map((dev) => dev.name).join(', '),
            developerIds: item.developers.map((dev) => dev.id).join(', '),
            released: item.released ?? '',
          });
        });
        return { matches, more };
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof CatalogRequestError && error.status === 429) {
          throw new Error('VNDB is limiting searches. Try again in a few minutes.');
        }
        throw new Error('Could not read VNDB results. Try a different title or enter details manually.');
      }
    },
  };
}

export function createVisualNovelCatalog(
  instances: Pick<Instances, 'visualNovel' | 'directory'>,
  locks: Locks,
  fetcher: typeof fetch,
  source = vndbSource(fetcher),
): VisualNovelCatalogApi {
  async function load(id: string) {
    await instances.visualNovel(id);
    const file = join(instances.directory(id), 'visual-novel-catalog.json');
    let value: VisualNovelCatalogDetails | null = null;
    if (await fileInfo(file)) {
      try {
        const bytes = await readBounded(file, 16 * 1024);
        value = validated(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
      } catch {
        throw new Error(
          'The local catalog file is damaged or unavailable. Check visual-novel-catalog.json in the instance profile.',
        );
      }
    }
    return { file, entry: snapshot(id, value) };
  }

  function snapshot(id: string, value: VisualNovelCatalogDetails | null): VisualNovelCatalogEntry {
    return { revision: revisionOf(id, value), details: value };
  }

  return {
    readVisualNovelCatalog(id) {
      return locks.run('instance:' + pathnameId(id), async () => (await load(id)).entry);
    },
    saveVisualNovelCatalog(id, value, revision) {
      return locks.run('instance:' + pathnameId(id), async () => {
        const { file, entry } = await load(id);
        if (entry.revision !== revision) throw new Error('Catalog details changed. Reload them before saving.');
        const next = value === null ? null : validated(value);
        if (next) await writeJson(file, next);
        else if (entry.details) await unlink(file);
        return snapshot(id, next);
      });
    },
    async searchVisualNovelCatalog(input, signal = AbortSignal.timeout(20_000), page = 1) {
      const query = v.safeParse(v.pipe(plain(120), v.minLength(1)), input);
      if (!query.success || /\\|^(?:[a-z]:|\.{0,2}\/|~\/)|:\/\//iu.test(query.output)) {
        throw new Error('Search by title or VNDB ID. Do not include paths or URLs.');
      }
      if (!Number.isSafeInteger(page) || page < 1 || (page !== 1 && v.is(vndbId, query.output)))
        throw new Error('Restart the VNDB search.');
      signal.throwIfAborted();
      const results = await source.search(query.output, signal, page);
      signal.throwIfAborted();
      return results;
    },
  };
}
