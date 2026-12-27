import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fireEvent, within } from '@testing-library/dom';
import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from './post-reading-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { questionListReturn } from '../src/threads/publication-return';
import { subjectPublicationReturn } from '../src/features/pages/subject-community-navigation';
import { readSubjectDiscussion } from '../src/features/pages/subject-discussion-read';
import { SubjectDiscussionView } from '../src/features/pages/subject-discussion-view';
import {
  communityCurrentEntry,
  communitySubject as subject,
  communityThread,
  communityThreadPage,
} from '../src/kernel/fake/subject-community';

const realm = {
  id: '01900000-0000-7000-8000-000000000002',
  title: 'Reading Circle',
  visibility: 'public' as const,
  official: true,
  includeInFeed: true,
};
const quoteId = '01900000-0000-7000-8000-000000000003';
const address = `/en/subjects/${subject.id}/the-little-prince`;
const publicationDate = '2026-10-24T00:00:00.000Z';
const entry = communityCurrentEntry('discussion', subject, PAGE_GLOBAL_CONTEXT);
const direct = communityThread('discussion');
const review = communityThread('review');
const question = { ...communityThread('discussion', true), question: true as const };

const resultRow = (kind: 'discussion' | 'review' | 'question', thread: typeof direct) => ({
  kind,
  source: 'direct',
  thread,
  publishedAt: publicationDate,
  context: communityThreadPage(thread.kind, subject, [], null).context,
});

function feedClient(responses: { feed: unknown; realms?: unknown; status?: number; realmAuthoring?: boolean }) {
  const requests: URL[] = [];
  const client = createKernelClient('http://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      if (url.pathname.endsWith('/community-realms'))
        return responses.realms ? Response.json(responses.realms) : Response.json({}, { status: 503 });
      if (url.pathname.endsWith('/community'))
        return Response.json(responses.feed, { status: responses.status ?? 200 });
      if (url.pathname.endsWith('/threads') && responses.realmAuthoring) {
        const advice = communityCurrentEntry('discussion', subject, realm.id);
        const page = communityThreadPage('discussion', subject, [], null, realm.id, advice);
        return Response.json({
          ...page,
          context: { ...page.context, place: { ...page.context.place, title: realm.title } },
        });
      }
      return Response.json({ accounts: [] });
    }) as typeof fetch,
  });
  return { client, requests };
}

