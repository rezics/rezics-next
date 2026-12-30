import { storyCover } from '../../../../scripts/storybook/media.ts';
import { coverSrc } from '../stories/media-fixtures.ts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useState, type ReactNode } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { fallbackListPresentation, type CoverSubject } from './cover.tsx';
import { CoverCard, CoverGrid } from './cover-card.tsx';
import { MemberListRow, MemberReadingDetail, MemberReadingItem } from './list-presentation.tsx';
import { Button } from '../shadcn/button.tsx';
import { settled, withSurface } from '../stories/support.tsx';
import { waitForFocus } from '../test/focus.ts';

const book: CoverSubject = { id: 'moon', title: 'The Moon over Port Meridian', types: ['schema:Book'] };
const movie: CoverSubject = { id: 'mountains', title: 'October in the White Mountains', types: ['schema:Movie'] };
const anime: CoverSubject = { id: 'wave', title: 'Beneath the Wave', types: ['rezics:AnimeRelease'] };
const music: CoverSubject = { id: 'square', title: 'Miniatures', types: ['schema:MusicAlbum'] };
const recipe: CoverSubject = { id: 'dragon', title: 'Plums preserved in a ceramic jar', types: ['schema:Recipe'] };
const person: CoverSubject = { id: 'portrait', title: 'The Painter', types: ['schema:Person'] };
const organization: CoverSubject = { id: 'list-organization', title: 'A studio', types: ['schema:Organization'] };
const unknown: CoverSubject = { id: 'list-unknown', title: 'Unclassified work', types: ['type:NotReleased'] };

const meta = {
  title: 'Data Display/List Presentation',
  component: MemberListRow,
  args: { href: '/book', subject: book, cover: null, src: coverSrc, title: book.title },
  decorators: [withSurface],
  parameters: { layout: 'padded' },
} satisfies Meta<typeof MemberListRow>;
export default meta;
type Story = StoryObj<typeof meta>;

function Row({
  subject,
  withheld = false,
  children,
}: {
  subject: CoverSubject;
  withheld?: boolean;
  children?: ReactNode;
}) {
  const listPresentation = fallbackListPresentation(subject.types);
  const { cover } = storyCover(subject.id);
  return (
    <MemberListRow
      href={`/${subject.id}`}
      subject={subject}
      cover={withheld ? { ...cover, withheld: 'suitability' } : cover}
      src={coverSrc}
      title={subject.title}
      {...(listPresentation ? { listPresentation } : {})}
    >
      {children}
    </MemberListRow>
  );
}

export const Book: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={book}>
        <p className="text-sm text-muted-foreground">book</p>
      </Row>
    </ul>
  ),
  async play({ canvasElement }) {
    const link = within(canvasElement).getByRole('link', { name: book.title });
    await userEvent.click(canvasElement);
    await userEvent.tab();
    await expect(link).toHaveFocus();
  },
};

export const Video: Story = {
  name: 'Film',
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={movie}>
        <p className="text-sm text-muted-foreground">film</p>
      </Row>
    </ul>
  ),
};

export const Anime: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={anime}>
        <p className="text-sm text-muted-foreground">Anime release</p>
      </Row>
    </ul>
  ),
};

export const Music: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={music}>
        <p className="text-sm text-muted-foreground">album</p>
      </Row>
    </ul>
  ),
};

export const Recipe: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={recipe}>
        <p className="text-sm text-muted-foreground">recipe</p>
      </Row>
    </ul>
  ),
};

const mixedSubjects: { subject: CoverSubject; label: string; missing?: boolean }[] = [
  { subject: book, label: 'book' },
  { subject: movie, label: 'film' },
  { subject: anime, label: 'Anime release' },
  { subject: music, label: 'album' },
  { subject: person, label: 'person' },
  { subject: organization, missing: true, label: 'organization' },
  { subject: recipe, label: 'recipe' },
  { subject: unknown, missing: true, label: 'Type unavailable' },
];
const mixedRatio = '5:7' as const;

