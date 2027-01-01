import { isApplicationDataValue, type ApplicationDataRecord } from '@rezics/client';
import { rezicsSubjectIdPattern } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  typedShelves,
  type AssetEntry,
  type AssetPage,
  type CloudApi,
  type OwnedPage,
  type PlatformChoice,
  type SourceChoice,
  type SourceReview,
} from '../shared/library-cloud';
import type { CloudContext } from './cloud-context';
import { type ProjectAsset, copyProjectAsset, reviewProjectAsset } from './asset-project';
import { sourceReader } from './library-source-reader';

const key = { kind: 'sources', id: 'default' } as const;
const expired = () => new Error('Reopen Library sources for the current account.');
type Cursor = { ticket: string; source: string; value: string };

function cursor(source: string, value: string | null): Cursor | undefined {
  return value ? { source, value, ticket: randomUUID() } : undefined;
}

function resume(previous: Cursor | undefined, source: string, ticket?: string) {
  if (ticket === undefined) return;
  if (!previous || ticket !== previous.ticket || previous.source !== source)
    throw new Error('Return to the first page of this source.');
  return previous.value;
}

type Review = {
  accountId: string;
  request: string;
  cancel: AbortController;
  signal: AbortSignal;
  reader: ReturnType<typeof sourceReader>;
  handle: string;
  selected: SourceChoice[];
  base: (ApplicationDataRecord<'sources'> & { writable: boolean }) | undefined;
  assets: AssetEntry[];
  assetFile?: ProjectAsset | undefined;
  assetNext?: Cursor | undefined;
  platforms: PlatformChoice[];
  ownedNext?: Cursor | undefined;
  directory: SourceChoice[];
  directoryNext?: Cursor | undefined;
  pageNext?: Cursor | undefined;
  busy: boolean;
};

function preview({ handle, base, selected }: Review): SourceReview {
  const saved = base
    ? {
        revision: base.revision,
        writable: base.writable,
        ids: base.value?.sources.map(({ id }) => id) ?? [],
      }
    : null;
  return { handle, selected, saved };
}

