import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useState } from 'react';
import { artworkCover, coverSrc } from '../../../../scripts/storybook/media.ts';
import { swatchSrc } from '../stories/media-fixtures.ts';
import { dismissed, settled, withSurface } from '../stories/support.tsx';
import { Cover, sharedRatio, type CoverRatio, type CoverSize, type CoverSubject, type CoverSummary } from './cover.tsx';
import { CoverViewer } from './cover-viewer.tsx';

const brokenSrc = () => 'data:image/png;base64,AAAA';
const bookArt = artworkCover('moon');
const characterArt = artworkCover('portrait');
const albumArt = artworkCover('square');
const gameArt = artworkCover('wave');
const recipeArt = artworkCover('dragon');
const withheld: CoverSummary = { ...gameArt.cover, withheld: 'suitability' };

const book: CoverSubject = {
  id: '0192-book',
  title: 'The Moon over Port Meridian',
  types: ['schema:Book', 'schema:CreativeWork', 'schema:Thing'],
  byline: 'Rin Mori',
};
const person: CoverSubject = { id: '0192-person', title: 'The Painter', types: ['wd:Q95074', 'schema:Thing'] };
const album: CoverSubject = {
  id: '0192-album',
  title: 'Miniatures',
  types: ['schema:MusicAlbum', 'schema:CreativeWork'],
  byline: 'Field Notes Trio',
};
const recipe: CoverSubject = {
  id: '0192-recipe',
  title: 'Plums preserved in a ceramic jar',
  types: ['schema:Recipe'],
  byline: 'Rezics kitchen',
};
const game: CoverSubject = {
  id: '0192-game',
  title: 'Beneath the Wave',
  types: ['schema:VideoGame', 'schema:CreativeWork'],
  byline: 'Haru Works',
};
const classic: CoverSubject = {
  id: '0192-cjk',
  title: '吾輩は猫である 夏目漱石全集 第一巻 新潮文庫 改版 解説付き',
  types: ['schema:Book', 'schema:CreativeWork'],
  byline: '夏目漱石',
};

const sizes: CoverSize[] = ['xs', 'sm', 'md', 'lg', 'xl'];

const meta = {
  title: 'Media/Cover',
  component: Cover,
  tags: ['autodocs'],
  args: { subject: book, cover: null, size: 'md', src: coverSrc },
  parameters: {
    docs: {
      description: {
        component:
          'Fictional works use open-access art at its native proportions. Every kind defaults to the same portrait frame and its width from a named size, so nothing shifts while an image loads, fails or is withheld. A missing, failed or taken-down image shows the typographic placeholder: the title in the Work title face and the byline in the interface face on a colour fixed by the subject. Covers withheld for suitability stay blurred behind a label and a reveal control. A subject page opens its cover viewer from a usable image.',
      },
    },
  },
  decorators: [withSurface],
} satisfies Meta<typeof Cover>;
export default meta;
type Story = StoryObj<typeof meta>;

function Row({ label, kind, children }: { label: string; kind: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2" data-row={kind}>
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap items-end gap-4">{children}</div>
    </section>
  );
}

function Grid() {
  return (
    <div className="flex flex-col gap-8">
      <Row kind="image" label="Image available">
        {sizes.map((size) => (
          <Cover key={size} subject={book} {...bookArt} size={size} />
        ))}
        <div className="w-28">
          <Cover subject={book} {...bookArt} size="fill" />
        </div>
      </Row>
      <Row kind="none" label="No image">
        {sizes.map((size) => (
          <Cover key={size} subject={book} cover={null} size={size} src={coverSrc} />
        ))}
        <div className="w-28">
          <Cover subject={book} cover={null} size="fill" src={coverSrc} />
        </div>
        <div className="w-12">
          <Cover subject={book} cover={null} size="fill" src={coverSrc} />
        </div>
      </Row>
      <Row kind="error" label="Load error">
        {sizes.map((size) => (
          <Cover key={size} subject={person} cover={characterArt.cover} size={size} src={brokenSrc} />
        ))}
      </Row>
      <Row kind="withheld" label="Withheld for suitability">
        {sizes.map((size) => (
          <Cover key={size} subject={game} cover={withheld} size={size} src={coverSrc} />
        ))}
      </Row>
      <Row kind="down" label="Taken down">
        {sizes.map((size) => (
          <Cover key={size} subject={album} cover={null} size={size} src={coverSrc} />
        ))}
      </Row>
      <Row kind="ratios" label="Portrait defaults with portrait, square and wide artwork">
        <Cover subject={book} {...bookArt} size="md" />
        <Cover subject={person} {...characterArt} size="md" />
        <Cover subject={album} {...albumArt} size="md" />
        <Cover subject={game} {...gameArt} size="md" />
      </Row>
    </div>
  );
}