export const Mixed: Story = {
  name: 'Mixed cards',
  render: () => (
    <CoverGrid ratio={mixedRatio}>
      {mixedSubjects.map(({ subject, label, missing }, index) => (
        <CoverCard
          key={subject.id}
          href={`/${subject.id}`}
          title={subject.title}
          secondary={label}
          cover={{
            subject,
            cover: missing ? null : storyCover(subject.id).cover,
            src: coverSrc,
          }}
          {...(index === 0
            ? { menuEntries: [{ type: 'item' as const, label: 'Inspect menu', onSelect: () => {} }] }
            : {})}
        />
      ))}
    </CoverGrid>
  ),
  async play({ canvasElement }) {
    const cards = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot="cover-card"]')];
    const ratios = cards.map((card) => card.querySelector('[data-slot="cover"]')?.getAttribute('data-ratio'));
    await expect(ratios).toEqual(mixedSubjects.map(() => '5:7'));
    for (const index of [1, 2, 3]) {
      await expect(cards[index]!.querySelector('[data-slot="cover"]')).toHaveAttribute('data-fit', 'contain');
      await expect(cards[index]!.querySelector('img')).toHaveClass('object-contain');
    }
    await expect(cards[6]!.querySelector('[data-slot="cover"]')).toHaveAttribute('data-fit', 'cover');
    await expect(cards[5]!.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'placeholder');

    const trigger = within(cards[0]!).getByRole('button', { name: `More actions for ${book.title}` });
    await userEvent.click(trigger);
    const dialog = screen.queryByRole('dialog');
    if (dialog) {
      await expect(within(await settled(dialog)).getByRole('button', { name: 'Inspect menu' })).toBeVisible();
      await userEvent.keyboard('{Escape}');
    } else {
      await expect(await settled(await screen.findByRole('menu'))).toBeVisible();
      await expect(screen.getByRole('menuitem', { name: 'Inspect menu' })).toBeVisible();
      await userEvent.keyboard('{Escape}');
    }
    await waitForFocus(trigger);
    await expect(trigger).toHaveFocus();
  },
};

export const MissingImage: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <MemberListRow href="/missing" subject={book} cover={null} src={coverSrc} title={book.title}>
        <p className="text-sm text-muted-foreground">book</p>
      </MemberListRow>
    </ul>
  ),
};

export const Withheld: Story = {
  name: 'Suitability withheld',
  render: () => (
    <ul className="max-w-3xl">
      <Row subject={anime} withheld>
        <p className="text-sm text-muted-foreground">Anime release</p>
      </Row>
    </ul>
  ),
  async play({ canvasElement }) {
    const button = within(canvasElement).getByRole('button', { name: 'Show cover' });
    const frame = canvasElement.querySelector('[data-slot="cover"]');
    await expect(frame).toHaveAttribute('data-state', 'withheld');
    await expect(canvasElement.querySelector('img')).toBeNull();
    await userEvent.click(button);
    await waitFor(() => expect(frame).toHaveAttribute('data-state', 'loaded'));
  },
};

export const KeyFacts: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <MemberListRow
        href="/book"
        subject={book}
        cover={null}
        src={coverSrc}
        title={book.title}
        listPresentation={{ imageAspect: 'portrait', keyFacts: ['schema:genre'] }}
      >
        <p className="text-sm text-muted-foreground" data-property="schema:genre">
          Fable
        </p>
      </MemberListRow>
    </ul>
  ),
};

export const IntegratedMember: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <MemberListRow
        href="/book"
        subject={book}
        cover={storyCover(book.id).cover}
        src={coverSrc}
        title={book.title}
        titleLang="en"
        listPresentation={{ imageAspect: 'landscape', keyFacts: ['schema:genre'] }}
        ratio="5:7"
        storyOverlay
        trailing={<button type="button">More actions</button>}
      >
        <p data-slot="member-list-row-facts" className="text-sm">
          Genre: <a href="/genres/fantasy">Fantasy</a>
        </p>
      </MemberListRow>
    </ul>
  ),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector('[data-overlay="visible"]')).not.toBeNull();
    await expect(within(canvasElement).getByRole('heading', { name: book.title })).toBeVisible();
    await expect(within(canvasElement).getByRole('link', { name: book.title })).toHaveAttribute('href', '/book');
    await expect(within(canvasElement).getByRole('link', { name: 'Fantasy' })).toHaveAttribute(
      'href',
      '/genres/fantasy',
    );
    await expect(within(canvasElement).getByRole('button', { name: 'More actions' })).toBeVisible();
  },
};

