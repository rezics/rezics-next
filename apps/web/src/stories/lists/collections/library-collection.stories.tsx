import { coverSrc } from '../../../media/cover-src';
import { memberPageLabel } from '../../../library/collections/directory/collection-page-trail';
import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { chooseSortOption } from '../../support/sort-option';
import { installProfileAccessFixture } from '../../account/profile/profile-access-fixture';
import { collectionItemCount } from '../../../shell/collection-item-count';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  PageStory,
  PatternStory,
  libraryCollectionReady,
  pagePaths,
  pageReady,
  type PageStoryContext,
} from '../../page';
import { displayTypeLabel } from '../../../subject/definitions';
import { pickText } from '@rezics/composition';
import { defaultCoverRatio, parseListPresentation } from '@rezics/ui/cover';
import { CollectionReadMembers } from '../../../library/collections/reader/collection-reading';
import { subjectOf } from '../../../library/subject-summary';
import type { CollectionMember } from '../../../library/reads';
import { getLocale } from '../../../paraglide/runtime.js';
import collectionRecording from '../../../kernel/recorded/library-collection.json';
import memberRecording from '../../../kernel/recorded/library-collection-members.json';
import subjectRecording from '../../../kernel/recorded/subject.json';
import definitionsRecording from '../../../kernel/recorded/definitions-release.json';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { sessionQuery } from '../../../session/query';
import { resetCollectionStatus } from '../../../kernel/fake/collection-status';
import {
  collectionStoryMembers,
  collectionStoryPaths,
  finalReadingId,
  readingTitle,
} from '../../../kernel/fake/collection-stories';
import {
  collectionLongNotesSparse,
  setCollectionStoryMode,
  type CollectionStoryMode,
} from '../../../kernel/fake/collection-page-stories';
import { collectionReadStoryIds } from '../../../kernel/fake/collection-read-stories';
import { setPrivateFollowCountsStoryMode } from '../../../kernel/fake/private-follow-counts-stories';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Lists/Collections/Collection Page',
  id: 'pages-library-collection',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Read the same collection as a visitor and its owner. Compare the list and cover grid, inspect the owner menu or follow a long reading list across pages.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const variants = {
  CuratorPublicMany: {
    id: collectionStoryPaths.curatorPublicMany,
    title: readingTitle,
    visitor: 'Signed In',
  },
  ReaderPublicMany: {
    id: collectionStoryPaths.readerPublicMany,
    title: readingTitle,
    visitor: 'Signed Out',
    memberCount: 5,
  },
  CuratorPrivateEmpty: {
    id: collectionStoryPaths.curatorPrivateEmpty,
    title: 'A private empty shelf',
    visitor: 'Signed In',
  },
  CuratorReadNext: {
    id: collectionStoryPaths.curatorReadNext,
    title: 'Read next',
    visitor: 'Signed In',
  },
  ReaderPrivate: {
    id: collectionStoryPaths.readerPrivate,
    title: null,
    visitor: 'Signed Out',
  },
  CuratorPublicOnePage: {
    id: collectionStoryPaths.curatorPublicOnePage,
    title: 'A one-page shelf',
    visitor: 'Signed In',
  },
} as const;

async function variantReady(context: { canvasElement: HTMLElement }, title: string | null) {
  await pageReady(context);
  if (title)
    await within(context.canvasElement).findByRole('heading', {
      level: 1,
      name: title,
    });
}

async function menuForTrigger(trigger: HTMLElement) {
  const view = trigger.ownerDocument.defaultView!;
  const sheet = view.matchMedia('(max-width: 767px)').matches || view.matchMedia('(pointer: coarse)').matches;
  const panel = await waitFor(() => {
    if (sheet) {
      const dialog = within(trigger.ownerDocument.body).getByRole('dialog', { name: m.library_collection_actions() });
      expect(dialog).toBeVisible();
      return dialog;
    }
    const controlledId = trigger.getAttribute('aria-controls');
    expect(controlledId).toBeTruthy();
    const menu = trigger.ownerDocument.getElementById(controlledId!);
    expect(menu).toHaveAttribute('role', 'menu');
    expect(menu).toHaveAttribute('aria-labelledby', trigger.id);
    expect(menu).toBeVisible();
    return menu!;
  });
  return within(panel);
}

async function collectionReadyWithHover(context: { canvasElement: HTMLElement }) {
  await libraryCollectionReady(context);
  const member = context.canvasElement.querySelector('[data-slot="collection-member-card"], [data-slot="list-row"]');
  if (member) await userEvent.hover(member);
}

async function bookRowFactsReady(context: { canvasElement: HTMLElement }, bookShelf = false) {
  const locale = getLocale();
  const released = pickText(definitionsRecording.release.types['schema:Book'].labels, locale);
  const type = displayTypeLabel(released.text, released.lang ?? locale);
  for (const member of collectionStoryMembers) {
    const link = await within(context.canvasElement).findByRole('link', { name: member.subject.label.value });
    const row = link.closest('[data-slot="list-row"], [data-slot="collection-member-card"]')!;
    if (bookShelf) await expect(within(row as HTMLElement).queryByText(type, { exact: true })).toBeNull();
    else await expect(within(row as HTMLElement).getByText(type, { exact: true })).toBeVisible();
    const details = row.querySelector('[data-slot="member-list-row-facts"]');
    await expect(details).toBeVisible();
    const author = member.facts['schema:author']![0]!;
    const publication = member.facts['schema:datePublished']?.[0];
    const expected = [
      ...(author.kind === 'item' ? [pickText(author.labels, locale).text] : []),
      ...(publication?.kind === 'time'
        ? [new Intl.NumberFormat(locale, { useGrouping: false }).format(publication.year)]
        : []),
    ];
    await expect(details).toHaveAttribute('data-context-state', 'supplied');
    await expect(details!.textContent).toBe(expected.join(' · '));
    const image = row.querySelector('img');
    const cover = member.subject.cover;
    if (cover) {
      const sources = cover.variants.flatMap(({ format, width }) =>
        format === 'webp' || format === 'avif' ? [coverSrc(cover.media, format, width)] : [],
      );
      await expect(sources).toContain(image?.getAttribute('src'));
    } else await expect(image).toBeNull();
  }
}

