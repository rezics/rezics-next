import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { act } from 'react';
import type {
  CommunityKind,
  CommunityRegion,
  CommunityThread,
  SubjectCommunity,
} from '../src/features/pages/subject-community';
import { GLOBAL } from '../src/features/pages/subject-ratings';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

test('Subject discussion and review summaries keep native read destinations and order while withholding non-admitted actions', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/fr/subjects/subject/reviews' });
  const reads: string[] = [];
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    location: window.location,
    ResizeObserver: window.ResizeObserver,
    matchMedia: window.matchMedia.bind(window),
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: (async (input: RequestInfo | URL) => {
      reads.push(String(input));
      throw new Error('Supplied community summaries must not fetch additional data');
    }) as typeof fetch,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const { createRoot } = await import('react-dom/client');
  const { SubjectCommunityRegion, SubjectCommunityContext } =
    await import('../src/features/pages/subject-community-view');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
  const require = createRequire(import.meta.url);
  const storybook = createRequire(require.resolve('storybook/test'));
  const { default: userEvent } = await import(storybook.resolve('@testing-library/user-event'));
  const { within } = await import(storybook.resolve('@testing-library/dom'));
  const user = userEvent.setup({ document: window.document });
  const previousLocale = getLocale();
  const locale = 'fr';
  const options = { locale } as const;
  const subject = { id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e4', label: 'Les lectures & العودة' };
  const now = '2026-11-02T12:00:00.000Z';
  const longTitle = `Zulu ${'longunbrokentitle'.repeat(18)} العربية`;
  const longSummary = `Résumé ${'تفاصيلSansEspaces'.repeat(12)} & <ordinary text> fin.`;
  const threads: CommunityThread[] = [
    {
      id: 'thread /+?=#版%',
      title: longTitle,
      boardId: 'board /+?=#版%',
      authorId: 'mira',
      createdAt: '2026-11-02T11:00:00.000Z',
      summary: longSummary,
      licence: 'MIT',
      voteCitation: {
        questionId: '01a17a3b-0884-721b-91ef-d7ffd7bb58e5',
        units: 0,
        revision: 2,
      },
      reactions: { upvote: 4, downvote: 1 },
      viewerReaction: 'upvote',
    },
    {
      id: 'second',
      title: null,
      boardId: 'another-board',
      authorId: 'missing',
      createdAt: '2026-11-02T11:30:00.000Z',
      summary: '',
      licence: 'MIT',
      voteCitation: null,
      reactions: {},
    },
    {
      id: 'third',
      title: 'Alpha last',
      boardId: 'third-board',
      authorId: 'handle-only',
      createdAt: '2026-10-24T00:00:00.000Z',
      summary: 'The final supplied row.',
      licence: 'MIT',
    },
  ];
  const authors: SubjectCommunity['authors'] = {
    mira: {
      id: 'mira',
      kind: 'actor',
      handle: 'mira-books',
      displayName: 'Mira العودة',
      state: 'active',
      automated: false,
      operatorId: null,
    },
    'handle-only': {
      id: 'handle-only',
      kind: 'actor',
      handle: 'lecteur',
      displayName: null,
      state: 'active',
      automated: false,
      operatorId: null,
    },
  };
  const original = structuredClone({ threads, authors });
  const cursor = 'native:/+?=&版%';
  const node = 'reviews /+?=&版%';
  const ready: CommunityRegion = {
    state: 'ready',
    threads,
    next: cursor,
    context: {
      subjectId: subject.id,
      subjectLabel: subject.label,
      place: { kind: 'global', id: GLOBAL },
    },
    reactionsAsOf: { epoch: 1, position: '1' },
  };
  const fullHref = (kind: CommunityKind) =>
    `/fr/subjects/${subject.id}/lectures/${kind === 'review' ? 'reviews' : 'discussion'}?context=public&cursor=previous&node=old`;
  const primaryHrefs = [
    '/fr/threads/thread%20%2F%2B%3F%3D%23%E7%89%88%25/zulu',
    '/fr/threads/second/thread',
    '/fr/threads/third/alpha-last',
  ];
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  host.dir = 'rtl';
  const root = createRoot(host);
  const navigations: string[] = [];
  host.addEventListener('click', (event) => {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a');
    if (!anchor) return;
    event.preventDefault();
    navigations.push(anchor.getAttribute('href')!);
  });
  let observation = 0;
  const show = async (kind: CommunityKind, paged: boolean, region: CommunityRegion = ready, href = fullHref(kind)) => {
    await act(async () =>
      root.render(
        <SubjectCommunityContext.Provider
          value={{ regions: { [kind]: region }, authors, now, sourceKey: `native-observation-${++observation}` }}
        >
          <SubjectCommunityRegion
            id="community"
            kind={kind}
            region={region}
            authors={authors}
            now={now}
            subject={subject}
            locale={locale}
            href={href}
            paged={paged}
            node={node}
          />
        </SubjectCommunityContext.Provider>,
      ),
    );
  };
  const rows = () => [...host.querySelectorAll('section > ul > li')];
  const slot = (name: string) => host.querySelector<HTMLAnchorElement>(`[data-slot="${name}"]`);
  const activate = async (link: HTMLAnchorElement) => {
    link.focus();
    expect(document.activeElement).toBe(link);
    const count = navigations.length;
    await act(async () => user.keyboard('{Enter}'));
    expect(navigations.slice(count)).toEqual([link.getAttribute('href')!]);
  };

  try {
    setLocale(locale, { reload: false });
    for (const kind of ['discussion', 'review'] as const) {
      const review = kind === 'review';
      const paged = review;
      await show(kind, paged);
      const canvas = within(host);
      const heading = canvas.getByRole('heading', {
        level: 2,
        name: review ? m.subject_reviews({}, options) : m.subject_discussion({}, options),
      });
      expect(host.querySelector('section')?.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(host.textContent).toContain(
        m.subject_community_context_current({ subject: subject.label, place: m.prq_global({}, options) }, options),
      );
      expect(slot('see-all')?.getAttribute('href')).toBe(paged ? undefined : fullHref(kind));
      const next = new URL(slot('community-next')!.href);
      if (paged) {
        expect([...next.searchParams]).toEqual([
          ['context', 'public'],
          ['cursor', cursor],
          ['node', node],
        ]);
      } else {
        expect(slot('community-next')!.getAttribute('href')).toBe(fullHref(kind));
      }

      const supplied = rows();
      expect(supplied).toHaveLength(threads.length);
      const fallback = review ? m.board_feed_open_thread({}, options) : m.threads_untitled({}, options);
      for (const [index, row] of supplied.entries()) {
        const name = threads[index]!.title ?? fallback;
        const primary = within(row).getByRole('link', { name, exact: true });
        expect(primary.getAttribute('href')).toBe(primaryHrefs[index]!);
        const activity = row.querySelector<HTMLAnchorElement>('a[href$="#thread-posts-heading"]')!;
        expect(activity.getAttribute('href')).toBe(`${primaryHrefs[index]}#thread-posts-heading`);
        expect(row.querySelector('a a, a[href$="#reply"], [data-slot="community-actions"]')).toBeNull();
        for (const link of row.querySelectorAll<HTMLAnchorElement>('a[href]')) {
          expect(link.pathname === primaryHrefs[index] || link.pathname.startsWith('/fr/@')).toBe(true);
        }
        if (index === 0) {
          await activate(primary);
          await activate(activity);
        }
      }
      const first = supplied[0]!;
      const author = within(first).getByRole('link', { name: 'Mira العودة', exact: true });
      expect(author.getAttribute('href')).toBe('/fr/@mira-books');
      await activate(author);
      expect(first.textContent).toContain(longSummary);
      expect(supplied[1]!.textContent).toContain(m.thread_author_unknown({}, options));
      expect(within(supplied[2]!).getByRole('link', { name: '@lecteur' }).getAttribute('href')).toBe('/fr/@lecteur');

      // The observation admits public totals, but grants no viewer command or personal reaction.
      expect(first.querySelector('output')?.textContent).toBe('3');
      expect(supplied[1]!.querySelector('output')?.textContent).toBe('0');
      expect(host.querySelector('[data-slot="reactions"] button:not([disabled])')).toBeNull();
      expect(host.textContent).not.toContain(
        m.subject_community_your_reaction({ reaction: m.reaction_upvote({}, options) }, options),
      );
      expect(slot('community-entry-start')).toBeNull();
      if (review) {
        const citation = first.querySelector('[data-slot="review-citation"]')!;
        const disclosure = citation.closest('details')!;
        await act(async () => disclosure.querySelector('summary')!.click());
        expect(disclosure.open).toBe(true);
        expect(citation.textContent).toContain(
          m.thread_provenance_vote(
            { units: '0', questionId: threads[0]!.voteCitation!.questionId, revision: '2' },
            options,
          ),
        );
        expect(citation.textContent).toContain(m.search_review_historical_question_unavailable({}, options));
        expect(supplied[1]!.textContent).toContain(m.thread_provenance_unscored({}, options));
        expect(supplied[2]!.textContent).toContain(m.subject_community_citation_unavailable({}, options));
      } else {
        expect(first.textContent).toContain('MIT');
      }

      await show(kind, true, { ...ready, threads: threads.toReversed(), next: null, reactionsAsOf: null });
      expect(rows()[0]!.textContent).toContain('Alpha last');
      expect(rows()[2]!.textContent).toContain(longTitle);
      expect(rows()[2]!.querySelector('output')?.textContent).not.toBe('3');
      expect(slot('community-next')).toBeNull();
      await show(kind, true, { ...ready, threads: [], next: cursor });
      expect(host.textContent).toContain(m.subject_community_continue({}, options));
      expect(new URL(slot('community-next')!.href).searchParams.get('cursor')).toBe(cursor);
      expect(slot('community-entry')).toBeNull();
      await show(kind, false, { ...ready, threads: [], next: null });
      expect(host.textContent).toContain(
        review ? m.subject_reviews_empty({}, options) : m.subject_threads_empty({}, options),
      );
      expect(slot('community-next')).toBeNull();
      expect(slot('community-entry')).toBeNull();

      await show(kind, paged, { state: 'unavailable' });
      expect(slot('retry')?.getAttribute('href')).toBe(
        paged ? fullHref(kind) : '?context=public&cursor=previous&node=old',
      );
      await show(kind, paged, { state: 'closed' });
      expect(canvas.getByRole('status').textContent).toBe(m.platform_closed_message({}, options));
      expect(host.querySelector('a, button')).toBeNull();
    }
    expect({ threads, authors }).toEqual(original);
    expect(reads).toEqual([]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    setLocale(previousLocale, { reload: false });
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
}, 30_000);

test('an anonymous review keeps its recorded target, citation and reply link across duplicate occurrences', async () => {
  const { communityCharacter, communityThread, communityThreadPage, communitySubject } =
    await import('../src/kernel/fake/subject-community');
  const { composedCommunityRegion } = await import('../src/features/pages/subject-community');
  const { SubjectCommunityPreview } = await import('../src/features/pages/subject-community-preview');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { m } = await import('../src/paraglide/messages.js');
  const native = communityThread('review', false, communityCharacter);
  if (native.card?.state !== 'current') throw new Error('Expected a readable native review');
  const parent = '01a1a000-0000-7000-8000-000000000098';
  const row = {
    ...native,
    reviewContext: {
      target: {
        state: 'available',
        subject: {
          id: communitySubject.id,
          kind: 'work',
          label: { value: 'Reviewed work · 星の王子さま', language: 'ja' },
        },
      },
      citation: { state: 'withheld' },
    },
    card: {
      ...native.card,
      comments: { state: 'withheld' },
      parentContext: { kind: 'reply', parent: { state: 'removed', id: parent } },
    },
  };
  const missing = { ...row };
  Reflect.deleteProperty(missing, 'reactions');
  const region = composedCommunityRegion(
    {
      status: 200,
      body: communityThreadPage('review', communityCharacter, [row, row, { ...row, reactions: {} }, missing], null),
    },
    { kind: 'subjectThreads', id: communityCharacter.id, place: GLOBAL, threadKind: 'review', limit: 20 },
  );
  if (region.state !== 'ready') throw new Error('Expected admitted review region');
  expect(region.context.subjectId).toBe(communityCharacter.id);
  expect(region.context.source).toEqual({ partition: 1, epoch: 1, position: '1' });
  expect(new Set(region.threads.map((item) => item.rowKey)).size).toBe(4);
  expect(region.threads.map((item) => item.position)).toEqual([0, 1, 2, 3]);
  const first = region.threads[0]!;
  expect(first.viewerReaction).toBeUndefined();
  expect(first.nativeCard?.comments).toEqual({ state: 'withheld' });
  expect(region.threads[2]!.reactions).toEqual({});
  expect(region.threads[3]!.reactions).toBeUndefined();
  expect(first.voteCitation).toEqual(native.firstPost.voteCitation);
  expect(first.licence).toBe('MIT');
  const locale = 'zh-Hant';
  const html = renderToStaticMarkup(<SubjectCommunityPreview kind="review" thread={first} locale={locale} />);
  expect(html).toContain(m.search_review_historical_question_unavailable({}, { locale }));
  expect(html).toContain('data-vote-revision="2"');
  expect(html).toContain('data-units="14"');
  expect(html).toContain(`/subjects/${communitySubject.id}`);
  expect(html).toContain('Reviewed work · 星の王子さま');
  expect(html).toContain(`post=${parent}`);
});
