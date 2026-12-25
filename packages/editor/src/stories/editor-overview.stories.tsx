import { restoreCatalogueLink } from '../../../../scripts/storybook/overview-links';
import type { Meta, StoryObj } from '@storybook/react-vite';

const examples = [
  {
    heading: 'Writing',
    items: [
      { id: 'editor-writing-rich-text-editor--blocks-profile', name: 'Rich text editor' },
      { id: 'editor-writing-rich-text-editor--inline-spoiler', name: 'Edit a spoiler with a live preview' },
      { id: 'editor-presets-review--writing', name: 'Chapter draft' },
      { id: 'editor-presets-review--knowledge', name: 'Knowledge notes' },
      { id: 'editor-writing-block-markdown--field-notes', name: 'Edit a block as Markdown' },
      { id: 'editor-presets-review--compact', name: 'Compact reply' },
      { id: 'editor-presets-review--read-only', name: 'Read-only chapter' },
    ],
  },
  {
    heading: 'Reading',
    items: [
      { id: 'editor-reading-document-body--blocks-profile', name: 'Document body' },
      { id: 'editor-reading-document-body--inline-spoiler', name: 'Inline spoiler in a paragraph' },
      { id: 'editor-reading-document-spoiler--hidden-until-revealed', name: 'Reveal a spoiler' },
      { id: 'editor-document-reader-review--missing-media', name: 'Missing media' },
      { id: 'editor-reading-document-mixed-script--traditional-chinese', name: 'Mixed-script reading' },
    ],
  },
  {
    heading: 'Preferences',
    items: [
      { id: 'editor-preferences-review--sparse-device-overrides', name: 'Device overrides' },
      { id: 'editor-preferences-review--invalid-shortcut', name: 'Invalid shortcut' },
      { id: 'editor-preferences-preference-controls--settings', name: 'Preferences interaction' },
    ],
  },
] as const;

function storyHref(storyId: string): string {
  const localHref = `./?path=/story/${storyId}`;
  if (typeof window === 'undefined') return localHref;
  const ref = new URLSearchParams(window.location.search).get('refId');
  if (!ref || !document.referrer) return localHref;
  const manager = new URL(document.referrer);
  manager.search = new URLSearchParams({ path: `/story/${ref}_${storyId}` }).toString();
  manager.hash = '';
  return manager.href;
}

function EditorOverview() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 bg-background font-sans text-foreground">
      <header className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Editor</h1>
        <p className="text-muted-foreground">
          Open a shared editor example for writing, reading or adjusting editor preferences.
        </p>
      </header>
      <nav
        ref={restoreCatalogueLink}
        data-catalogue-links=""
        aria-label="Editor examples"
        className="grid gap-6 sm:grid-cols-3"
      >
        {examples.map(({ heading, items }) => (
          <section key={heading} className="flex min-w-0 flex-col gap-3">
            <h2 className="text-lg font-semibold">{heading}</h2>
            <ul className="flex flex-col gap-2">
              {items.map(({ id, name }) => (
                <li key={id}>
                  <a className="underline underline-offset-4" href={storyHref(id)} target="_parent">
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}

const meta = {
  title: 'Editor/Overview',
  id: 'editor-overview',
  component: EditorOverview,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof EditorOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalogue: Story = { name: 'Overview' };