async function compactCollectionReady(context: { canvasElement: HTMLElement }) {
  await collectionReadyWithHover(context);
  const canvas = within(context.canvasElement);
  await expect(await canvas.findByRole('button', { name: m.library_collection_add_items() })).toBeVisible();
  await bookRowFactsReady(context);
  await expect(canvas.queryByRole('button', { name: m.reaction_like() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.library_subject_save() })).toBeNull();
  await expect(canvas.queryByText(m.library_collection_kind_pending())).toBeNull();
  await expect(canvas.queryByRole('button', { name: new RegExp(m.library_nav_selector()) })).toBeNull();
  const hero = context.canvasElement.querySelector<HTMLElement>('[data-slot="collection-hero"]');
  const toolbar = context.canvasElement.querySelector<HTMLElement>('[data-slot="collection-toolbar"]');
  await expect(hero).toBeVisible();
  const identityCover = hero!.querySelector('[data-slot="cover"]');
  await expect(identityCover).toHaveAttribute('data-state', 'placeholder');
  await expect(identityCover).toHaveAttribute('data-ratio', defaultCoverRatio);
  await expect(identityCover!.querySelector('[data-slot="cover-placeholder-title"]')).toHaveTextContent(
    'Books I come back to',
  );
  await expect(identityCover!.querySelector('img')).toBeNull();
  await expect(toolbar).toBeVisible();
  const view = context.canvasElement.ownerDocument.defaultView!;
  if (view.innerWidth === 390) {
    const member = context.canvasElement.querySelector<HTMLElement>('[data-collection-members] [data-slot="list-row"]');
    await expect(member).toBeVisible();
    expect(hero!.getBoundingClientRect().height).toBeLessThanOrEqual(view.innerHeight * 0.55);
    expect(member!.getBoundingClientRect().bottom).toBeLessThanOrEqual(view.innerHeight);
    const filter = within(toolbar!).getByRole('button', { name: m.collection_filters() }).getBoundingClientRect();
    for (const control of [
      within(toolbar!).getByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) }),
      ...within(within(toolbar!).getByRole('group', { name: m.library_layout() })).getAllByRole('button'),
    ]) {
      await expect(control).toBeVisible();
      await expect(control).toBeEnabled();
      const rect = control.getBoundingClientRect();
      expect(Math.abs(rect.top + rect.height / 2 - filter.top - filter.height / 2)).toBeLessThanOrEqual(1);
    }
    expect(context.canvasElement.scrollWidth).toBeLessThanOrEqual(view.innerWidth);
  }
}

function variantStory(variant: (typeof variants)[keyof typeof variants]): Story {
  return {
    play: (context) => variantReady(context, variant.title),
    render: () => <PageStory visitor={variant.visitor} path={`/collections/${variant.id}`} />,
  };
}

export const SignedOut: Story = {
  name: 'Read a public collection',
  play: async (context) => {
    await libraryCollectionReady(context);
    const hero = context.canvasElement.querySelector<HTMLElement>('[data-slot="collection-hero"]')!;
    const header = within(hero);
    await expect(header.getByRole('heading', { level: 1, name: 'Books I come back to' })).toBeVisible();
    await expect(header.queryByRole('button', { name: m.library_collection_add_items() })).toBeNull();
    await expect(header.queryByRole('link', { name: m.library_rule_edit() })).toBeNull();
  },
  render: () => <PageStory visitor="Signed Out" path={pagePaths['library-collection']} />,
};
export const SignedIn: Story = {
  name: 'Manage your collection',
  play: compactCollectionReady,
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-collection']} />,
};
export const PublicItemListExport: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Public ItemList export',
  render: () => <PageStory visitor="Signed Out" path={pagePaths['library-collection']} />,
  play: async (context) => {
    await libraryCollectionReady(context);
    const document = context.canvasElement.ownerDocument;
    const canvas = within(context.canvasElement);
    // The export has occurrence identifiers and full notes. Page metadata has a different shape.
    const expected = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      numberOfItems: memberRecording.members.length,
      itemListElement: memberRecording.members.map(({ id, note, subject }, index) => ({
        identifier: id,
        position: index + 1,
        name: subject.label.value,
        url: expect.stringContaining('/subjects/' + subject.id),
        ...(note ? { description: note } : {}),
      })),
    };
    let downloaded: Promise<string> | undefined;
    const captureDownload = (event: MouseEvent) => {
      const anchor = event.target;
      if (!(anchor instanceof HTMLAnchorElement) || !anchor.download.startsWith('collection-')) return;
      event.preventDefault();
      expect(anchor.href).toMatch(/^blob:/);
      expect(anchor.download).toMatch(/^collection-[a-zA-Z0-9_-]{1,80}\.jsonld$/);
      downloaded = fetch(anchor.href).then(async (response) => {
        expect(response.headers.get('content-type')).toBe('application/ld+json');
        return response.text();
      });
    };
    document.addEventListener('click', captureDownload, true);
    try {
      await userEvent.click(canvas.getByRole('button', { name: m.library_collection_export_download() }));
      await expect(await canvas.findByText(m.library_collection_export_downloaded())).toBeVisible();
    } finally {
      document.removeEventListener('click', captureDownload, true);
    }
    const downloadedBytes = await downloaded;
    if (!downloadedBytes) throw new Error('No ItemList downloaded');
    expect(JSON.parse(downloadedBytes)).toMatchObject(expected);
    expect(downloadedBytes).not.toMatch(/@graph|curatorAccountId|revision|visibility|transaction/);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let copied = '';
    let denied = true;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (denied) throw new globalThis.Error('Clipboard denied');
          copied = text;
        },
      },
    });
    try {
      await userEvent.click(canvas.getByRole('button', { name: m.library_collection_export_copy() }));
      await expect(await canvas.findByText(m.library_collection_export_delivery_failed())).toBeVisible();
      denied = false;
      await userEvent.click(canvas.getByRole('button', { name: m.library_collection_export_copy() }));
      await waitFor(() => expect(copied).toBe(downloadedBytes));
      await expect(canvas.getByText(m.library_collection_export_copied())).toBeVisible();
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  },
};

