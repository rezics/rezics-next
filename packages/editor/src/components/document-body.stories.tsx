import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { parseDocument, serializeDocument, withDocumentIds, type DocumentSnapshot } from '@rezics/document';
import { spoilerDraft } from '../stories/writing/inline-spoiler.ts';
import { DocumentBody } from './document-body.tsx';

const snapshot = (profile: 'text' | 'blocks', content: DocumentSnapshot['doc']['content']): DocumentSnapshot => ({
  version: 'rezics-document-v1',
  profile,
  doc: { type: 'doc', content },
});
const meta = { title: 'Editor/Reading/Document Body', component: DocumentBody, tags: ['api-owner'] } satisfies Meta<
  typeof DocumentBody
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TextProfile: Story = {
  args: {
    document: snapshot('text', [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Reading notes' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' italic', marks: [{ type: 'italic' }] },
          { type: 'text', text: ' underline', marks: [{ type: 'underline' }] },
          { type: 'text', text: ' strike', marks: [{ type: 'strike' }] },
          { type: 'text', text: ' code', marks: [{ type: 'code' }] },
          { type: 'text', text: ' ruby', marks: [{ type: 'language', attrs: { lang: 'en' } }] },
          { type: 'ruby', attrs: { rt: 'book' }, content: [{ type: 'text', text: '本' }] },
        ],
      },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A quotation.' }] }] },
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A list item' }] }] },
        ],
      },
      {
        type: 'orderedList',
        attrs: { start: 2 },
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ordered item' }] }] },
        ],
      },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Task' }] }],
          },
        ],
      },
      { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'const answer = 42;' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Emphasis', marks: [{ type: 'textEmphasis' }] },
          { type: 'text', text: ' colored', marks: [{ type: 'textStyle', attrs: { color: '#123456' } }] },
          { type: 'text', text: ' language', marks: [{ type: 'language', attrs: { dir: 'rtl' } }] },
        ],
      },
      { type: 'horizontalRule' },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Reading notes' })).toBeVisible();
    await expect(canvas.getByRole('checkbox', { name: 'Task status' })).toBeChecked();
    await expect(canvas.getByText('const answer = 42;')).toBeVisible();
  },
};

export const BlocksProfile: Story = {
  args: {
    document: snapshot('blocks', [
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Title' }] }] },
              { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dune' }] }] },
            ],
          },
        ],
      },
      { type: 'image', attrs: { src: 'cover-1', alt: 'Desert planet cover', width: 320, height: 480 } },
      { type: 'media', attrs: { src: 'media-1', kind: 'file', caption: 'Audio edition' } },
      { type: 'extensionBlock', attrs: { definition: 'rating', fallback: '4 stars' } },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Inline component: ' },
          { type: 'extensionInline', attrs: { definition: 'badge', fallback: 'Verified' } },
          { type: 'hardBreak' },
          { type: 'text', text: 'after break' },
        ],
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('table')).toBeVisible();
    await expect(canvas.getByRole('img', { name: 'Desert planet cover' })).toBeVisible();
    await expect(canvas.getByText('4 stars')).toBeVisible();
  },
};

export const SafeLinks: Story = {
  args: {
    document: snapshot('text', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Website', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] },
          { type: 'text', text: ' email', marks: [{ type: 'link', attrs: { href: 'mailto:reader@example.com' } }] },
          { type: 'text', text: ' unsafe', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
        ],
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Website' })).toHaveAttribute(
      'rel',
      'noopener noreferrer nofollow ugc',
    );
    await expect(canvas.getByRole('link', { name: 'email' })).toHaveAttribute('href', 'mailto:reader@example.com');
    await expect(canvas.getByText('unsafe')).not.toHaveAttribute('href');
  },
};

export const Spoilers: Story = {
  args: {
    document: snapshot('text', [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Mara lights the beacon again.', marks: [{ type: 'spoiler' }] }],
      },
    ]),
  },
};

export const InlineSpoiler: Story = {
  args: { document: spoilerDraft },
};