async function settledCovers(root: HTMLElement) {
  await waitFor(() => {
    for (const element of root.querySelectorAll('[data-row="image"] [data-slot="cover"]'))
      expect(element).toHaveAttribute('data-state', 'loaded');
    for (const element of root.querySelectorAll('[data-row="error"] [data-slot="cover"]'))
      expect(element).toHaveAttribute('data-state', 'placeholder');
  });
}

/** Every state at every size. */
export const States: Story = {
  render: () => <Grid />,
  play: async ({ canvasElement }) => {
    await settledCovers(canvasElement);
    for (const row of ['none', 'error', 'down'])
      for (const cover of canvasElement.querySelectorAll(`[data-row="${row}"] [data-slot="cover"]`))
        expect(cover).toHaveAttribute('data-state', 'placeholder');
    for (const cover of canvasElement.querySelectorAll('[data-row="withheld"] [data-slot="cover"]'))
      expect(cover).toHaveAttribute('data-state', 'withheld');
    expect(canvasElement.querySelector('[data-row="error"] img')).toBeNull();
    // All kinds reserve the same portrait area, independently of artwork orientation.
    for (const frame of canvasElement.querySelectorAll('[data-row="ratios"] [data-slot="cover"]')) {
      const { width, height } = frame.getBoundingClientRect();
      expect(height / width).toBeCloseTo(7 / 5, 1);
    }
  },
};

const measures = [
  { id: 'book', subject: book, art: bookArt },
  { id: 'character', subject: person, art: characterArt },
  { id: 'album', subject: album, art: albumArt },
  { id: 'recipe', subject: recipe, art: recipeArt },
];

/**
 * The browser measures the frame of each type before its image loads (the lazy images sit far below the first
 * screen, so they have not started), after it loads and after it fails.
 */
export const FrameKeepsSize: Story = {
  render: () => (
    <div>
      <div className="flex flex-wrap gap-4">
        {measures.map(({ id, subject, art }) => (
          <div key={id} data-case={`fail-${id}`}>
            <Cover subject={subject} cover={art.cover} size="md" src={brokenSrc} />
          </div>
        ))}
      </div>
      <div style={{ height: 12000 }} />
      <div className="flex flex-wrap gap-4">
        {measures.map(({ id, subject, art }) => (
          <div key={id} data-case={id}>
            <Cover subject={subject} {...art} size="md" />
          </div>
        ))}
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const cover = (id: string) => canvasElement.querySelector<HTMLElement>(`[data-case="${id}"] [data-slot="cover"]`)!;
    const size = (id: string) => {
      const { width, height } = cover(id).getBoundingClientRect();
      return { width: Math.round(width), height: Math.round(height) };
    };
    const expected = { width: 160, height: 224 };
    for (const { id } of measures) {
      expect(cover(id)).toHaveAttribute('data-state', 'loading');
      expect(size(id)).toEqual(expected);
    }
    for (const { id } of measures) {
      await waitFor(() => expect(cover(`fail-${id}`)).toHaveAttribute('data-state', 'placeholder'));
      expect(size(`fail-${id}`)).toEqual(expected);
    }
    cover('book').scrollIntoView();
    for (const { id } of measures) {
      await waitFor(() => expect(cover(id)).toHaveAttribute('data-state', 'loaded'));
      expect(size(id)).toEqual(expected);
    }
  },
};

/** A failed image becomes the typographic placeholder: no broken-image icon, the title and byline in its place. */
export const ImageFails: Story = {
  args: { subject: book, cover: bookArt.cover, size: 'lg', src: brokenSrc },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector<HTMLElement>('[data-slot="cover"]')!;
    await waitFor(() => expect(frame).toHaveAttribute('data-state', 'placeholder'));
    expect(canvasElement.querySelector('img')).toBeNull();
    expect(canvasElement.querySelector('svg')).toBeNull();
    expect(within(frame).getByText('The Moon over Port Meridian')).toBeVisible();
    expect(within(frame).getByText('Rin Mori')).toBeVisible();
  },
};