async function exportUnavailable(context: { canvasElement: HTMLElement }, title: string) {
  await variantReady(context, title);
  const canvas = within(context.canvasElement);
  await expect(canvas.queryByRole('group', { name: m.library_collection_export_label() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.library_collection_export_download() })).toBeNull();
  await expect(canvas.queryByRole('button', { name: m.library_collection_export_copy() })).toBeNull();
  await expect(canvas.queryByText(m.library_collection_export_unavailable())).toBeNull();
}

export const PublicItemListExportOwnerUnavailable: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Public ItemList export — owner view unavailable',
  render: () => <PageStory visitor="Signed In" path={`/collections/${variants.CuratorPrivateEmpty.id}`} />,
  play: (context) => exportUnavailable(context, variants.CuratorPrivateEmpty.title),
};

export const PublicItemListExportIncomplete: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Public ItemList export — incomplete public view',
  render: () => <PageStory visitor="Signed Out" path={`/collections/${variants.ReaderPublicMany.id}`} />,
  play: (context) => exportUnavailable(context, variants.ReaderPublicMany.title),
};

export const CuratorPublicMany: Story = {
  name: 'Manage a collection across pages',
  render: () => render('distance'),
  play: async (context) => {
    await variantReady(context, variants.CuratorPublicMany.title);
    await expect(
      await within(context.canvasElement).findByText(m.library_collection_item_count({ count: 5 }), { exact: true }),
    ).toBeVisible();
    await bookRowFactsReady(context, true);
  },
};
export const GridLayout: Story = {
  name: 'Browse the cover grid',
  play: async (context) => {
    await collectionReadyWithHover(context);
    await bookRowFactsReady(context);
    await expect(context.canvasElement.querySelector('[data-slot="cover-grid"]')).toBeVisible();
    await expect(context.canvasElement.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(4);
  },
  render: () => <PageStory visitor="Signed In" path={`${pagePaths['library-collection']}?layout=grid`} />,
};
export const PageOrderAndReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => {
    const returnTo = `/${getLocale()}/library/collections?cursor=reading-club&layout=rows`;
    return (
      <PageStory
        visitor="Signed Out"
        path={`/collections/${variants.ReaderPublicMany.id}?${new URLSearchParams({ returnTo })}`}
      />
    );
  },
  play: async (context) => {
    await variantReady(context, variants.ReaderPublicMany.title);
    const canvas = within(context.canvasElement);
    const order = () => canvas.findByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) });
    await expect(await order()).toBeVisible();
    const rows = () => [
      ...context.canvasElement.querySelectorAll<HTMLElement>('[data-collection-occurrence-availability]'),
    ];
    const article = within((await order()).closest('article')!);
    await expect(article.getByRole('link', { name: m.library_collections_heading(), exact: true })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/collections?cursor=reading-club&layout=rows`,
    );
    const original = rows().map((row) => row.id);
    await expect(original).toHaveLength(collectionStoryMembers.length);
    const reading = canvas.getByRole('region', { name: m.library_collection_members() });
    await expect(reading.querySelectorAll('[data-collection-occurrence-availability]')).toHaveLength(original.length);
    const next = () =>
      canvas.getByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) });
    const continuation = next().getAttribute('href')!;
    const params = new URL(continuation, 'https://rezics.invalid').searchParams;
    await expect(params.get('cursor')).toBe('next-page');
    await expect(params.get('returnTo')).toBe(`/${getLocale()}/library/collections?cursor=reading-club&layout=rows`);
    await chooseSortOption(await order(), m.library_column_title());
    await expect(rows()[0]).toHaveTextContent('Kokoro');
    await expect(rows()[0]).toHaveTextContent(m.library_collection_position_on_page({ position: 4 }));
    await expect(next()).toHaveAttribute('href', continuation);
    const jump = canvas.getByRole('button', { name: memberPageLabel(m.rwshelfspot_page_links()) });
    jump.focus();
    await userEvent.keyboard('{Enter}');
    const navigation = canvas.getByRole('navigation', { name: memberPageLabel(m.rwshelfspot_page_links()) });
    await expect(navigation).toHaveFocus();
    await expect(navigation).toHaveAccessibleDescription(
      `${variants.ReaderPublicMany.title} · ${m.library_collection_position_first()}`,
    );
    await userEvent.tab();
    await expect(next()).toHaveFocus();
    await expect(next()).toHaveAttribute('href', continuation);
    await userEvent.tab();
    await expect(within(navigation).getByRole('button', { name: m.rw_collections_start() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(
      context.canvasElement.querySelector('[data-slot="collection-toolbar"] button:not(:disabled)'),
    ).toHaveFocus();
    await expect(rows()[0]).toHaveTextContent('Kokoro');
    const input = await canvas.findByRole('searchbox');
    await userEvent.type(input, '#1{Enter}');
    const body = within(context.canvasElement.ownerDocument.body);
    const dialog = await body.findByRole('dialog', { name: m.rw_collections_jump() });
    await userEvent.click(within(dialog).getByRole('button', { name: /^1\s/ }));
    await waitFor(() => expect(rows().find((row) => row.id === original[0])).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: m.rw_collections_start() }));
    await expect(
      context.canvasElement.querySelector('[data-slot="collection-toolbar"] button:not(:disabled)'),
    ).toHaveFocus();
    await chooseSortOption(await order(), m.rw_collections_original());
    await expect(rows().map((row) => row.id)).toEqual(original);
    await expect(next()).toHaveAttribute('href', continuation);
  },
};

export const ReaderPublicMany: Story = {
  name: 'Read across pages',
  ...variantStory(variants.ReaderPublicMany),
  play: async (context) => {
    await variantReady(context, variants.ReaderPublicMany.title);
    await expect(
      within(context.canvasElement).queryByText(
        m.library_collection_item_count({
          count: variants.ReaderPublicMany.memberCount,
        }),
      ),
    ).toBeNull();
  },
};
export const CuratorPrivateEmpty: Story = {
  ...variantStory(variants.CuratorPrivateEmpty),
  name: 'Start a private collection',
};
export const CuratorReadNext: Story = {
  ...variantStory(variants.CuratorReadNext),
  name: 'Edit the private Read next queue',
};
export const CuratorPublicOnePage: Story = {
  ...variantStory(variants.CuratorPublicOnePage),
  tags: ['!dev'],
};

export const OwnerMenu: Story = {
  render: () => render('distance'),
  play: async (context) => {
    await variantReady(context, variants.CuratorPublicMany.title);
    const canvas = within(context.canvasElement);
    await expect(canvas.queryByRole('textbox', { name: m.library_collection_title() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.reaction_like() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_subject_save() })).toBeNull();
    await expect(await canvas.findByRole('button', { name: m.library_collection_edit() })).toBeEnabled();
    const menu = canvas.getByRole('button', { name: m.library_collection_actions() });
    await userEvent.click(menu);
    const actions = await menuForTrigger(menu);
    await expect(actions.getByText(m.report_copy(), { exact: true })).toBeVisible();
    await expect(actions.getByText(m.rwcountshelf_followers(), { exact: true })).toBeVisible();
    await expect(actions.queryByText(m.report_action(), { exact: true })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(menu).toHaveFocus());
  },
};

const countOccurrence = `collection-member-${finalReadingId}`;
const countOrigin = `/collections/${variants.CuratorPublicMany.id}?cursor=next-page&layout=grid#${countOccurrence}`;
let countHistory: PageStoryContext['router']['history'] | undefined;

function captureCountOrigin({ router }: PageStoryContext) {
  countHistory = router.history;
  return () => {
    if (countHistory === router.history) countHistory = undefined;
  };
}

function prepareCollectionCount() {
  setCollectionStoryMode('distance');
  setPrivateFollowCountsStoryMode('context');
  return () => {
    setPrivateFollowCountsStoryMode('absent');
    setCollectionStoryMode('many');
  };
}

export const CollectionFollowerCount: Story = {
  name: 'Open the collection follower count and return to the same occurrence',
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={countOrigin}
      prepareFixture={prepareCollectionCount}
      onReady={captureCountOrigin}
    />
  ),
  play: async (context) => {
    await variantReady(context, variants.CuratorPublicMany.title);
    const canvas = within(context.canvasElement);
    const history = countHistory;
    if (!history) throw new globalThis.Error('The collection visit is unavailable');
    const origin = history.location.href;
    await expect(origin).toContain('cursor=next-page');
    await expect(origin).toContain(`#${countOccurrence}`);
    await expect(await canvas.findByRole('button', { name: m.library_collection_add_items() })).toBeVisible();
    const trigger = canvas.getByRole('button', { name: m.library_collection_actions() });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const actions = await menuForTrigger(trigger);
    const view = trigger.ownerDocument.defaultView!;
    const sheet = view.matchMedia('(max-width: 767px)').matches || view.matchMedia('(pointer: coarse)').matches;
    const count = await actions.findByRole(sheet ? 'link' : 'menuitem', { name: m.rwcountshelf_followers() });
    await expect(count).toHaveAttribute(
      'href',
      `/${getLocale()}/library/follow-counts?targetType=collection&targetId=${variants.CuratorPublicMany.id}`,
    );
    count.focus();
    await expect(count).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const target = await canvas.findByRole('region', { name: m.library_follow_counts_target() });
    await expect(await within(target).findByText('0', { exact: true })).toBeVisible();
    await expect(canvas.getByRole('region', { name: m.library_follow_counts_outgoing() })).toBeVisible();
    history.back();
    await variantReady(context, variants.CuratorPublicMany.title);
    await expect(history.location.href).toBe(origin);
    await waitFor(() => expect(context.canvasElement.querySelector(`#${countOccurrence}`)).toBeVisible());
    await expect(
      within(canvas.getByRole('group', { name: m.library_layout() })).getByRole('button', {
        name: m.library_layout_grid(),
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: m.library_collection_actions() })).toBeVisible();
  },
};