const readingExamples = [
  {
    id: 'covered-occurrence',
    subject: book,
    title: book.title,
    cover: storyCover(book.id).cover,
    metadata: 'A supplied fact in the covered tile.',
    note: 'A long supplied note. ' + 'The full occurrence remains in the reading sequence. '.repeat(16).trim(),
  },
  {
    id: 'placeholder-occurrence',
    subject: book,
    title: book.title,
    cover: null,
    metadata: 'A repeated Subject with a different occurrence and its own supplied summary.',
    note: 'The second occurrence has independent supplied details.',
  },
  {
    id: 'unavailable-occurrence',
    subject: null,
    title: 'An unavailable member with a deliberately long title',
    cover: null,
    metadata: 'No subject was supplied for this occurrence.',
    note: 'The supplied occurrence note is still available.',
  },
];

function CollectionReadingExample({ layout }: { layout: 'list' | 'grid' }) {
  const detailId = useId();
  const [selection, select] = useState<{ index: number; opener: HTMLButtonElement }>();
  const items = readingExamples.map((member, index) => (
    <MemberReadingItem
      key={member.id}
      layout={layout}
      {...(member.subject
        ? {
            href: `/subjects/${member.subject.id}`,
            cover: { subject: member.subject, cover: member.cover, src: coverSrc },
          }
        : {})}
      title={member.title}
      occurrenceId={member.id}
      occurrenceLabel={`${member.title}, item ${index + 1}`}
      position={`Position ${index + 1} on this page`}
      metadata={<p className="text-sm">{member.metadata}</p>}
      evidence={layout === 'grid' ? <p className="text-sm">Action evidence remains visible.</p> : null}
      detailId={detailId}
      expanded={selection?.index === index}
      inspectLabel="Inspect details"
      onInspect={(opener) => select({ index, opener })}
      onClose={() => select(undefined)}
      detail={
        selection?.index === index ? (
          <MemberReadingDetail
            id={detailId}
            title={`${member.title}, item ${index + 1}`}
            closeLabel="Close details"
            opener={selection.opener}
            onClose={() => select(undefined)}
          >
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{member.note}</p>
          </MemberReadingDetail>
        ) : null
      }
    />
  ));
  return (
    <div className={layout === 'grid' ? 'max-w-lg space-y-4' : 'max-w-3xl space-y-4'}>
      {layout === 'grid' ? (
        <div role="list">
          <CoverGrid ratio="5:7">{items}</CoverGrid>
        </div>
      ) : (
        <ul className="divide-y divide-border">{items}</ul>
      )}
      {selection === undefined && <div id={detailId} hidden />}
      <nav aria-label="Collection pages">
        <Button variant="outline" nativeButton={false} render={<a role="link" href="/collections/next" />}>
          More
        </Button>
      </nav>
    </div>
  );
}