export const TwoSpoilers: Story = {
  args: {
    document: snapshot('text', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'She knew ' },
          { type: 'text', text: 'the ending', marks: [{ type: 'spoiler' }] },
          { type: 'text', text: ' and ' },
          { type: 'text', text: 'the traitor', marks: [{ type: 'spoiler' }] },
          { type: 'text', text: ' before anyone else.' },
        ],
      },
    ]),
  },
};

export const LocalizedLabel: Story = {
  args: {
    document: snapshot('text', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '夜明けに港へ戻ると、' },
          { type: 'text', text: '船はもう姿を消していた', marks: [{ type: 'spoiler' }] },
          { type: 'text', text: '。' },
        ],
      },
    ]),
    labels: { revealSpoiler: 'ネタバレを表示', hideSpoiler: 'ネタバレを隠す' },
    allowRehide: true,
  },
};

export const MediaImages: Story = {
  args: {
    document: snapshot('blocks', [
      { type: 'image', attrs: { src: 'asset-7', variant: 'medium', alt: 'Mountain at dawn', width: 640, height: 400 } },
      { type: 'image', attrs: { src: 'asset-8', alt: '' } },
      { type: 'media', attrs: { src: 'recording-1', kind: 'audio', caption: 'Recorded at dawn' } },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const image = canvas.getByRole('img', { name: 'Mountain at dawn' });
    await expect(image).toBeVisible();
    await expect(image).toHaveTextContent('Image unavailable — Mountain at dawn');
    await expect(canvas.getByText('Image unavailable')).toBeVisible();
    expect(canvas.getAllByRole('img')).toEqual([image]);
    await expect(canvas.getByText('Recorded at dawn', { selector: 'figcaption' })).toBeVisible();
    expect(canvasElement.querySelector('img, source, [src], [srcset]')).toBeNull();
    expect(canvasElement.innerHTML).not.toContain('/media/');
  },
};

const readerAccount = '11111111-1111-4111-8111-111111111111';

const wiredSnapshot = (profile: 'text' | 'blocks', content: DocumentSnapshot['doc']['content']): DocumentSnapshot =>
  parseDocument(
    JSON.parse(
      serializeDocument({
        version: 'rezics-document-v1',
        profile,
        doc: withDocumentIds({ type: 'doc', content }),
      }),
    ),
  );

const disclosureVisitDocument = (context: string): DocumentSnapshot =>
  wiredSnapshot('blocks', [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'She knew ' },
        { type: 'text', text: 'the ending', marks: [{ type: 'spoiler' }] },
        { type: 'text', text: ' and ' },
        { type: 'text', text: 'the traitor', marks: [{ type: 'spoiler' }] },
        { type: 'text', text: '. The account ' },
        { type: 'mention', attrs: { accountId: readerAccount } },
        { type: 'text', text: ' also read the ' },
        { type: 'text', text: 'ordinary link', marks: [{ type: 'link', attrs: { href: 'https://example.com/read' } }] },
        { type: 'text', text: '.' },
      ],
    },
    { type: 'paragraph', content: [{ type: 'text', text: context }] },
    { type: 'image', attrs: { src: 'private-reader-media', alt: 'Reader image' } },
  ]);

const disclosureWithoutSpoilers = wiredSnapshot('blocks', [
  { type: 'paragraph', content: [{ type: 'text', text: 'There are no concealed passages in this visit.' }] },
  { type: 'image', attrs: { src: 'private-reader-media', alt: 'Reader image' } },
]);
const disclosureRevisionA = disclosureVisitDocument('Revision A context');
const disclosureRevisionB = disclosureVisitDocument('Revision B context');