export const DestinationOverflow: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Library destinations in Collection overflow',
  render: () => <PageStory visitor="Signed In" path={pagePaths['library-collection']} />,
  play: async (context) => {
    await libraryCollectionReady(context);
    const canvas = within(context.canvasElement);
    const trigger = canvas.getByRole('button', { name: m.library_collection_actions() });
    await expect(canvas.queryByRole('button', { name: new RegExp(m.library_nav_selector()) })).toBeNull();
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const actions = await menuForTrigger(trigger);
    const view = context.canvasElement.ownerDocument.defaultView!;
    const sheet = view.matchMedia('(max-width: 767px)').matches || view.matchMedia('(pointer: coarse)').matches;
    const selector = actions.getByRole(sheet ? 'button' : 'menuitem', { name: m.library_nav_selector() });
    selector.focus();
    await userEvent.keyboard(sheet ? '{Enter}' : '{ArrowRight}');
    const document = within(context.canvasElement.ownerDocument.body);
    const destination = await document.findByRole(sheet ? 'link' : 'menuitem', {
      name: m.library_nav_all_collections(),
    });
    await expect(destination).toBeVisible();
    await expect(destination).toHaveAttribute('href', `/${getLocale()}/library/collections`);
    if (sheet) {
      await userEvent.click(document.getByRole('button', { name: `‹ ${m.library_collection_cancel()}` }));
      await expect(await document.findByRole('dialog', { name: m.library_collection_actions() })).toBeVisible();
    } else {
      await userEvent.keyboard('{ArrowLeft}');
      await waitFor(() => expect(selector).toHaveFocus());
    }
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    const toolbar = within(context.canvasElement.querySelector<HTMLElement>('[data-slot="collection-toolbar"]')!);
    const layout = toolbar.getByRole('group', { name: m.library_layout() });
    await expect(within(layout).getByRole('button', { name: m.library_layout_list() })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(layout).getByRole('button', { name: m.library_layout_grid() }));
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-collection-members]')).toHaveAttribute(
        'data-collection-layout',
        'grid',
      ),
    );
  },
};