async function inspectReadingExamples(canvasElement: HTMLElement, layout: 'list' | 'grid') {
  const items = [
    ...canvasElement.querySelectorAll<HTMLElement>(
      layout === 'grid' ? '[data-slot="collection-member-card"]' : 'ul > li',
    ),
  ];
  await expect(items).toHaveLength(3);
  if (layout === 'grid') {
    await expect(items[0]!.querySelector('[data-slot="cover-card"] [data-slot="cover"]')).not.toBeNull();
    await expect(items[1]!.querySelector('[data-slot="cover-placeholder-title"]')).not.toBeNull();
    await expect(items[2]!.querySelector('[data-slot="cover-card"]')).toBeNull();
  }
  const openers = items.map((item) => item.querySelector<HTMLButtonElement>('[data-collection-detail-opener]')!);
  const more = within(canvasElement).getByRole('link', { name: 'More' });
  const doc = canvasElement.ownerDocument;
  const view = doc.defaultView!;
  const touchTarget = view.matchMedia('(width < 48rem), (pointer: coarse)').matches;
  for (const [index, item] of items.entries()) {
    const opener = openers[index]!;
    const subject = readingExamples[index]!.subject;
    if (subject) {
      const titleLink = within(item).getByRole('link', { name: subject.title });
      await expect(titleLink).toHaveAccessibleName(subject.title);
      const title =
        layout === 'grid' ? titleLink : item.querySelector<HTMLElement>('[data-slot="member-list-row-title"]')!;
      title.scrollIntoView({ block: 'center' });
      const { left, top, width, height } = title.getBoundingClientRect();
      const hit = doc.elementFromPoint(left + width / 2, top + height / 2);
      await expect(hit?.closest('a')).toBe(titleLink);
    }
    opener.scrollIntoView({ block: 'center' });
    let pointerTarget: Element = opener;
    if (touchTarget) {
      const { left: x, top: y, width, height } = opener.getBoundingClientRect();
      const itemRect = item.getBoundingClientRect();
      await expect(width).toBeGreaterThanOrEqual(44);
      await expect(height).toBeGreaterThanOrEqual(44);
      await expect(y).toBeGreaterThanOrEqual(itemRect.top);
      await expect(y + height).toBeLessThanOrEqual(itemRect.bottom + 1);
      for (const hitX of [x + 1, x + width / 2, x + width - 1]) {
        await expect(doc.elementFromPoint(hitX, y + height / 2)).toBe(opener);
      }
      for (const hitY of [y + 1, y + height - 1]) {
        await expect(doc.elementFromPoint(x + width / 2, hitY)).toBe(opener);
      }
      pointerTarget = doc.elementFromPoint(x + width / 2, y + height - 1)!;
    }
    const scrollY = view.scrollY;
    if (index === 1) {
      opener.focus();
      await userEvent.keyboard('{Enter}');
    } else {
      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: pointerTarget },
        { keys: '[/MouseLeft]', target: pointerTarget },
      ]);
    }
    await expect(Math.abs(view.scrollY - scrollY)).toBeLessThanOrEqual(1);
    await expect(opener).toHaveFocus();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    const detail = item.querySelector<HTMLElement>('[data-slot="member-reading-detail"]')!;
    await expect(detail).toBeVisible();
    await expect(detail).toHaveTextContent(readingExamples[index]!.note);
    await expect(canvasElement.querySelectorAll('[data-slot="member-reading-detail"]')).toHaveLength(1);
    await expect(detail.getBoundingClientRect().bottom).toBeLessThanOrEqual(item.getBoundingClientRect().bottom + 1);
    await expect(more.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      Math.max(...items.map((current) => current.getBoundingClientRect().bottom)),
    );
    await userEvent.tab();
    await expect(within(detail).getByRole('button', { name: 'Close details' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(opener).toHaveFocus();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(item.querySelector('[data-slot="member-reading-detail"]')).toBeNull();
  }
  more.scrollIntoView({ block: 'center' });
  await expect(more.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    Math.max(...items.map((item) => item.getBoundingClientRect().bottom)),
  );
}

export const CollectionReadingGrid: Story = {
  name: 'Inspect a grid member',
  render: () => <CollectionReadingExample layout="grid" />,
  play: async ({ canvasElement }) => inspectReadingExamples(canvasElement, 'grid'),
};

export const CollectionReadingList: Story = {
  name: 'Inspect a list member',
  render: () => <CollectionReadingExample layout="list" />,
  play: async ({ canvasElement }) => inspectReadingExamples(canvasElement, 'list'),
};

export const UnknownType: Story = {
  render: () => (
    <ul className="max-w-3xl">
      <MemberListRow href="/unknown" subject={unknown} cover={null} src={coverSrc} title={unknown.title}>
        <p className="text-sm text-muted-foreground">Type unavailable</p>
      </MemberListRow>
    </ul>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-slot="cover"]')).toHaveAttribute('data-ratio', '5:7');
    await expect(canvasElement.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'placeholder');
  },
};