export function createCloud(ctx: CloudContext, fetcher: typeof fetch = globalThis.fetch) {
  let current: Review | undefined;

  function abandonRendererRequests() {
    current?.cancel.abort();
    current = undefined;
  }

  function check(review: Review) {
    if (review !== current || review.signal.aborted || ctx.currentAccount()?.accountId !== review.accountId)
      throw expired();
  }

  async function useReview<T>(handle: string, action: (review: Review) => Promise<T>): Promise<T> {
    const review = current;
    if (!review || handle !== review.handle || review.busy) throw expired();
    check(review);
    review.busy = true;
    try {
      const result = await action(review);
      check(review);
      return result;
    } finally {
      review.busy = false;
    }
  }

  const handlers: CloudApi = {
    async openLibrarySources(accountId, saved, request) {
      const account = ctx.currentAccount();
      if (
        !account ||
        typeof request !== 'string' ||
        !rezicsSubjectIdPattern.test(request) ||
        typeof accountId !== 'string' ||
        !rezicsSubjectIdPattern.test(accountId) ||
        accountId !== account.accountId ||
        typeof saved !== 'boolean'
      )
        throw expired();
      abandonRendererRequests();
      const cancel = new AbortController();
      const signal = AbortSignal.any([account.signal, cancel.signal]);
      const reader = sourceReader(ctx, { accountId, signal }, fetcher);
      const review: Review = {
        accountId,
        request,
        cancel,
        signal,
        reader,
        handle: randomUUID(),
        selected: [],
        directory: [],
        assets: [],
        platforms: [],
        base: undefined,
        busy: true,
      };
      current = review;
      try {
        if (saved) {
          const base = await ctx.sync.read(accountId, key);
          check(review);
          if (base.value !== null && !isApplicationDataValue('sources', base.value)) throw expired();
          review.base = base;
          const sources = base.value?.sources ?? [];
          for (let start = 0; start < sources.length; start += 4) {
            review.selected.push(...(await Promise.all(sources.slice(start, start + 4).map(reader.describe))));
            check(review);
          }
        }
        check(review);
        review.busy = false;
        return preview(review);
      } catch {
        if (current === review) abandonRendererRequests();
        throw new Error('Could not load saved sources. Check application data access or browse temporarily.');
      }
    },

    async closeLibrarySources(request) {
      if (current && current.request === request) abandonRendererRequests();
    },

    async searchLibraryPlatforms(handle, text, cursor) {
      return useReview(handle, async (review) => {
        const page = await review.reader.platforms(text, cursor);
        review.platforms = page.matches;
        review.ownedNext = undefined;
        return page;
      });
    },

    async readLibraryAssets(handle, continuation) {
      return useReview<AssetPage>(handle, async (review) => {
        const previous = continuation === undefined ? undefined : review.assetNext;
        const after = resume(previous, previous?.source ?? '', continuation);
        review.assets = [];
        review.assetFile = undefined;
        const result = await review.reader.assets(previous?.source, after);
        check(review);
        if (result.status !== 'ready') {
          review.assetNext = previous;
          return result;
        }
        if (!result.collectionId) throw expired();
        review.assets = result.entries;
        review.assetNext = cursor(result.collectionId, result.next);
        return { status: 'ready', entries: result.entries, next: review.assetNext?.ticket ?? null };
      });
    },

    async openLibraryAsset(handle, subjectId) {
      return useReview(handle, async (review) => {
        const asset = review.assets.find((row) => row.subjectId === subjectId);
        if (!asset) throw expired();
        await ctx.core.openCatalogueSubject(asset.subjectId);
      });
    },

    async reviewLibraryAsset(handle, subjectId) {
      return useReview(handle, async (review) => {
        const asset = review.assets.find((row) => row.subjectId === subjectId);
        if (!asset || (asset.type !== 'rezics:AssetVersion' && asset.type !== 'rezics:PackageRelease'))
          throw new Error('Choose a saved version or release on this page.');
        review.assetFile = undefined;
        const file = await ctx.pickAssetPath('file');
        check(review);
        if (!file) return null;
        const selected = await reviewProjectAsset(asset, file, review.reader, review.signal);
        check(review);
        review.assetFile = selected;
        return selected.review;
      });
    },

    async discardAssetReview(handle, ticket) {
      if (current && current.handle === handle && current.assetFile?.review.ticket === ticket)
        current.assetFile = undefined;
    },

    async addAssetToProject(handle, ticket) {
      return useReview(handle, async (review) => {
        const selected = review.assetFile;
        if (!selected || selected.review.ticket !== ticket) throw new Error('Choose the local file again.');
        const destination = await ctx.pickAssetPath('project');
        check(review);
        if (review.assetFile !== selected) throw expired();
        if (!destination) return null;
        review.assetFile = undefined;
        try {
          return await copyProjectAsset(selected, destination, review.signal);
        } catch {
          throw new Error(
            'Could not copy the reviewed file. Check for changes and choose a writable project outside the source folder.',
          );
        }
      });
    },

    async readOwnedGames(handle, platformId, continuation) {
      return useReview<OwnedPage>(handle, async (review) => {
        if (!review.platforms.some(({ id }) => id === platformId))
          throw new Error('Select a platform from the current search.');
        const after = resume(review.ownedNext, platformId, continuation);
        const result = await review.reader.owned(platformId, after);
        if (result.status !== 'ready') {
          if (result.status !== 'preparing' || !continuation) review.ownedNext = undefined;
          return result;
        }
        review.ownedNext = cursor(platformId, result.page.next);
        return { status: 'ready', page: { ...result.page, next: review.ownedNext?.ticket ?? null } };
      });
    },

    async listLibraryCollections(handle, continuation) {
      return useReview(handle, async (review) => {
        const after = resume(review.directoryNext, 'directory', continuation);
        const result = await review.reader.directory(after);
        review.directory = result.status === 'ready' ? result.choices : [];
        if (result.status !== 'preparing' || !continuation)
          review.directoryNext = cursor('directory', result.status === 'ready' ? result.next : null);
        if (result.status !== 'ready') return result;
        return { ...result, next: review.directoryNext?.ticket ?? null };
      });
    },

    async selectLibrarySources(handle, ids) {
      return useReview(handle, async (review) => {
        const options = new Map(
          [...typedShelves, ...review.directory, ...review.selected].map((choice) => [choice.source.id, choice]),
        );
        if (!Array.isArray(ids) || ids.length > 32 || new Set(ids).size !== ids.length)
          throw new Error('Choose up to 32 different sources.');
        const selected = Array.from(ids, (id) => {
          const choice = options.get(id);
          if (!choice) throw new Error('Choose a source on this page.');
          return choice;
        });
        review.handle = randomUUID();
        review.platforms = [];
        review.ownedNext = undefined;
        review.selected = selected;
        review.pageNext = undefined;
        return preview(review);
      });
    },

    async readLibrarySource(handle, id, continuation) {
      return useReview(handle, async (review) => {
        const selected = review.selected.find(({ source }) => source.id === id);
        if (!selected) throw new Error('Select this source before reading it.');
        const after = resume(review.pageNext, id, continuation);
        const result = await review.reader.page(selected.source, after);
        review.selected = review.selected.map((choice) => (choice === selected ? result.choice : choice));
        review.directory = review.directory.filter((choice) => choice.source.id !== id);
        if (result.choice.problem !== 'preparing' || !continuation) review.pageNext = cursor(id, result.next);
        return { ...result, next: review.pageNext?.ticket ?? null };
      });
    },

    async saveLibrarySources(handle, ...extra: unknown[]) {
      if (extra.length) throw expired();
      return useReview<SourceReview | 'queued'>(handle, async (review) => {
        const { accountId, base } = review;
        if (!base?.writable) throw expired();
        const original = base.value?.sources ?? [];
        if (
          original.length === review.selected.length &&
          original.every((source, index) => source.id === review.selected[index]?.source.id)
        )
          throw new Error('Change your selection before saving.');
        const grant = await ctx.authorize(['app_data:write']).catch(() => null);
        check(review);
        if (!grant || grant.accountId !== accountId || grant.signal.aborted)
          throw new Error('Review application data write access for this device.');
        const sources = review.selected.map(({ source }) => source);
        const value = sources.length ? { sources } : null;
        try {
          const { writable: _, ...record } = base;
          await ctx.sync.enqueue(accountId, record, value);
        } catch {
          throw new Error('Could not queue this revision. Check the sync queue and reload saved sources.');
        }
        // Consume the review before sending. Only the queued command can retry its key.
        review.base = undefined;
        check(review);
        if (grant.signal.aborted) return 'queued';
        try {
          const result = await ctx.sync.flush(accountId, key);
          if (result?.kind !== key.kind || result.id !== key.id || !isDeepStrictEqual(value, result.value))
            return 'queued';
          review.base = { ...base, value, revision: result.revision, generation: result.generation };
          return preview(review);
        } catch {
          return 'queued';
        }
      });
    },
  };
  return { handlers, abandonRendererRequests };
}