export const MixedAlbum: Story = {
  name: 'Mixed album with a score and a reply',
  render: () => render('mixed-album', 'Signed Out'),
};

export const VideoSeries: Story = {
  name: 'Video series with a selected About post',
  render: () => render('video-series', 'Signed Out'),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const title = 'Harbour Lights on film';
    await view.findByRole('heading', { name: title, level: 1 });
    const about = (await view.findByText(m.subject_about_article({ title }))).closest('summary')!;
    await expect(view.getByText(/Two short films about/)).toBeVisible();
    await expect(view.getByText(/Start with the launch trailer/)).toBeVisible();
    await expect(about.closest('details')).not.toHaveAttribute('open');
    await userEvent.click(about);
    await expect(await view.findByRole('heading', { name: 'Between two tides', level: 3 })).toBeVisible();
    await userEvent.click(about);
    await expect(about.closest('details')).not.toHaveAttribute('open');
  },
};

export const MixedPlaylist: Story = {
  name: 'Mixed playlist with a repeated recording',
  render: () => render('mixed-playlist'),
};

export const MixedTypes: Story = {
  name: 'Different kinds of work',
  render: () => <PageStory visitor="Signed In" path={`/collections/${collectionReadStoryIds.mixed}`} />,
  play: async (context) => {
    await variantReady(context, 'A collection across many kinds of work');
    await waitFor(() =>
      expect(context.canvasElement.querySelectorAll('[data-slot="member-list-row-title"]')).toHaveLength(4),
    );
    await expect(within(context.canvasElement).queryByText(/Type:/)).toBeNull();
    const opener = context.canvasElement.querySelector<HTMLButtonElement>('[data-collection-detail-opener]')!;
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const detail = context.canvasElement.querySelector<HTMLElement>('[data-slot="member-reading-detail"]')!;
    await expect(within(detail).getByText(m.collection_reading_metadata())).toBeVisible();
    await expect(detail.querySelector('[data-collection-reference-id]')).toBeVisible();
    await expect(context.canvasElement.scrollWidth).toBeLessThanOrEqual(context.canvasElement.clientWidth + 1);
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
    await expect(detail).not.toBeInTheDocument();
  },
};