/** The placeholder never shows a letter or an icon alone, even for long CJK titles, long bylines and no byline. */
export const LongTitles: Story = {
  render: () => (
    <div className="flex flex-col gap-6" data-row="long">
      {(['sm', 'md', 'lg'] as const).map((size) => (
        <div key={size} className="flex flex-wrap items-end gap-4">
          <Cover subject={classic} cover={null} size={size} src={coverSrc} />
          <Cover
            subject={{
              id: 'long-latin',
              title: 'A Very Long Title That Keeps Going: Being the Complete and Annotated Account of Everything',
              types: ['schema:Book'],
              byline: 'A Contributor With an Exceptionally Long Name and Several Honorifics',
            }}
            cover={null}
            size={size}
            src={coverSrc}
          />
          <Cover subject={{ ...person, byline: undefined }} cover={null} size={size} src={coverSrc} />
          <Cover subject={{ ...classic, id: 'cjk-2' }} cover={bookArt.cover} size={size} src={brokenSrc} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      for (const frame of canvasElement.querySelectorAll('[data-slot="cover"]'))
        expect(frame).toHaveAttribute('data-state', 'placeholder');
    });
    for (const frame of canvasElement.querySelectorAll<HTMLElement>('[data-slot="cover"]')) {
      // Nothing spills out of the frame.
      const box = frame.getBoundingClientRect();
      for (const text of frame.querySelectorAll('p')) {
        const inner = text.getBoundingClientRect();
        expect(inner.right).toBeLessThanOrEqual(box.right + 1);
        expect(inner.bottom).toBeLessThanOrEqual(box.bottom + 1);
      }
    }
  },
};

const mixed = [
  { subject: book, art: bookArt },
  { subject: game, art: gameArt },
  { subject: album, art: albumArt },
  { subject: person, art: characterArt },
  { subject: recipe, art: recipeArt },
  {
    subject: { id: 'screen', title: 'October in the White Mountains', types: ['schema:Movie'] },
    art: artworkCover('mountains'),
  },
];

/** Mixed kinds share a stable portrait default; wide and square artwork stays whole. */
export const MixedRow: Story = {
  render: () => {
    const ratio: CoverRatio = sharedRatio(mixed.map((item) => item.subject));
    return (
      <div className="flex flex-wrap items-start gap-4" data-ratio={ratio} data-row="mixed">
        {mixed.map(({ subject, art }) => (
          <Cover key={subject.id} subject={subject} {...art} size="md" ratio={ratio} />
        ))}
        <Cover subject={classic} cover={null} size="md" ratio={ratio} src={coverSrc} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-row="mixed"]')!;
    expect(row).toHaveAttribute('data-ratio', '5:7');
    const frames = [...row.querySelectorAll<HTMLElement>('[data-slot="cover"]')];
    await waitFor(() => {
      for (const frame of frames) expect(frame).not.toHaveAttribute('data-state', 'loading');
    });
    for (const frame of frames) {
      expect(frame).toHaveAttribute('data-ratio', '5:7');
      expect(Math.round(frame.getBoundingClientRect().height)).toBe(224);
    }
    // Landscape package art is shown whole; a portrait image fills its frame.
    expect(frames[1]).toHaveAttribute('data-fit', 'contain');
    expect(frames[0]).toHaveAttribute('data-fit', 'cover');
  },
};

/** Covers withheld for suitability stay behind a label and a reveal control until the viewer reveals them. */
export const WithheldReveal: Story = {
  args: { subject: game, cover: withheld, size: 'lg' },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await step('the cover is blurred behind a label and a control', async () => {
      expect(canvas.getByText('Sensitive cover')).toBeVisible();
      expect(canvasElement.querySelector('img')).toBeNull();
      expect(canvasElement.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'withheld');
    });
    await step('revealing shows the image', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Show cover' }));
      await waitFor(() =>
        expect(canvasElement.querySelector('[data-slot="cover"]')).toHaveAttribute('data-state', 'loaded'),
      );
      expect(canvas.queryByText('Sensitive cover')).toBeNull();
      expect(canvas.getByRole('img', { name: 'Beneath the Wave' })).toBeVisible();
    });
  },
};