function DisclosureReplacementReader() {
  const [document, setDocument] = useState(disclosureRevisionA);
  const [mounted, setMounted] = useState(true);
  const [locale, setLocale] = useState('en');
  const [label, setLabel] = useState('Reveal spoiler');
  const [className, setClassName] = useState('');
  const [callbackOnlyRender, setCallbackOnlyRender] = useState(0);
  const imageBoundaryCalls = useRef(0);

  return (
    <section className="space-y-4" data-callback-only-render={callbackOnlyRender}>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setLocale('fr');
            setLabel('Afficher le spoiler');
            setClassName('text-sm');
          }}
        >
          Change reader options
        </button>
        <button
          type="button"
          onClick={() => setDocument(parseDocument(JSON.parse(serializeDocument(disclosureRevisionA))))}
        >
          Supply independently serialized equal content
        </button>
        <button type="button" onClick={() => setCallbackOnlyRender((current) => current + 1)}>
          Allocate a fresh reader callback
        </button>
        <button type="button" onClick={() => setDocument(disclosureRevisionA)}>
          Show revision A
        </button>
        <button type="button" onClick={() => setDocument(disclosureRevisionB)}>
          Show revision B
        </button>
        <button type="button" onClick={() => setDocument(disclosureWithoutSpoilers)}>
          Remove spoilers
        </button>
        <button type="button" onClick={() => setMounted(false)}>
          Unmount the reader
        </button>
        <button type="button" onClick={() => setMounted(true)}>
          Mount the reader
        </button>
      </div>
      {mounted ? (
        <DocumentBody
          document={document}
          className={className}
          labels={{ revealSpoiler: label }}
          mentions={{ [readerAccount]: { handle: 'reader' } }}
          locale={locale}
          renderImage={({ alt }) => {
            const call = ++imageBoundaryCalls.current;
            return <span data-image-boundary-call={call}>{alt}</span>;
          }}
        />
      ) : null}
    </section>
  );
}

export const DisclosureReplacement: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  args: { document: disclosureRevisionA },
  render: () => <DisclosureReplacementReader />,
  async play({ canvas, canvasElement }) {
    const imageCalls = () =>
      Number(canvasElement.querySelector<HTMLElement>('[data-image-boundary-call]')?.dataset.imageBoundaryCall);
    const change = async (name: string) => {
      const before = imageCalls();
      await userEvent.click(canvas.getByRole('button', { name }));
      await expect(imageCalls()).toBe(before + 1);
    };
    const concealed = () => canvas.queryAllByRole('button', { name: 'Afficher le spoiler' });

    // Keep existing reveals across equivalent snapshots and avoid rendering unrelated media on a local reveal.
    const initialCalls = imageCalls();
    const [first] = canvas.getAllByRole('button', { name: 'Reveal spoiler' });
    await userEvent.click(first!);
    await expect(imageCalls()).toBe(initialCalls);
    await change('Allocate a fresh reader callback');
    await expect(canvas.getAllByRole('button', { name: 'Reveal spoiler' })).toHaveLength(1);
    await change('Change reader options');
    await expect(concealed()).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: '@reader' })).toHaveAttribute('href', '/fr/@reader');
    await expect(canvas.getByRole('link', { name: 'ordinary link' })).toHaveAttribute(
      'href',
      'https://example.com/read',
    );
    await change('Supply independently serialized equal content');
    await expect(concealed()).toHaveLength(1);
    await expect(canvas.getByText('the ending', { selector: '.document-spoiler-revealed' })).toBeVisible();

    // Both revisions contain the same marked phrases. Returning to a revision starts a fresh disclosure visit.
    await change('Show revision B');
    await expect(canvas.getByText('Revision B context')).toBeVisible();
    await expect(concealed()).toHaveLength(2);
    await userEvent.click(concealed()[1]!);
    await change('Show revision A');
    await expect(concealed()).toHaveLength(2);
    await change('Show revision B');
    await expect(concealed()).toHaveLength(2);
    await change('Remove spoilers');
    await expect(concealed()).toHaveLength(0);
    await change('Show revision A');
    await userEvent.click(concealed()[0]!);
    await userEvent.click(canvas.getByRole('button', { name: 'Unmount the reader' }));
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Mount the reader' }));
    await expect(concealed()).toHaveLength(2);
  },
};
