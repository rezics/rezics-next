import recording from '../../../kernel/recorded/agent-page.json';
import readerRecording from '../../../kernel/recorded/agent-page-reader.json';
import threadPosts from '../../../kernel/recorded/thread-posts.json';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { SubjectPageData } from '../../../features/pages/subject';
import { isRecord } from '../../../features/pages/shared';

/** Public recordings with small wire-state variations; no private verification request is used. */
export function profilePage(
  options: {
    verified?: boolean;
    profile?: Record<string, unknown>;
    activityStatus?: number;
    empty?: boolean;
    accountOnly?: boolean;
  } = {},
): SubjectPageData {
  const source = structuredClone(options.verified ? recording : readerRecording);
  // These recordings contain the account's reviews but no Subject discussion response.
  // Planning an extra ThreadList would mislabel the recorded Lists read and exceed the page budget.
  source.document.content = source.document.content.filter((node) => node.type !== 'ThreadList');
  const page = { ...source, account: { id: source.account, handle: source.handle } } as unknown as SubjectPageData;
  for (const result of Object.values(page.reads)) {
    if (!isRecord(result.body)) continue;
    // Both profile recordings predate the continuation field on the empty subject list.
    if (
      Array.isArray(result.body.collections) &&
      result.body.collections.length === 0 &&
      isRecord(result.body.count) &&
      result.body.count.value === 0
    ) {
      result.body.next = null;
    }
    if (Array.isArray(result.body.accounts)) {
      result.body.accounts = result.body.accounts.map((profile) =>
        isRecord(profile)
          ? {
              ...profile,
              publicViews: { posts: true, reviews: true, collections: true, realms: true },
              ...options.profile,
            }
          : profile,
      );
    }
    for (const field of ['posts', 'threads', 'collections'])
      if (Array.isArray(result.body[field])) {
        if (options.activityStatus) {
          result.status = options.activityStatus;
          result.body = {};
          break;
        }
        if (options.empty) {
          result.body[field] = [];
          result.body.next = null;
        }
      }
  }
  if (options.accountOnly) {
    // The current account page producer omits the Subject unless the account has a linked catalogue identity.
    const document = page.document as CompositionDocument;
    const account = page.account!;
    const recorded = planReads(platformRegistry, document, { subject: page.subject, account });
    const current = planReads(platformRegistry, document, { subject: null, account });
    page.subject = null;
    page.reads = Object.fromEntries(
      Object.entries(current.nodes).flatMap(([id, key]) => {
        const source = page.reads[recorded.nodes[id] ?? ''];
        return source ? [[key, source]] : [];
      }),
    );
  }
  return page;
}

export type ContributionView = 'posts' | 'reviews' | 'collections';

/** Illustrative dedicated composition over the same admitted recording, with no extra product reads. */
export function contributionPage(view?: ContributionView, accountOnly = false): SubjectPageData {
  const page = profilePage({ accountOnly });
  if (!view) return page;
  const sourcePlan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    account: page.account!,
  });
  const type = view === 'posts' ? 'AccountPosts' : view === 'reviews' ? 'AccountThreads' : 'AccountCollections';
  const node = page.document.content.find((node) => node.type === type)!;
  page.document = {
    root: page.document.root,
    content: [
      { type: 'AccountIdentity', props: { id: 'account-identity' } },
      { ...node, props: { ...node.props, paged: true, limit: view === 'collections' ? 24 : 20 } },
    ],
  };
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    account: page.account!,
  });
  page.reads = Object.fromEntries(
    Object.entries(plan.reads).map(([key, read]) => {
      const source = Object.entries(sourcePlan.reads).find(([, original]) => original.kind === read.kind)!;
      return [key, page.reads[source[0]]!];
    }),
  );
  return page;
}

export const contributionLongTitle = '閱讀與翻譯 — Reading across languages 日本語 한국어 '.repeat(8).trim();

/** Keep the original native paragraphs and marks; repeat bounded supplied prose to exercise clipping. */
export function clippedContributionPage(): SubjectPageData {
  const page = contributionPage();
  const passive = readerRecording.reads.r11.body.posts[0]!.body.doc.content[0]!;
  const linked = threadPosts.posts[1]!.body.doc.content[0]!;
  const spoiler = threadPosts.posts[2]!.body;
  const rich = {
    ...structuredClone(threadPosts.posts[1]!.body),
    doc: {
      type: 'doc',
      content: [
        passive,
        linked,
        ...Array.from({ length: 10 }, (_, index) => ({
          ...structuredClone(passive),
          attrs: { ...passive.attrs, id: `clipped-paragraph-${index}` },
        })),
      ],
    },
  };
  for (const result of Object.values(page.reads)) {
    if (!isRecord(result.body)) continue;
    const { posts, threads } = result.body;
    if (Array.isArray(posts)) {
      if (isRecord(posts[0]) && isRecord(posts[0].thread)) {
        posts[0].thread.title = contributionLongTitle;
        posts[0].body = structuredClone(rich);
      }
      if (isRecord(posts[1])) posts[1].body = structuredClone(spoiler);
    }
    if (Array.isArray(threads)) {
      if (isRecord(threads[0]) && isRecord(threads[0].firstPost)) {
        threads[0].title = contributionLongTitle;
        threads[0].firstPost.body = structuredClone(rich);
      }
      if (isRecord(threads[1]) && isRecord(threads[1].firstPost)) threads[1].firstPost.body = structuredClone(spoiler);
    }
  }
  return page;
}

export const largeCollectionPageSize = 24;
export const largeProfileCollectionCount = 257;
const collectionTitles = [
  'Essays on translated literature',
  'Books I return to when the weather turns',
  'Illustrated editions for a group reading',
  'Library notes and parallel texts for comparing three translations of the same work',
];

export function largeProfileCollections(cursor: string | null) {
  const match = cursor === null ? null : /^collections\/([1-9][0-9]*)[+]==$/.exec(cursor);
  const offset = match ? Number(match[1]) : 0;
  if (cursor !== null && (!match || offset >= largeProfileCollectionCount || offset % largeCollectionPageSize !== 0))
    return null;
  const end = Math.min(offset + largeCollectionPageSize, largeProfileCollectionCount);
  const base = readerRecording.reads.r13.body.collections[0]!;
  return {
    collections: Array.from({ length: end - offset }, (_, i) => {
      const index = offset + i;
      return {
        ...base,
        id: '0192f3a0-6c1e-7b2a-8001-' + String(index).padStart(12, '0'),
        title: collectionTitles[index % collectionTitles.length] + ' · ' + (index + 1),
        description: index % 3 === 0 ? null : base.description,
        memberCount: index % 23 === 0 ? 0 : 2 + (index % 13),
        updatedAt: new Date(Date.UTC(2026, 10, 27, 9) - index * 54 * 60_000).toISOString(),
      };
    }),
    next: end < largeProfileCollectionCount ? 'collections/' + end + '+==' : null,
  };
}