test('mixed Subject community deduplicates cards, carries independent continuations and links exact resources', async () => {
  const { client, requests } = feedClient({
    feed: {
      entries: [
        resultRow('discussion', direct),
        resultRow('discussion', direct),
        resultRow('review', review),
        resultRow('question', {
          ...question,
          card: {
            ...question.card,
            acceptedAnswer: {
              postId: question.firstPost.id,
              revisionId: question.firstPost.revisionId,
              excerpt: 'An opening cannot answer itself.',
            },
          },
        }),
        { kind: 'quotation', id: quoteId, publishedAt: publicationDate, label: 'The fox speaks' },
      ],
      entry,
      next: 'next-feed',
    },
    realms: { realms: [realm], next: 'next-realm' },
  });
  const visitHref = `${address}/discussion?communityCursor=current-feed&realmsCursor=current-realm`;
  const read = await readSubjectDiscussion(client, {
    id: subject.id,
    locale: 'en',
    view: 'discussion',
    communityCursor: 'current-feed',
    realmsCursor: 'current-realm',
  });
  const query = requests.find((request) => request.pathname.endsWith('/community'))!.searchParams;
  expect(Object.fromEntries(query)).toMatchObject({ kind: 'all', cursor: 'current-feed' });
  expect(query.has('replyStatus')).toBe(false);
  expect(requests.find((request) => request.pathname.endsWith('/community-realms'))?.searchParams.get('cursor')).toBe(
    'current-realm',
  );
  expect(read.feed.state).toBe('ready');
  if (read.feed.state !== 'ready') throw new Error('Expected a mixed feed');
  expect(read.feed.items.map(({ kind }) => kind)).toEqual(['discussion', 'review', 'question', 'quotation']);
  const html = renderToStaticMarkup(
    <SubjectDiscussionView
      read={read}
      view="discussion"
      base={address}
      visitHref={visitHref}
      subjectId={subject.id}
      locale="en"
    />,
  );
  expect(html).toMatch(/<h1[^>]*>Discussion<\/h1>/);
  expect(html).not.toContain(`href="${visitHref.replaceAll('&', '&amp;')}"`);
  const answer = direct.card.acceptedAnswer!;
  expect(html).toContain(`href="/en/posts/${answer.postId}/revisions/${answer.revisionId}"`);
  expect(html).toContain(answer.excerpt!);
  expect(html).not.toContain('An opening cannot answer itself.');
  expect(requests.some((url) => /\/(?:posts|threads)\//.test(url.pathname))).toBe(false);
  expect(html).toContain('href="#subject-community-realms"');
  expect(html.indexOf('data-feed-kind="discussion"')).toBeLessThan(html.indexOf('id="subject-community-realms"'));
  expect(html).toContain(`href="${address}/questions"`);
  expect(html).toContain(`href="${address}/questions?realm=${realm.id}"`);
  expect(html).toContain(`href="${address}/quotations"`);
  expect(html).toContain(`/en/realms/${realm.id}`);
  expect(html).toContain(
    `/subjects/${quoteId}/the-fox-speaks/quotations?returnTo=${encodeURIComponent(`${visitHref}#subject-community-feed`)}`,
  );
  expect(html).toContain('communityCursor=next-feed&amp;realmsCursor=current-realm#subject-community-feed');
  expect(html).toContain('communityCursor=current-feed&amp;realmsCursor=next-realm#subject-community-realms');
});

test('active Discussion keeps the visible reply and both windows without carrying public activity', async () => {
  const latestReply = { postId: '01900000-0000-7000-8000-000000000007', at: '2026-10-24T09:15:00.000Z' };
  const { client, requests } = feedClient({
    feed: {
      entries: [
        resultRow('question', question),
        {
          ...resultRow('discussion', direct),
          activity: { replyStatus: 'unaccepted', latestReply },
        },
      ],
      next: 'older',
      entry,
    },
    realms: { realms: [realm], next: null },
  });
  const read = await readSubjectDiscussion(
    client,
    {
      id: subject.id,
      locale: 'en',
      view: 'discussion',
      sort: 'active',
      communityCursor: 'seen',
      realmsCursor: 'clubs',
    },
    'Bearer permitted-reader',
  );
  const query = requests.find((url) => url.pathname.endsWith('/community'))!.searchParams;
  expect(Object.fromEntries(query)).toMatchObject({ kind: 'discussion', sort: 'active', cursor: 'seen' });
  expect(read.feed).toMatchObject({
    state: 'ready',
    items: [{ kind: 'discussion', activity: { replyStatus: 'unaccepted', latestReply } }],
  });
  expect(JSON.stringify(read)).not.toContain('2026-10-24T11:25:00.000Z');
  const visitHref = `${address}/discussion?sort=active&communityCursor=seen&realmsCursor=clubs`;
  const html = renderToStaticMarkup(
    <SubjectDiscussionView
      read={read}
      view="discussion"
      base={address}
      visitHref={visitHref}
      subjectId={subject.id}
      locale="en"
    />,
  );
  expect(html).not.toContain('data-feed-kind="question"');
  expect(html).toContain(`post=${latestReply.postId}`);
  const back = `${visitHref}#subject-replies-${direct.id}`;
  expect(html).toContain(`subjectReturn=${encodeURIComponent(back)}`);
  expect(subjectPublicationReturn(back, [subject.id], 'en', direct.id)).toBe(back);
  expect(html).toContain('sort=active&amp;communityCursor=older&amp;realmsCursor=clubs#subject-community-feed');
});

test('Questions asks only for directly related questions and preserves the selected Realm on publishing return', async () => {
  const { client, requests } = feedClient({
    feed: {
      entries: [resultRow('discussion', direct), resultRow('question', direct), resultRow('question', question)],
      entry,
      next: null,
    },
    realmAuthoring: true,
  });
  const read = await readSubjectDiscussion(client, {
    id: subject.id,
    locale: 'en',
    view: 'questions',
    realm: realm.id,
  });
  expect(requests.find((request) => request.pathname.endsWith('/community'))?.searchParams.get('kind')).toBe(
    'question',
  );
  expect(requests.some((request) => request.pathname.endsWith('/community-realms'))).toBe(false);
  expect(read.authoring?.id).toBe(realm.id);
  expect(read.feed.state === 'ready' && read.feed.items.map(({ kind }) => kind)).toEqual(['question']);
  const render = (visitHref: string) =>
    renderToStaticMarkup(
      <SubjectDiscussionView
        read={read}
        view="questions"
        base={address}
        visitHref={visitHref}
        subjectId={subject.id}
        selectedRealm={realm.id}
        locale="en"
      />,
    );
  const visitHref = `${address}/questions?realm=${realm.id}`;
  const html = render(visitHref);
  expect(html).toMatch(/<h1[^>]*>Questions<\/h1>/);
  expect(html).not.toContain(`href="${visitHref}"`);
  expect(html).not.toContain('aria-current="page"');
  expect(html).not.toContain('id="subject-community-realms"');
  const returnHref = `${visitHref}#subject-community-feed`;
  expect(html).toContain(`/publish/${realm.id}/question?returnTo=${encodeURIComponent(returnHref)}`);
  const listing = `/en/realms/${realm.id}?view=classification&source=managed&filters=${quoteId}&sort=oldest&cursor=window`;
  const visit = `${visitHref}&placeReturn=${encodeURIComponent(listing)}`;
  const classified = render(visit);
  expect(classified).toContain(`href="${listing.replaceAll('&', '&amp;')}"`);
  expect(classified).toContain(
    `/subjects/${subject.id}/publish/${realm.id}/question?returnTo=${encodeURIComponent(listing)}`,
  );
  expect(classified).toContain(`href="${address}/questions"`);
  const rowReturn = `${visit}#subject-question-${question.id}`;
  expect(subjectPublicationReturn(rowReturn, [subject.id], 'en', question.id)).toBe(rowReturn);
  expect(subjectPublicationReturn(returnHref, [subject.id], 'en')).toBe(returnHref);
  expect(subjectPublicationReturn(returnHref, [quoteId], 'en')).toBeUndefined();
  expect(
    subjectPublicationReturn(`${address}/questions?realmsCursor=foreign#subject-community-feed`, [subject.id], 'en'),
  ).toBeUndefined();
});

test('Questions carries only a listing in the selected Realm and locale', () => {
  const home = `/en/realms/${realm.id}`;
  const results = `${home}?view=classification&source=managed&filters=${quoteId}`;
  expect(questionListReturn(`${home}/discussions`, realm.id, 'en')).toBe(`${home}/discussions`);
  expect(questionListReturn(home, realm.id, 'en')).toBeUndefined();
  expect(questionListReturn(`${home}?view=classification&type=schema%3ABook`, realm.id, 'en')).toBeUndefined();
  expect(questionListReturn(`${results}&filters=${subject.id}`, realm.id, 'en')).toBeUndefined();
  expect(questionListReturn(results, PAGE_GLOBAL_CONTEXT, 'en')).toBeUndefined();
  expect(questionListReturn(results, subject.id, 'en')).toBeUndefined();
  expect(questionListReturn(results, realm.id, 'fr')).toBeUndefined();
});

test('Questions keeps the active window without assuming permission to ask', async () => {
  const acceptedAnswer = {
    postId: '01900000-0000-7000-8000-000000000007',
    revisionId: '01900000-0000-7000-8000-000000000008',
    excerpt: null,
  };
  const latestReply = { postId: '01900000-0000-7000-8000-000000000009', at: '2026-10-25T10:10:00.000Z' };
  const { client, requests } = feedClient({
    feed: {
      entries: [
        {
          ...resultRow('question', question),
          thread: { ...question, card: { ...question.card, acceptedAnswer } },
          activity: { replyStatus: 'answered', latestReply },
        },
      ],
      next: 'later',
    },
  });
  const read = await readSubjectDiscussion(client, {
    id: subject.id,
    locale: 'en',
    view: 'questions',
    sort: 'active',
    replyStatus: 'answered',
    communityCursor: 'second',
    realm: realm.id,
  });
  const query = requests.find((url) => url.pathname.endsWith('/community'))!.searchParams;
  expect(Object.fromEntries(query)).toMatchObject({
    kind: 'question',
    sort: 'active',
    replyStatus: 'answered',
    cursor: 'second',
  });
  const visitHref = `${address}/questions?sort=active&replyStatus=answered&realm=${realm.id}&communityCursor=second`;
  const html = renderToStaticMarkup(
    <SubjectDiscussionView
      read={read}
      view="questions"
      base={address}
      visitHref={visitHref}
      subjectId={subject.id}
      selectedRealm={realm.id}
      locale="en"
    />,
  );
  expect(html).not.toContain('/publish/');
  expect(html).toContain(`href="/en/posts/${acceptedAnswer.postId}/revisions/${acceptedAnswer.revisionId}"`);
  expect(html).toContain(`post=${latestReply.postId}`);
  expect(html).toContain(`href="${address}/questions?sort=active&amp;replyStatus=answered&amp;communityCursor=second"`);
  expect(html).not.toContain(`href="${visitHref.replaceAll('&', '&amp;')}"`);
  expect(html).toContain(
    `href="${address}/questions?sort=active&amp;replyStatus=answered&amp;realm=${realm.id}&amp;communityCursor=later#subject-community-feed"`,
  );
  expect(html).toContain(`subjectReturn=${encodeURIComponent(`${visitHref}#subject-question-${question.id}`)}`);
});

test('Questions restores only the originating link in a continued Realm window', async () => {
  const { client } = feedClient({
    feed: {
      entries: [resultRow('question', { ...direct, question: true }), resultRow('question', question)],
      entry,
      next: null,
    },
  });
  const communityCursor = 'window/+?=&';
  const visitHref = `${address}/questions?${new URLSearchParams({ realm: realm.id, communityCursor })}`;
  const destination = `${visitHref}#subject-question-${question.id}`;
  const read = await readSubjectDiscussion(client, {
    id: subject.id,
    locale: 'en',
    view: 'questions',
    realm: realm.id,
    communityCursor,
  });
  const dom = installPostReadingDom();
  try {
    const { createRoot } = await import('react-dom/client');
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const render = (hash: string) => {
      window.history.replaceState(null, '', visitHref + hash);
      return act(async () => {
        root.render(
          <SubjectDiscussionView
            key={hash}
            read={read}
            view="questions"
            base={address}
            visitHref={visitHref}
            subjectId={subject.id}
            selectedRealm={realm.id}
            locale="en"
          />,
        );
      });
    };
    try {
      await render(`#subject-question-${question.id}`);
      const link = host.querySelector<HTMLAnchorElement>(
        `#subject-question-${question.id} a[data-slot="list-row-link"]`,
      );
      if (!link) throw new Error('The question has no primary link');
      expect(document.activeElement === link).toBe(true);
      const origin = new URL(link.href).searchParams.get('subjectReturn');
      expect(origin).toBe(destination);
      expect(subjectPublicationReturn(origin, [subject.id], 'en', question.id)).toBe(destination);
      expect(subjectPublicationReturn(origin, [subject.id], 'en', direct.id)).toBeUndefined();
      expect(subjectPublicationReturn(origin, [quoteId], 'en', question.id)).toBeUndefined();
      expect(subjectPublicationReturn(origin, [subject.id], 'fr', question.id)).toBeUndefined();
      expect(subjectPublicationReturn(destination + '-extra', [subject.id], 'en', question.id)).toBeUndefined();
      const replies = `#subject-replies-${question.id}`;
      await render(replies);
      const activity = host.querySelector<HTMLAnchorElement>(replies)!;
      expect(document.activeElement === activity).toBe(true);
      expect(activity.hash).toBe('#thread-posts-heading');
      const replyReturn = new URL(activity.href).searchParams.get('subjectReturn');
      expect(subjectPublicationReturn(replyReturn, [subject.id], 'en', question.id)).toBe(visitHref + replies);
      expect(subjectPublicationReturn(replyReturn, [subject.id], 'en', direct.id)).toBeUndefined();
      // Accepting an answer in the Thread can remove a formerly visible reply target.
      await render(`#subject-replies-${quoteId}`);
      expect(document.activeElement?.id).toBe('subject-community-feed');
      const missing = host.querySelector('#subject-community-feed [role="status"] a');
      expect(missing?.getAttribute('href')).toBe(`${address}/questions?realm=${realm.id}#subject-community-feed`);
      expect(missing?.parentElement?.textContent).toContain('This question isn’t on this page.');
      await render(`#subject-question-${quoteId}`);
      expect(document.activeElement?.id).toBe('subject-community-feed');
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    await dom.restore();
  }
});

test('the mixed feed uses protected cards only for the admitted reader', async () => {
  const protectedThread = {
    ...direct,
    placeId: realm.id,
    subjectIds: [],
    visibility: 'protected',
    firstPost: { ...direct.firstPost, visibility: 'protected', subjectIds: [] },
  } as typeof direct;
  const row = {
    ...resultRow('discussion', protectedThread),
    source: 'realm',
    context: communityThreadPage('discussion', subject, [], null, realm.id).context,
  };
  const { client } = feedClient({
    feed: {
      entries: [
        { ...row, source: 'both' },
        { ...row, thread: { ...protectedThread, question: true }, kind: 'question' },
        { ...row, thread: { ...protectedThread, title: 'Wrong place', placeId: quoteId } },
        row,
      ],
      entry,
      next: null,
    },
    realms: { realms: [], next: null },
  });
  const visit = { id: subject.id, locale: 'en', view: 'discussion' } as const;
  const anonymous = await readSubjectDiscussion(client, visit);
  expect(anonymous.feed).toMatchObject({ state: 'ready', items: [] });
  const admitted = await readSubjectDiscussion(client, visit, 'Bearer permitted-reader');
  expect(admitted.feed).toMatchObject({
    state: 'ready',
    items: [{ kind: 'discussion', source: 'realm', thread: { id: protectedThread.id, title: protectedThread.title } }],
  });
});

test('an empty reply filter window can continue or restart independently of the Realm directory', async () => {
  const visitHref = `${address}/discussion?sort=oldest&replyStatus=no-replies&communityCursor=seen&realmsCursor=clubs`;
  for (const next of ['more', null]) {
    const { client, requests } = feedClient({
      feed: { entries: [], entry, next },
      realms: { realms: [realm], next: null },
    });
    const read = await readSubjectDiscussion(client, {
      id: subject.id,
      locale: 'en',
      view: 'discussion',
      sort: 'oldest',
      replyStatus: 'no-replies',
      communityCursor: 'seen',
      realmsCursor: 'clubs',
    });
    const query = requests.find((request) => request.pathname.endsWith('/community'))!.searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
      kind: 'discussion',
      sort: 'oldest',
      replyStatus: 'no-replies',
      cursor: 'seen',
    });
    const html = renderToStaticMarkup(
      <SubjectDiscussionView
        read={read}
        view="discussion"
        base={address}
        visitHref={visitHref}
        subjectId={subject.id}
        locale="en"
      />,
    );
    expect(html).toContain('sort=oldest&amp;replyStatus=no-replies&amp;realmsCursor=clubs#subject-community-feed');
    expect(html).toContain(`href="${address}/discussion?sort=oldest&amp;realmsCursor=clubs"`);
    expect(html).toContain(`href="${address}/questions?sort=oldest&amp;replyStatus=no-replies"`);
    if (next)
      expect(html).toContain(
        'sort=oldest&amp;replyStatus=no-replies&amp;communityCursor=more&amp;realmsCursor=clubs#subject-community-feed',
      );
    else expect(html).not.toContain('rel="next"');
  }
});

test('a continued Subject search asks for openings only when the selected discussions have no replies', async () => {
  const dom = installPostReadingDom();
  try {
    const { createRoot } = await import('react-dom/client');
    const { m } = await import('../src/paraglide/messages.js');
    const transport = await import('../src/threads/board-selection-search');
    const host = document.body.appendChild(document.createElement('main'));
    const root = createRoot(host);
    const { client } = feedClient({
      feed: { entries: [], entry, next: 'more' },
      realms: { realms: [], next: null },
    });
    const search = spyOn(transport, 'searchSubject').mockResolvedValue({
      state: 'ready',
      page: { coverage: 'current', matches: [], nextCursor: null },
    });
    try {
      for (const replyStatus of ['no-replies', 'unaccepted', 'answered'] as const) {
        const visit = { sort: 'oldest', replyStatus, communityCursor: 'seen', realmsCursor: 'clubs' } as const;
        const visitHref = `${address}/discussion?${new URLSearchParams(visit)}`;
        const read = await readSubjectDiscussion(client, {
          id: subject.id,
          locale: 'en',
          view: 'discussion',
          ...visit,
        });
        await act(async () =>
          root.render(
            <SubjectDiscussionView
              read={read}
              rowActions={{ reader: null, origin: { key: visitHref, isCurrent: () => true } }}
              view="discussion"
              base={address}
              visitHref={visitHref}
              subjectId={subject.id}
              locale="en"
            />,
          ),
        );
        const includeOpenings = replyStatus === 'no-replies';
        const label = includeOpenings ? m.rcm_search() : m.thread_search_replies();
        const panel = within(host).getByText(label).closest('details')!;
        await act(async () => {
          panel.open = true;
          panel.dispatchEvent(new Event('toggle'));
        });
        const form = within(panel).getByRole('search', { name: label });
        const field = within(form).getByLabelText(
          includeOpenings ? m.selection_search_phrase() : m.gapreplysearch_field(),
        );
        const phrase = 'the final meeting';
        await act(async () => {
          fireEvent.input(field, { target: { value: phrase } });
        });
        await act(async () => {
          fireEvent.submit(form);
        });
        expect(search.mock.calls.map(([request]) => request.data)).toEqual([
          {
            subjectId: subject.id,
            selection: { kind: 'discussion', sort: 'oldest', replyStatus },
            locale: 'en',
            viewerId: null,
            phrase,
            includeOpenings,
          },
        ]);
        search.mockClear();
      }
    } finally {
      search.mockRestore();
      await act(async () => root.unmount());
    }
  } finally {
    await dom.restore();
  }
});

test('a reply filter never claims a match from incomplete activity or an unproven accepted answer', async () => {
  for (const replyStatus of ['unaccepted', 'answered'] as const) {
    const { client } = feedClient({
      feed: {
        entries: [
          {
            ...resultRow('discussion', direct),
            activity: { replyStatus: replyStatus === 'answered' ? 'answered' : 'unknown' },
          },
        ],
        entry,
        next: null,
      },
      realms: { realms: [], next: null },
    });
    const read = await readSubjectDiscussion(client, { id: subject.id, locale: 'en', view: 'discussion', replyStatus });
    expect(read.feed.state).toBe('unavailable');
  }
});

test('restarting an expired feed preserves the open Realm directory window', async () => {
  const { client } = feedClient({
    feed: { code: 'invalid_cursor' },
    status: 400,
    realms: { realms: [realm], next: null },
  });
  const read = await readSubjectDiscussion(client, {
    id: subject.id,
    locale: 'en',
    view: 'discussion',
    communityCursor: 'expired',
    realmsCursor: 'realm-window',
  });
  expect(read.feed).toEqual({ state: 'expired' });
  expect(read.realms?.state).toBe('ready');
  const html = renderToStaticMarkup(
    <SubjectDiscussionView
      read={read}
      view="discussion"
      base={address}
      visitHref={`${address}/discussion?communityCursor=expired&realmsCursor=realm-window`}
      subjectId={subject.id}
      locale="en"
    />,
  );
  expect(html).toContain('/discussion?realmsCursor=realm-window#subject-community-feed');
  expect(html).toContain(realm.title);
  expect(subjectPublicationReturn('//[invalid', [subject.id], 'en')).toBeUndefined();
});
