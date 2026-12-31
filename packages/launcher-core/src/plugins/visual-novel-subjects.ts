import { createKernelClient } from '@rezics/client';
import { localeChain, pickText } from '@rezics/composition';
import {
  maxVisualNovelSubjectQueryLength,
  rezicsSubjectIdPattern,
  videoGameType,
  type VisualNovelSubjectMatch,
  type VisualNovelSubjectPage,
} from '@rezics/launcher-contract';
import { searchCatalogueSubjects } from '../catalogue-subjects.ts';
import { humanText } from '../storage.ts';

const linkPrefix = /^(?:https?:|file:|(?:[a-z][a-z0-9+.-]*:)?\/\/)/i;
const subjectPath = /^(?:\/[a-z0-9-]+)?\/(?:subjects|id)\/([^/]+)(?:\/|$)/i;

function requestOptions(signal?: AbortSignal) {
  signal?.throwIfAborted();
  const deadline = AbortSignal.timeout(15_000);
  return {
    fetch: {
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      redirect: 'error' as const,
      credentials: 'omit' as const,
      cache: 'no-store' as const,
    },
  };
}

export function createVisualNovelSubjects(endpoint: string, website: URL, locale = 'en', fetcher?: typeof fetch) {
  const url = new URL(endpoint);
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') || '/';
  const client = createKernelClient(url.href.replace(/\/$/, ''), fetcher ? { fetch: fetcher } : {});
  const languages = [...new Set([...localeChain(locale), 'ja', 'zh-Hans'])];

  function match({
    id,
    type,
    labels,
  }: {
    id: string;
    type: string;
    labels: Record<string, string>;
  }): VisualNovelSubjectMatch | null {
    const title = pickText(labels, locale).text.trim();
    return type === videoGameType && title ? { id, type, title } : null;
  }

  async function search(input: string, signal?: AbortSignal, cursor?: string): Promise<VisualNovelSubjectPage> {
    const query = humanText(input, maxVisualNovelSubjectQueryLength, 'search title or link');
    signal?.throwIfAborted();
    let id = query;
    if (linkPrefix.test(query) || query.startsWith('/')) {
      const link = URL.parse(query, website);
      if (!link || link.origin !== website.origin || link.username || link.password) return { matches: [], next: null };
      id = subjectPath.exec(link.pathname)?.[1] ?? '';
      if (!rezicsSubjectIdPattern.test(id)) return { matches: [], next: null };
    }
    // A classification correction must never break a reviewed game link.
    if (rezicsSubjectIdPattern.test(id)) {
      if (cursor !== undefined) throw new Error('An exact Subject lookup has no next page.');
      const subject = await read(id, signal);
      return { matches: subject ? [subject] : [], next: null };
    }
    const title = humanText(query, 120, 'search title');
    try {
      return await searchCatalogueSubjects(
        client,
        title,
        { types: [videoGameType], saved: 'visual-novel/all' },
        locale,
        languages,
        requestOptions(signal).fetch.signal,
        cursor,
      );
    } catch {
      signal?.throwIfAborted();
      throw new Error('REZICS visual novel search is unavailable.');
    }
  }

  async function read(input: string, signal?: AbortSignal): Promise<VisualNovelSubjectMatch | null> {
    if (!rezicsSubjectIdPattern.test(input)) return null;
    const id = input.toLowerCase();
    const result = await client.subjects({ id }).get(requestOptions(signal));
    signal?.throwIfAborted();
    if (result.status === 404) return null;
    const subject = result.data?.subject;
    if (!subject) throw new Error('Could not read the linked REZICS title.');
    return subject.id === id ? match(subject) : null;
  }

  return { search, read };
}