export const ReaderStatus: Story = {
  name: 'Choose a status for matching Library entries',
  parameters: {
    admitted: [
      'collections',
      'personal_library',
      'library_operation.preview',
      'library_operation.confirm',
      'library_operation.get',
      'library_operation.outcomes',
    ],
  },
  play: async (context) => {
    await variantReady(context, variants.ReaderPublicMany.title);
    const canvas = within(context.canvasElement);
    // Session admission may replace the initial collection and its closed disclosure.
    const picker = () => canvas.getByLabelText(m.library_filtered_status_state());
    await waitFor(() => expect(picker()).toBeEnabled());
    const disclosure = canvas.getByText(m.collection_reading_bulk_actions());
    await userEvent.click(disclosure);
    await waitFor(() => expect(picker()).toBeVisible());
    await chooseSelectValue(picker(), 'planned');
    await userEvent.click(disclosure);
    await userEvent.click(disclosure);
    await expectSelectValue(picker(), 'planned');
    await expect(canvas.getByRole('button', { name: m.library_filtered_status_prepare() })).toBeEnabled();
    await chooseSelectValue(picker(), '');
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/collections/${variants.ReaderPublicMany.id}`}
      prepareFixture={() => {
        const release = prepareStoryServerRequests();
        return () => {
          resetCollectionStatus();
          release();
        };
      }}
    />
  ),
};

export const ReaderAdd: Story = {
  ...ReaderStatus,
  tags: ['!dev', 'interaction'],
  name: 'Review a private destination and see delayed results',
  play: async (context) => {
    await variantReady(context, variants.ReaderPublicMany.title);
    const canvas = within(context.canvasElement);
    const destination = () => context.canvasElement.querySelector<HTMLButtonElement>('[data-move-destination]');
    await waitFor(() => expect(destination()).toBeEnabled());
    await userEvent.click(canvas.getByText(m.collection_reading_bulk_actions()));
    await userEvent.click(destination()!);
    const preview = canvas.getByRole('button', { name: m.library_filtered_add_preview() });
    await waitFor(() => expect(preview).toBeEnabled());
    await userEvent.click(preview);
    await expect(await canvas.findByText(m.library_filtered_add_preparing())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_filtered_add_confirm() })).toBeNull();
    const confirm = await canvas.findByRole('button', { name: m.library_filtered_add_confirm() }, { timeout: 5000 });
    await waitFor(() => expect(confirm).toBeEnabled());
    await expect(
      canvas.getByText(m.library_bulk_collection_preview_audience({ visibility: m.library_visibility_private() })),
    ).toBeVisible();
    await userEvent.click(confirm);
    await expect(await canvas.findByText(m.library_filtered_add_full(), {}, { timeout: 5000 })).toBeVisible();
    await expect(
      canvas.getByText(m.library_filtered_add_progress({ added: 2, skipped: 1, failed: 1, pending: 0 })),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_bulk_pause_updates() })).toBeNull();
  },
};

export const AnotherReader: Story = {
  name: 'Visit another member’s collection',
  render: () => <PageStory visitor="Signed In" path={`/collections/${variants.ReaderPublicMany.id}`} />,
  play: async (context) => {
    await variantReady(context, variants.ReaderPublicMany.title);
    await bookRowFactsReady(context, true);
    const canvas = within(context.canvasElement);
    const trigger = canvas.getByRole('button', { name: m.library_collection_actions() });
    await userEvent.click(trigger);
    const actions = await menuForTrigger(trigger);
    await expect(actions.queryByText(m.report_action(), { exact: true })).toBeNull();
    await expect(context.canvasElement.querySelector('[data-collection-edit]')).toBeNull();
    await expect(actions.queryByText(m.rwcountshelf_followers(), { exact: true })).toBeNull();
    await userEvent.keyboard('{Escape}');
  },
};

export const AnotherReaderGrid: Story = {
  ...AnotherReader,
  tags: ['!dev', 'interaction'],
  name: 'Another reader’s grid',
  render: () => <PageStory visitor="Signed In" path={`/collections/${variants.ReaderPublicMany.id}?layout=grid`} />,
  play: async (context) => {
    await AnotherReader.play?.(context);
    await expect(context.canvasElement.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(4);
    // The same exact localized author/year assertions run for AnotherReader's list and this page's grid.
    await expect(context.canvasElement.querySelectorAll('[data-slot="member-list-row-facts"]')).toHaveLength(4);
  },
};

export const MixedTypesGrid: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed In" path={`/collections/${collectionReadStoryIds.mixed}?layout=grid`} />,
  play: async (context) => {
    await variantReady(context, 'A collection across many kinds of work');
    await expect(context.canvasElement.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(4);
    await expect(context.canvasElement.querySelector('[data-slot="member-list-row-facts"]')).toBeNull();
    const canvas = within(context.canvasElement);
    for (const member of collectionStoryMembers) {
      const author = member.facts['schema:author']![0]!;
      if (author.kind === 'item')
        await expect(canvas.queryByText(pickText(author.labels, getLocale()).text, { exact: true })).toBeNull();
      const publication = member.facts['schema:datePublished']?.[0];
      if (publication?.kind === 'time')
        await expect(
          canvas.queryByText(new Intl.NumberFormat(getLocale(), { useGrouping: false }).format(publication.year), {
            exact: true,
          }),
        ).toBeNull();
    }
  },
};

// An illustrative projection of one recorded statement for the same recorded subject, never a replacement
// for the collection's recording. No recorded author label or Film facts are available to project here.
const illustratedBook = memberRecording.members.find((member) => member.subject.id === subjectRecording.subject.id)!;
const illustratedYear = Number(
  subjectRecording.subject.statements['schema:datePublished'][0]!.value.content.time.slice(1, 5),
);
const illustratedPresentation = parseListPresentation(
  definitionsRecording.release.types['schema:Book'].listPresentation,
)!;

export const SuppliedBookFactsIllustrative: Story = {
  tags: ['!dev'],
  name: 'Supplied Book facts — illustrative DTO',
  parameters: {
    docs: {
      description: {
        story:
          'Illustrates the existing row renderer in list and grid using the recorded publication statement in subject.json for the same member ID. The collection FULL recording has no facts. This is not a recorded FULL fact response or native coverage; author and Film facts remain absent.',
      },
    },
  },
  render: () => {
    const locale = getLocale();
    const member: CollectionMember = {
      ...illustratedBook,
      subject: {
        ...subjectOf(illustratedBook.subject)!,
        typeLabel: displayTypeLabel(
          pickText(definitionsRecording.release.types['schema:Book'].labels, locale).text,
          locale,
        ),
      },
      facts: { 'schema:datePublished': [{ kind: 'time', year: illustratedYear }] },
    };
    return (
      <PatternStory>
        <main className="mx-auto max-w-5xl space-y-6 p-4">
          <h1 className="text-xl font-semibold">Illustrative supplied Book facts</h1>
          {(['list', 'grid'] as const).map((layout) => (
            <CollectionReadMembers
              key={layout}
              members={[member]}
              layout={layout}
              listPresentations={{ 'schema:Book': illustratedPresentation }}
              onCopy={() => {}}
            />
          ))}
        </main>
      </PatternStory>
    );
  },
  play: async (context) => {
    const facts = context.canvasElement.querySelectorAll('[data-slot="member-list-row-facts"]');
    await expect(facts).toHaveLength(2);
    const year = new Intl.NumberFormat(getLocale(), { useGrouping: false }).format(illustratedYear);
    for (const fact of facts) await expect(fact).toHaveTextContent(year);
    await expect(
      within(context.canvasElement).getAllByRole('link', { name: illustratedBook.subject.label.value }),
    ).toHaveLength(2);
  },
};

function CollectionPageFixture({
  mode,
  visitor,
  path,
  onReady,
}: {
  mode: CollectionStoryMode;
  visitor: 'Signed In' | 'Signed Out';
  path: string;
  onReady?: (context: PageStoryContext) => void;
}) {
  const prepareFixture = useCallback(() => {
    setCollectionStoryMode(mode);
    const release = visitor === 'Signed Out' ? installProfileAccessFixture('visitor') : undefined;
    return () => {
      release?.();
      setCollectionStoryMode('many');
    };
  }, [mode, visitor]);
  const credentialMode = visitor === 'Signed In' ? 'session' : 'anonymous';
  return (
    <PageStory
      visitor={visitor}
      path={path}
      credentialMode={credentialMode}
      prepareFixture={prepareFixture}
      {...(onReady && { onReady })}
    />
  );
}

function render(
  mode: CollectionStoryMode,
  visitor: 'Signed In' | 'Signed Out' = 'Signed In',
  path = pagePaths['library-collection'],
) {
  return <CollectionPageFixture mode={mode} visitor={visitor} path={path} />;
}

async function detailReady(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const view = within(within(context.canvasElement).getByRole('main'));
  await view.findByRole('heading', { level: 1, name: 'Books I come back to' });
  return view;
}

export const Curator: Story = {
  name: 'Owner, private collection',
  tags: ['!dev'],
  render: () => render('private'),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('button', { name: m.library_collection_actions() });
    await view.findByRole('heading', {
      level: 2,
      name: m.library_collection_members(),
    });
  },
};

export const PrivateCurator: Story = {
  name: 'Owner, private visibility',
  tags: ['!dev'],
  render: () => render('private'),
  play: async (context) => {
    const view = await detailReady(context);
    await expect(view.getByText(m.library_visibility_private(), { exact: true })).toBeVisible();
  },
};

export const PrivateSessionExpires: Story = {
  name: 'Private collection closes while the owner menu is open',
  tags: ['!dev', 'interaction'],
  render: () => render('private'),
  play: async ({ canvasElement, mount }) => {
    const ready = Promise.withResolvers<PageStoryContext>();
    await mount(
      <CollectionPageFixture
        mode="private"
        visitor="Signed In"
        path={pagePaths['library-collection']}
        onReady={ready.resolve}
      />,
    );
    const { queryClient, router } = await ready.promise;
    const view = await detailReady({ canvasElement });
    const { title, description } = collectionRecording.collection;
    const book = collectionStoryMembers[0]!.subject.label.value;
    await expect(view.getByText(m.library_visibility_private(), { exact: true })).toBeVisible();
    await expect(view.getByText(description)).toBeVisible();
    await expect(await view.findByRole('link', { name: book })).toBeVisible();
    await expect(view.getByRole('button', { name: m.library_collection_edit() })).toBeEnabled();
    const trigger = view.getByRole('button', { name: m.library_collection_actions() });
    await userEvent.click(trigger);
    const actions = await menuForTrigger(trigger);
    await expect(actions.getByText(m.rwcountshelf_followers())).toBeVisible();

    // Keep the route and its open portal mounted until the session read settles.
    const url = router.state.location.publicHref;
    setStoryRequestContext({ visitor: 'Signed Out', url });
    const session = await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    await expect(session).toMatchObject({ state: 'signed-out', subject: null });
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(url);
    await expect(trigger).not.toBeInTheDocument();
    await expect(body.queryByText(m.rwcountshelf_followers())).toBeNull();
    for (const text of [title, description, book]) await expect(body.queryByText(text, { exact: false })).toBeNull();
    for (const name of [m.library_collection_edit(), m.library_follow(), m.library_following()])
      await expect(body.queryByRole('button', { name })).toBeNull();
  },
};

export const PrivateNotFound: Story = {
  name: 'Signed out, private collection unavailable',
  tags: ['!dev'],
  render: () => render('hidden', 'Signed Out'),
  play: async (context) => {
    await pageReady(context);
    await expect(within(context.canvasElement).getByRole('main')).toBeVisible();
  },
};

export const UnknownNotFound: Story = {
  name: 'Signed out, unknown collection',
  tags: ['!dev'],
  render: () => render('hidden', 'Signed Out', '/collections/00000000-0000-4000-8000-000000000000'),
  play: async (context) => {
    await pageReady(context);
    await expect(within(context.canvasElement).getByRole('main')).toBeVisible();
  },
};

export const UnlistedVisitor: Story = {
  name: 'Signed out, unlisted collection',
  render: () => render('unlisted', 'Signed Out'),
  play: async (context) => {
    const view = await detailReady(context);
    await expect(context.canvasElement.querySelector('[data-collection-reading-tools]')).toBeNull();
    await expect(view.getByRole('button', { name: m.library_collection_actions() })).toBeVisible();
    await expect(view.getByText(collectionItemCount(0))).toBeVisible();
    await expect(view.getByText(m.library_collection_empty())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.library_collection_add_items() })).toBeNull();
    await expect(
      view.queryByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) }),
    ).toBeNull();
    await expect(context.canvasElement.querySelector('[data-list-search]')).toBeNull();
    await expect(view.queryByRole('link', { name: 'The Little Prince' })).toBeNull();
    await expect(context.canvasElement.ownerDocument.querySelector('script[type="application/ld+json"]')).toBeNull();
  },
};

export const PublicVisitor: Story = {
  name: 'Signed out, public collection',
  tags: ['!dev'],
  parameters: {
    docs: {
      description: {
        story:
          'Constructed own-cover DTO using the existing imported-cover fixture through the default page caller; not a newly recorded Collection cover response or native evidence.',
      },
    },
  },
  render: () => render('presentation', 'Signed Out'),
  play: async (context) => {
    const view = await detailReady(context);
    await expect(context.canvasElement.querySelector('[data-collection-reading-tools]')).toBeNull();
    await view.findByRole('link', { name: 'The Tale of Genji' });
    const identity = context.canvasElement.querySelector('[data-collection-cover-source="owner"]');
    await expect(identity).toBeVisible();
    await expect(identity!.querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', defaultCoverRatio);
    await expect(identity!.querySelector('img')).toHaveAttribute(
      'src',
      coverSrc(subjectRecording.summary.cover.media, 'webp', 320),
    );
    const { credit } = subjectRecording.summary.cover;
    const article = identity!.closest('article')!;
    await expect(article.lastElementChild).toBeVisible();
    await expect(article.lastElementChild).toHaveTextContent(credit.rightsHolder);
    const title = view.getByRole('heading', { level: 1 }).textContent!;
    const open = view.getByRole('button', { name: m.subject_cover_open({ title }) });
    await userEvent.click(open);
    const dialog = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', { name: title });
    await expect(dialog).toHaveTextContent(credit.rightsHolder);
    await expect(dialog).toHaveTextContent(credit.license);
    await userEvent.click(within(dialog).getByRole('button', { name: m.subject_cover_close() }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  },
};

export const Empty: Story = {
  name: 'Owner, empty collection',
  tags: ['!dev'],
  render: () => render('empty'),
  play: async (context) => {
    const view = await detailReady(context);
    await expect(view.getByText(m.library_collection_empty())).toBeVisible();
  },
};

export const OnePage: Story = {
  name: 'Owner, one page of members',
  tags: ['!dev'],
  render: () => render('one-page'),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('link', { name: 'Snow Country' });
    await expect(
      view.queryByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
    ).toBeNull();
  },
};

export const ManyPages: Story = {
  name: 'Owner, multiple pages of members',
  tags: ['!dev'],
  render: () => render('many-pages'),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) });
  },
};

export const NotesAndDuplicates: Story = {
  name: 'Owner, duplicate members with notes',
  tags: ['!dev'],
  render: () => render('notes-duplicates'),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByText('A second occurrence with its own note.');
    await view.findByText(m.library_collection_item_count({ count: 5 }), {
      exact: true,
    });
    await expect(view.getAllByRole('link', { name: 'Snow Country' })).toHaveLength(2);
  },
};

export const LongNotesSparseContinuation: Story = {
  name: 'Owner, long notes with sparse continuation',
  parameters: {
    docs: {
      description: {
        story:
          'Actual browse route. Duplicate occurrences keep distinct IDs for one mixed-script identity, document-derived notes, and a withheld member without invented facts. Continuation stays offered for empty slices. Overflow, keyboard and target-size are unmeasured until admitted capture; canonical ID comes from the admitted index.',
      },
    },
  },
  render: () => render('long-notes-sparse'),
  play: async (context) => {
    const view = await detailReady(context);
    await expect(view.getAllByRole('link', { name: collectionLongNotesSparse.identity })).toHaveLength(2);
    const body = within(context.canvasElement.ownerDocument.body);
    const input = await within(context.canvasElement).findByRole('searchbox', { name: m.rw_collections_query() });
    await userEvent.type(input, 'unmatched phrase{Enter}');
    await waitFor(() => expect(body.getByText(m.search_no_results())).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.clear(input);
    await userEvent.type(input, '雪国{Enter}');
    const finder = within(await body.findByRole('dialog', { name: m.rw_collections_jump() }));
    const matches = finder.getAllByText(collectionLongNotesSparse.identity);
    await expect(matches).toHaveLength(2);
    await userEvent.click(matches[1]!);
    const second = context.canvasElement.querySelector(
      `[data-collection-member-id="${collectionLongNotesSparse.occurrenceIds[1]}"]`,
    );
    await waitFor(() => expect(second).toHaveFocus());
    const openers = [...context.canvasElement.querySelectorAll<HTMLButtonElement>('[data-collection-detail-opener]')];
    for (const [index, note] of collectionLongNotesSparse.notes.entries()) {
      await userEvent.click(openers[index]!);
      const detail = context.canvasElement.querySelector<HTMLElement>('[data-slot="member-reading-detail"]')!;
      await expect(openers[index]).toHaveFocus();
      const renderedNote = detail.querySelector('[data-slot="collection-member-note"]');
      await expect(renderedNote).toBeVisible();
      expect(renderedNote?.textContent).toBe(note);
      await userEvent.click(within(detail).getByRole('button', { name: m.collection_reading_close() }));
      await expect(openers[index]).toHaveFocus();
    }
    await view.findByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) });
    const withheld = context.canvasElement.querySelector<HTMLElement>(
      `[data-collection-member-id="${collectionLongNotesSparse.withheldOccurrenceId}"][data-collection-occurrence-availability="unavailable"]`,
    );
    await expect(withheld).toBeVisible();
    await expect(within(withheld!).getByRole('heading', { name: m.library_subject_unavailable() })).toBeVisible();
    await expect(view.queryByRole('link', { name: (accessibleName) => accessibleName === 'Snow Country' })).toBeNull();
  },
};

export const DeepPage: Story = {
  name: 'Owner, deeper members',
  tags: ['!dev'],
  render: () => render('deep-page', 'Signed In', `${pagePaths['library-collection']}?cursor=page-two`),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('link', { name: 'The Little Prince' });
  },
};

export const EmptyLaterWindow: Story = {
  name: 'Owner, empty final members page',
  render: () =>
    render(
      'long-notes-sparse',
      'Signed In',
      `${pagePaths['library-collection']}?cursor=${collectionLongNotesSparse.emptyCursor}&layout=grid`,
    ),
  play: async (context) => {
    const canvas = await detailReady(context);
    await expect(await canvas.findByRole('heading', { name: m.library_dynamic_page_reader_empty() })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: memberPageLabel(m.rwshelfspot_page_links()) })).toBeNull();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
    await expect(
      canvas.queryByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
    ).toBeNull();
    const first = canvas.getByRole('link', {
      name: (name) => name.startsWith(memberPageLabel(m.library_dynamic_page_reader_first_page())),
    });
    const address = new URL(first.getAttribute('href')!, window.location.origin);
    await expect(address.searchParams.get('cursor')).toBeNull();
    await expect(address.searchParams.get('layout')).toBe('grid');
  },
};

export const FinalPage: Story = {
  name: 'Owner, last members',
  tags: ['!dev'],
  render: () => render('final-page', 'Signed In', `${pagePaths['library-collection']}?cursor=page-three`),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('link', { name: 'Kokoro' });
    await expect(
      view.queryByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
    ).toBeNull();
  },
};

export const Preparing: Story = {
  name: 'Owner, page unavailable',
  tags: ['!dev'],
  render: () => render('preparing'),
  play: async (context) => {
    await pageReady(context);
    await expect(within(context.canvasElement).getByRole('main')).toBeVisible();
  },
};

export const RestartAfterEpochChange: Story = {
  name: 'Owner, refreshed member list',
  tags: ['!dev'],
  render: () => render('stale', 'Signed In', `${pagePaths['library-collection']}?cursor=old-epoch`),
  play: async (context) => {
    const view = await detailReady(context);
    await view.findByRole('link', { name: 'Snow Country' });
  },
};

export const ReaderPrivate: Story = {
  ...variantStory(variants.ReaderPrivate),
  name: 'A private collection as a visitor',
};
export const MembersPreparing: Story = {
  name: 'Members preparing',
  render: () => <PageStory visitor="Signed In" path={`/collections/${collectionReadStoryIds.preparing}`} />,
  play: async (context) => {
    await variantReady(context, 'A collection across many kinds of work');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_dynamic_preparing())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: memberPageLabel(m.rwshelfspot_page_links()) })).toBeNull();
    await expect(context.canvasElement.querySelector('[data-list-search]')).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: (name) => name.startsWith(m.rw_collections_page_order()) }),
    ).toBeNull();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_collection_export_download() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_collection_export_copy() })).toBeNull();
  },
};

export const Unavailable: Story = {
  name: 'Retry missing items',
  render: () => <PageStory visitor="Signed In" path={`/collections/${collectionReadStoryIds.unavailable}`} />,
  play: async (context) => {
    await variantReady(context, 'A collection across many kinds of work');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_dynamic_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_reload() }));
    await expect(await canvas.findByText(m.library_dynamic_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: memberPageLabel(m.rwshelfspot_page_links()) })).toBeNull();
  },
};

export const Error: Story = {
  name: 'Retry opening the collection',
  render: () => <PageStory visitor="Signed Out" path={`/collections/${collectionReadStoryIds.error}`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.dependency_unavailable_heading() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.status_retry() })).toBeEnabled();
    await expect(within(context.canvasElement).queryByText(m.library_collection_empty())).toBeNull();
  },
};
