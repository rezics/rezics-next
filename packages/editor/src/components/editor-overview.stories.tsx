import { fromMarkdown, type DocumentSnapshot } from '@rezics/document';
import { Separator } from '@rezics/ui/shadcn/separator';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { RichTextEditor } from './rich-text-editor.tsx';

/** Contract-shaped synthetic fixture for Storybook review. */
const syntheticChapter = fromMarkdown(
  '# Synthetic review chapter\n\nThe sea is quiet. The sea carries our story.',
  'blocks',
);

const examples = [
  {
    heading: 'Writing',
    items: [
      { id: 'editor-presets-review--writing', name: 'Chapter draft' },
      { id: 'editor-presets-review--knowledge', name: 'Knowledge notes' },
      { id: 'editor-presets-review--compact', name: 'Compact reply' },
      { id: 'editor-presets-review--read-only', name: 'Read-only chapter' },
    ],
  },
  {
    heading: 'Reading',
    items: [
      { id: 'editor-reading-document-body--blocks-profile', name: 'Document body' },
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
  const [document, setDocument] = useState<DocumentSnapshot>(syntheticChapter);
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 bg-background font-sans text-foreground">
      <header className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">Editor</h1>
        <p className="text-muted-foreground">
          Try the sample chapter, or open an example for writing, reading or adjusting editor preferences.
        </p>
      </header>
      <RichTextEditor value={document} onChange={setDocument} label="Synthetic review chapter" preset="writing" />
      <Separator />
      <nav aria-label="Editor examples" className="grid gap-6 sm:grid-cols-3">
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