function ViewerExample({
  id,
  cover,
  src,
  subject,
}: {
  id: string;
  cover: CoverSummary;
  src: (media: string, format: 'webp' | 'avif', width: number) => string;
  subject: CoverSubject;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div data-case={id} className="flex items-start gap-4">
      <Cover
        subject={subject}
        cover={cover}
        size="lg"
        src={src}
        action={{ label: `Open cover: ${subject.title}`, onActivate: () => setOpen(true) }}
      />
      <CoverViewer
        subject={subject}
        cover={cover}
        src={src}
        labels={{ title: subject.title, via: 'via', close: 'Close cover', unavailable: 'Image unavailable' }}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}

// The synthetic long credit belongs only to the colour swatch.
const longCredit: CoverSummary = {
  media: 'swatch',
  width: 30,
  height: 45,
  variants: [{ format: 'webp', width: 30 }],
  placeholder: { color: '#5a4632', thumbhash: '' },
  focalPoint: null,
  credit: {
    rightsHolder: 'The Society of Illustrators, Restorers, Translators, and Independent Archive Contributors',
    license: 'CC-BY-4.0',
  },
};

/** Open the original cover to see its rights holder, source link and licence. */
export const CreditViewer: Story = {
  name: 'Credit Viewer',
  render: () => (
    <div className="flex flex-wrap items-start gap-8">
      <ViewerExample id="linked" subject={book} {...bookArt} />
      <ViewerExample id="licensed" subject={recipe} {...recipeArt} />
      <ViewerExample
        id="long-rights-holder"
        subject={classic}
        cover={longCredit}
        src={(media, format, width) => swatchSrc({ media, format, width })}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const open = async (id: string, subject: CoverSubject, keyboard = false) => {
      const example = within(canvasElement.querySelector<HTMLElement>(`[data-case="${id}"]`)!);
      const trigger = await example.findByRole('button', { name: `Open cover: ${subject.title}` });
      if (keyboard) {
        trigger.focus();
        await expect(trigger).toHaveFocus();
        await userEvent.keyboard('{Enter}');
      } else {
        await userEvent.click(trigger);
      }
      const dialog = await within(document.body).findByRole('dialog', { name: subject.title });
      return within(await settled(dialog));
    };
    const close = async () => {
      await userEvent.keyboard('{Escape}');
      await dismissed('dialog');
    };
    const linked = await open('linked', book);
    const credit = bookArt.cover.credit;
    await expect(linked.getByText(credit.rightsHolder, { exact: false })).toBeVisible();
    await expect(linked.getByRole('link', { name: credit.via.name })).toHaveAttribute('href', credit.via.url);
    await close();
    const licensed = await open('licensed', recipe, true);
    await expect(licensed.getByText(recipeArt.cover.credit.license, { exact: false })).toBeVisible();
    await close();
    const long = await open('long-rights-holder', classic);
    await expect(long.getByText(/Society of Illustrators/)).toBeVisible();
    await close();
  },
};

/** The page's own cover loads eagerly with high priority; a decorative repeat has empty alt text. */
export const PriorityAndDecorative: Story = {
  render: () => (
    <div className="flex items-start gap-4">
      <div data-case="page">
        <Cover subject={book} {...bookArt} size="lg" priority />
      </div>
      <div data-case="repeat">
        <Cover subject={book} {...bookArt} size="sm" decorative />
      </div>
      <div data-case="other">
        <Cover subject={book} {...bookArt} size="sm" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const image = (id: string) => canvasElement.querySelector<HTMLImageElement>(`[data-case="${id}"] img`)!;
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-case="page"] [data-slot="cover"]')).toHaveAttribute(
        'data-state',
        'loaded',
      ),
    );
    expect(image('page').loading).toBe('eager');
    expect(image('page').fetchPriority).toBe('high');
    expect(image('repeat').getAttribute('alt')).toBe('');
    expect(image('other').loading).toBe('lazy');
    expect(image('other').alt).toBe('The Moon over Port Meridian');
  },
};
