import { checkDocument, fromPlainText, type DocumentProfile, type DocumentSnapshot } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Editor } from '@tiptap/core';
import { AllSelection } from '@tiptap/pm/state';
import { undoDepth } from '@tiptap/pm/history';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { waitForFocus } from '../../../ui/src/test/focus.ts';
import { RichTextEditor } from './rich-text-editor.tsx';
import { editorBrowserInput } from '../test/browser-input.ts';

function demo(linked = false) {
  const initial = structuredClone(fromPlainText('A useful resource'));
  if (linked)
    initial.doc.content![0]!.content![0]!.marks = [{ type: 'link', attrs: { href: 'https://example.com/original' } }];
  const latest = { current: initial };
  function Demo() {
    const [value, setValue] = useState(initial);
    return (
      <RichTextEditor
        compact
        value={value}
        label="Post"
        onChange={(next) => {
          latest.current = next;
          setValue(next);
        }}
      />
    );
  }
  return { Demo, latest, initial };
}
function checked(snapshot: DocumentSnapshot) {
  expect(checkDocument(snapshot)).toBe(true);
  return snapshot.doc.content?.[0]?.content?.[0];
}
async function select(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('textbox', { name: 'Post' }));
  const range = document.createRange();
  range.selectNodeContents(canvas.getByRole('textbox', { name: 'Post' }));
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  await canvas.findByRole('toolbar', { name: 'Format text' });
  return canvas;
}
const meta = {
  title: 'Editor/Writing/Link',
  component: RichTextEditor,
  args: { value: fromPlainText(''), label: 'Post', onChange: () => undefined },
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-2xl bg-background p-16 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RichTextEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
const insert = demo();
const unsafe = demo();
const existing = demo(true);

export const InsertLink: Story = {
  render: () => <insert.Demo />,
  async play({ canvasElement }) {
    const canvas = await select(canvasElement);
    await userEvent.keyboard('{Control>}k{/Control}');
    const address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveFocus();
    await userEvent.type(address, 'https://example.com/resource');
    await userEvent.click(canvas.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(checked(insert.latest.current)?.marks?.[0]?.attrs?.href).toBe('https://example.com/resource'),
    );
    expect(checked(insert.latest.current)?.text).toBe('A useful resource');
    // The editor returns focus on the next animation frame and restores its own selection then, so collapse after that.
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveFocus());
    // An empty selection accepts an address as linked text.
    window.getSelection()?.collapseToEnd();
    document.dispatchEvent(new Event('selectionchange'));
    await waitFor(() => expect(canvas.queryByRole('toolbar', { name: 'Format text' })).toBeNull());
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.type(await canvas.findByRole('textbox', { name: 'URL' }), 'mailto:hello@example.com');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => {
      expect(checkDocument(insert.latest.current)).toBe(true);
      expect(JSON.stringify(insert.latest.current)).toContain('mailto:hello@example.com');
    });
  },
};

export const UnsafeLinkRefused: Story = {
  render: () => <unsafe.Demo />,
  async play({ canvasElement }) {
    const canvas = await select(canvasElement);
    const formatting = within(canvas.getByRole('toolbar', { name: 'Format text' }));
    await userEvent.click(formatting.getByRole('button', { name: 'Link' }));
    const address = await canvas.findByRole('textbox', { name: 'URL' });
    for (const url of ['javascript:alert(1)', 'data:text/html,unsafe', '/relative', 'ftp://example.com']) {
      await userEvent.clear(address);
      await userEvent.type(address, url);
      await userEvent.click(canvas.getByRole('button', { name: 'Apply' }));
      expect(await canvas.findByRole('alert')).toHaveTextContent('Enter an http:, https: or mailto: address.');
      expect(address).toHaveAttribute('aria-invalid', 'true');
      expect(getComputedStyle(address).color).toBe(
        getComputedStyle(canvas.getByRole('textbox', { name: 'Post' })).color,
      );
      expect(unsafe.latest.current).toEqual(unsafe.initial);
      checked(unsafe.latest.current);
    }
    await userEvent.keyboard('{Escape}');
    expect(canvas.queryByRole('textbox', { name: 'URL' })).toBeNull();
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveFocus());
    expect(window.getSelection()?.toString()).toBe('A useful resource');
    expect(checked(unsafe.latest.current)?.marks ?? []).toEqual([]);
  },
};

export const EditAndRemoveLink: Story = {
  render: () => <existing.Demo />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('textbox', { name: 'Post' }));
    const text = canvas.getByRole('textbox', { name: 'Post' }).querySelector('a')!.firstChild!;
    window.getSelection()?.collapse(text, 1);
    document.dispatchEvent(new Event('selectionchange'));
    const open = await canvas.findByRole('link', { name: 'Open link: https://example.com/original' });
    expect(open).toHaveAttribute('href', 'https://example.com/original');
    await userEvent.click(canvas.getByRole('button', { name: 'Edit link' }));
    const address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://example.com/original');
    await userEvent.clear(address);
    await userEvent.keyboard('{Enter}');
    expect(await canvas.findByRole('alert')).toBeVisible();
    expect(address).toHaveFocus();
    expect(checked(existing.latest.current)?.marks?.[0]?.attrs?.href).toBe('https://example.com/original');
    await userEvent.type(address, 'http://example.com/edited');
    await userEvent.click(canvas.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(checked(existing.latest.current)?.marks?.[0]?.attrs?.href).toBe('http://example.com/edited'),
    );
    window.getSelection()?.collapse(canvas.getByRole('textbox', { name: 'Post' }).querySelector('a')!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await userEvent.click(await canvas.findByRole('button', { name: 'Remove link' }));
    await waitFor(() => expect(checked(existing.latest.current)?.marks ?? []).toEqual([]));
    expect(checked(existing.latest.current)?.text).toBe('A useful resource');
  },
};

type PendingLookup = {
  query: string;
  signal: AbortSignal;
  resolve: (account: { accountId: string; handle: string; name?: string } | null) => void;
  reject: (reason?: unknown) => void;
};
type JourneyAccount = { accountId: string; handle: string; name?: string };
type JourneyFiber = { memoizedProps?: Record<string, unknown>; return?: JourneyFiber | null };

type JourneyEvidence = {
  latest: DocumentSnapshot;
  publications: number;
  requests: PendingLookup[];
};

function inlineJourney() {
  const initial = fromPlainText('Draft text', 'blocks');
  const evidence: JourneyEvidence = { latest: initial, publications: 0, requests: [] };

  function replace(setValue: (value: DocumentSnapshot) => void, text: string, profile: DocumentProfile = 'blocks') {
    const snapshot = fromPlainText(text, profile);
    evidence.latest = snapshot;
    setValue(snapshot);
  }

  function Demo() {
    const [value, setValue] = useState(initial);
    const [sourceEnabled, setSourceEnabled] = useState(true);
    const [mode, setMode] = useState<'editable' | 'disabled' | 'readOnly'>('editable');
    const [toolbar, setToolbar] = useState<'auto' | 'always'>('auto');
    const [mounted, setMounted] = useState(true);

    // This callback is intentionally reallocated on every parent render. Request identity belongs to its admitted
    // visit, not to function allocation.
    const lookupMention = sourceEnabled
      ? (query: string, signal: AbortSignal) =>
          new Promise<JourneyAccount | null>((resolve, reject) => {
            evidence.requests.push({
              query,
              signal,
              resolve: resolve as PendingLookup['resolve'],
              reject,
            });
          })
      : undefined;

    const external = (text: string, profile?: DocumentProfile) => replace(setValue, text, profile ?? value.profile);

    return (
      <section className="space-y-3">
        <div className="flex flex-wrap gap-2" aria-label="Document controls">
          <button type="button" onClick={() => external('Fresh document')}>
            Replace with fresh document
          </button>
          <button type="button" onClick={() => external('@same')}>
            Replace with same query
          </button>
          <button type="button" onClick={() => external('@a')}>
            Replace with A
          </button>
          <button type="button" onClick={() => external('@b')}>
            Replace with B
          </button>
          <button type="button" onClick={() => external('@remove')}>
            Replace with source-removal query
          </button>
          <button type="button" onClick={() => external('@locked')}>
            Replace with locked query
          </button>
          <button type="button" onClick={() => external('@fresh')}>
            Replace with fresh query
          </button>
          <button type="button" onClick={() => external('@profile', 'blocks')}>
            Replace with profile pending query
          </button>
          <button type="button" onClick={() => external('@profile', 'text')}>
            Replace profile query
          </button>
          <button type="button" onClick={() => external('@unmount')}>
            Replace with unmount query
          </button>
          <button type="button" onClick={() => external('Touch target')}>
            Replace with touch target
          </button>
          <button type="button" onClick={() => external('Selection target')}>
            Replace with selection target
          </button>
          <button type="button" onClick={() => external('First line\nTarget line')}>
            Replace with two paragraphs
          </button>
          <button type="button" onClick={() => external('')}>
            Replace with empty document
          </button>
          <button type="button" onClick={() => setValue(structuredClone(evidence.latest))}>
            Echo current document
          </button>
          <button type="button" onClick={() => setToolbar('always')}>
            Use touch toolbar
          </button>
          <button type="button" onClick={() => setToolbar('auto')}>
            Use selection toolbar
          </button>
          <button type="button" onClick={() => setSourceEnabled(false)}>
            Remove mention source
          </button>
          <button type="button" onClick={() => setSourceEnabled(true)}>
            Restore mention source
          </button>
          <button type="button" onClick={() => setMode('disabled')}>
            Disable editor
          </button>
          <button type="button" onClick={() => setMode('readOnly')}>
            Make editor read only
          </button>
          <button type="button" onClick={() => setMode('editable')}>
            Enable editor
          </button>
          {mounted ? (
            <button type="button" onClick={() => setMounted(false)}>
              Unmount editor
            </button>
          ) : (
            <button type="button" onClick={() => setMounted(true)}>
              Mount editor
            </button>
          )}
        </div>
        {mounted ? (
          <RichTextEditor
            compact
            value={value}
            label="Post"
            toolbar={toolbar}
            disabled={mode === 'disabled'}
            readOnly={mode === 'readOnly'}
            lookupMention={lookupMention}
            onChange={(next) => {
              evidence.latest = next;
              evidence.publications += 1;
              setValue(next);
            }}
          />
        ) : (
          <p>Editor unmounted</p>
        )}
      </section>
    );
  }

  return { Demo, evidence };
}

function journeyText(snapshot: DocumentSnapshot): string {
  const text = (node: NonNullable<DocumentSnapshot['doc']['content']>[number]): string => {
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'mention') return '@';
    if (node.type === 'hardBreak') return '\n';
    return (node.content ?? []).map((child) => text(child)).join('');
  };
  return (snapshot.doc.content ?? []).map((node) => text(node)).join('\n');
}

function checkJourneyDocument(snapshot: DocumentSnapshot) {
  expect(checkDocument(snapshot)).toBe(true);
  return snapshot;
}

function postControl(canvas: ReturnType<typeof within>): HTMLElement {
  return canvas.queryByRole('textbox', { name: 'Post' }) ?? canvas.getByRole('combobox', { name: 'Post' });
}

async function caretAtEnd(canvas: ReturnType<typeof within>) {
  const textbox = postControl(canvas);
  await userEvent.click(textbox);
  const range = document.createRange();
  range.selectNodeContents(textbox);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return textbox;
}

async function selectJourneyText(canvas: ReturnType<typeof within>) {
  const textbox = canvas.getByRole('textbox', { name: 'Post' });
  textbox.focus();
  const range = document.createRange();
  range.selectNodeContents(textbox);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return textbox;
}

async function selectJourneyParagraph(canvas: ReturnType<typeof within>, paragraph: number, collapse: boolean) {
  const textbox = canvas.getByRole('textbox', { name: 'Post' });
  await userEvent.click(textbox);
  const node = textbox.querySelectorAll('p')[paragraph]?.firstChild;
  if (!node) throw new Error(`Paragraph ${paragraph} has no text node`);
  const editor = (textbox as HTMLElement & { editor: Editor }).editor;
  const from = editor.view.posAtDOM(node, 0);
  const to = collapse ? from : editor.view.posAtDOM(node, node.textContent?.length ?? 0);
  editor.commands.setTextSelection({ from, to });
  editor.view.focus();
  await waitForFocus(textbox);
  expect([editor.state.selection.from, editor.state.selection.to]).toEqual([from, to]);
  return textbox;
}

function reactCallback(element: Element, name: string): (...args: never[]) => unknown {
  let current: Element | null = element;
  while (current) {
    const fiberName = Object.getOwnPropertyNames(current).find((key) => key.startsWith('__reactFiber$'));
    let fiber = fiberName
      ? ((current as unknown as Record<string, unknown>)[fiberName] as JourneyFiber | undefined)
      : undefined;
    while (fiber) {
      const callback = fiber.memoizedProps?.[name];
      if (typeof callback === 'function') return callback as (...args: never[]) => unknown;
      fiber = fiber.return ?? undefined;
    }
    current = current.parentElement;
  }
  throw new Error(`Could not retain the mounted ${name} callback`);
}

const inlineLifetime = inlineJourney();

export const InlineLifetimeJourney: Story = {
  render: () => <inlineLifetime.Demo />,
  async play({ canvasElement }) {
    const browser = await import('vitest/browser').catch(() => null);
    const events = browser?.userEvent ?? userEvent;
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    async function clickButton(name: string | RegExp, toolbar?: string) {
      if (browser) {
        const scope = toolbar ? browser.page.getByRole('toolbar', { name: toolbar, exact: true }) : browser.page;
        await scope.getByRole('button', { name, exact: true }).click();
      } else {
        const scope = toolbar ? within(await canvas.findByRole('toolbar', { name: toolbar })) : canvas;
        await userEvent.click(await scope.findByRole('button', { name }));
      }
    }
    async function enterUrl(address: HTMLElement, url: string) {
      if (browser) await browser.page.getByRole('textbox', { name: 'URL', exact: true }).fill(url);
      else {
        await userEvent.clear(address);
        await userEvent.type(address, url);
      }
    }
    const evidence = inlineLifetime.evidence;
    const account = (handle: string, last: string) => ({
      accountId: `0192f3a0-6c1e-7b2a-9d4e-${last}`,
      handle,
    });
    const requestCount = evidence.requests.length;

    // A real edit publishes into the controlled parent. The next render allocates a fresh source callback.
    let textbox = await caretAtEnd(canvas);
    await events.keyboard(' local edit');
    await waitFor(() => expect(evidence.publications).toBeGreaterThan(0));
    expect(journeyText(checkJourneyDocument(evidence.latest))).toContain('Draft text local edit');

    // Selection formatting and shortcut link creation operate on the mounted ProseMirror selection.
    textbox = await selectJourneyText(canvas);
    await clickButton('Bold', 'Format text');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('"type":"bold"'));
    textbox = await selectJourneyText(canvas);
    await events.keyboard('{Control>}k{/Control}');
    let address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://shortcut.example/resource');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://shortcut.example/resource'));

    // Escape cancels a shortcut draft without changing the link or inserting a URL.
    await caretAtEnd(canvas);
    await events.keyboard('{Control>}k{/Control}');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://cancelled.example');
    await events.keyboard('{Escape}');
    expect(canvas.queryByRole('textbox', { name: 'URL' })).toBeNull();
    expect(JSON.stringify(evidence.latest)).not.toContain('https://cancelled.example');

    // Link editing, cancel, replacement, and removal remain attached to the current anchor.
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    const anchor = textbox.querySelector('a');
    expect(anchor).not.toBeNull();
    window.getSelection()?.collapse(anchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Edit link');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://shortcut.example/resource');
    await enterUrl(address, 'https://cancel-edit.example');
    await events.keyboard('{Escape}');
    expect(JSON.stringify(evidence.latest)).toContain('https://shortcut.example/resource');
    expect(JSON.stringify(evidence.latest)).not.toContain('https://cancel-edit.example');
    window.getSelection()?.collapse(anchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Edit link');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://edited.example/resource');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://edited.example/resource'));
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    const editedAnchor = textbox.querySelector('a');
    window.getSelection()?.collapse(editedAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Remove link');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).not.toContain('https://edited.example/resource'));

    // The selection menu can create a link, and a touch visit can create, cancel, edit, and remove one.
    await clickButton('Replace with selection target');
    textbox = await selectJourneyText(canvas);
    await clickButton('Link', 'Format text');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://selection.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://selection.example'));
    await clickButton('Link', 'Format text');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://selection.example');
    await enterUrl(address, 'https://selection-cancel.example');
    await events.keyboard('{Escape}');
    expect(JSON.stringify(evidence.latest)).toContain('https://selection.example');
    expect(JSON.stringify(evidence.latest)).not.toContain('https://selection-cancel.example');
    await clickButton('Link', 'Format text');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://selection-edited.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://selection-edited.example'));
    await clickButton('Link', 'Format text');
    await canvas.findByRole('textbox', { name: 'URL' });
    await clickButton('Remove link');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).not.toContain('https://selection-edited.example'));

    await clickButton('Use touch toolbar');
    await clickButton('Replace with touch target');
    textbox = await selectJourneyText(canvas);
    await clickButton('Bold', 'Formatting toolbar');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('"type":"bold"'));
    await clickButton('Link', 'Formatting toolbar');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://touch.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://touch.example'));
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    let touchAnchor = textbox.querySelector('a');
    expect(touchAnchor).not.toBeNull();
    window.getSelection()?.collapse(touchAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Link', 'Formatting toolbar');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://touch-cancel.example');
    await events.keyboard('{Escape}');
    expect(JSON.stringify(evidence.latest)).toContain('https://touch.example');
    expect(JSON.stringify(evidence.latest)).not.toContain('https://touch-cancel.example');
    await clickButton('Link', 'Formatting toolbar');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://touch-edited.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://touch-edited.example'));
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    touchAnchor = textbox.querySelector('a');
    window.getSelection()?.collapse(touchAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Remove link');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).not.toContain('https://touch-edited.example'));

    // Slash supports both a block command and link creation; command insertion keeps the slash text out of the doc.
    await clickButton('Use selection toolbar');
    await clickButton('Replace with empty document');
    textbox = await caretAtEnd(canvas);
    await events.keyboard('/link');
    const slash = await canvas.findByRole('listbox', { name: 'Insert block' });
    expect(within(slash).getByRole('option', { name: 'Link' })).toBeVisible();
    await events.keyboard('{Enter}');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://slash.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://slash.example'));
    expect(canvas.getByRole('textbox', { name: 'Post' })).not.toHaveAttribute('data-slash-aria-owner');
    expect(canvas.getByRole('textbox', { name: 'Post' })).not.toHaveAttribute('aria-activedescendant');
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    let slashAnchor = textbox.querySelector('a');
    expect(slashAnchor).not.toBeNull();
    window.getSelection()?.collapse(slashAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Edit link');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://slash.example');
    await enterUrl(address, 'https://slash-cancel.example');
    await events.keyboard('{Escape}');
    expect(JSON.stringify(evidence.latest)).toContain('https://slash.example');
    expect(JSON.stringify(evidence.latest)).not.toContain('https://slash-cancel.example');
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    slashAnchor = textbox.querySelector('a');
    window.getSelection()?.collapse(slashAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Edit link');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://slash-edited.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://slash-edited.example'));
    textbox = canvas.getByRole('textbox', { name: 'Post' });
    slashAnchor = textbox.querySelector('a');
    window.getSelection()?.collapse(slashAnchor!.firstChild!, 1);
    document.dispatchEvent(new Event('selectionchange'));
    await clickButton('Remove link');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).not.toContain('https://slash-edited.example'));
    await clickButton('Replace with empty document');
    textbox = await caretAtEnd(canvas);
    await events.keyboard('/h2');
    await canvas.findByRole('listbox', { name: 'Insert block' });
    await events.keyboard('{Enter}');
    await waitFor(() => expect(checkJourneyDocument(evidence.latest).doc.content?.[0]?.type).toBe('heading'));
    expect(checkJourneyDocument(evidence.latest).doc.content?.[0]?.attrs?.level).toBe(2);
    expect(JSON.stringify(evidence.latest)).not.toContain('/h2');

    // A URL draft follows its saved range through a legitimate edit and controlled echo in the same document.
    await clickButton('Replace with two paragraphs');
    textbox = await selectJourneyParagraph(canvas, 1, false);
    await events.keyboard('{Control>}k{/Control}');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://retained-draft.example');
    await clickButton('Echo current document');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://retained-draft.example');
    textbox = await selectJourneyParagraph(canvas, 0, true);
    await events.keyboard('X');
    await waitFor(() => expect(journeyText(evidence.latest)).toContain('XFirst line'));
    address = await canvas.findByRole('textbox', { name: 'URL' });
    expect(address).toHaveValue('https://retained-draft.example');
    await clickButton('Apply');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('https://retained-draft.example'));

    // A late Apply handler cannot reuse the same numeric position in a replacement document.
    await clickButton('Replace with selection target');
    await caretAtEnd(canvas);
    await events.keyboard('{Control>}k{/Control}');
    address = await canvas.findByRole('textbox', { name: 'URL' });
    await enterUrl(address, 'https://retired-draft.example');
    const retainedApply = reactCallback(address.closest('[data-slot="editor-link-field"]')!, 'onKeyDown');
    await clickButton('Replace with selection target');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    let stoppedRetiredApply = false;
    retainedApply({
      nativeEvent: enter,
      key: enter.key,
      target: address,
      preventDefault: () => enter.preventDefault(),
      stopPropagation: () => {
        stoppedRetiredApply = true;
      },
    } as never);
    expect(enter.defaultPrevented).toBe(true);
    expect(stoppedRetiredApply).toBe(true);
    expect(canvas.queryByRole('textbox', { name: 'URL' })).toBeNull();
    expect(JSON.stringify(evidence.latest)).not.toContain('https://retired-draft.example');

    // Same-position, same-query replacement retires the old request while preserving one fresh request.
    const sameStart = evidence.requests.length;
    await clickButton('Replace with same query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(sameStart + 1));
    const oldSame = evidence.requests[sameStart]!;
    expect(oldSame.query).toBe('same');
    const requestCountWithSamePending = evidence.requests.length;
    await clickButton('Echo current document');
    expect(oldSame.signal.aborted).toBe(false);
    expect(evidence.requests.length).toBe(requestCountWithSamePending);
    const sameReplacementStart = evidence.requests.length;
    await clickButton('Use touch toolbar');
    await waitFor(() => expect(evidence.requests.length).toBe(sameReplacementStart));
    await clickButton('Replace with same query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(sameReplacementStart + 1));
    const freshSame = evidence.requests[sameReplacementStart]!;
    expect(oldSame.signal.aborted).toBe(true);
    oldSame.resolve(account('obsolete-same', '000000000101'));
    await Promise.resolve();
    expect(canvas.queryByRole('option', { name: /obsolete-same/ })).toBeNull();
    freshSame.resolve(account('same-current', '000000000102'));
    const freshSameOption = await canvas.findByRole('option', { name: /@same-current/ });
    const retainedPointer = reactCallback(freshSameOption, 'onSelect');
    expect(postControl(canvas)).toHaveAttribute('role', 'combobox');
    expect(postControl(canvas)).toHaveAttribute('aria-controls');

    // A retained option and keyboard callback from the old visit cannot affect the replacement document.
    const editorSurface = postControl(canvas).closest<HTMLElement>('[data-slot="rich-text-editor"]')!;
    const retainedKeyboard = reactCallback(editorSurface, 'onKeyDownCapture');
    await clickButton('Replace with fresh document');
    const freshSnapshot = evidence.latest;
    const publicationsBeforeStaleCallbacks = evidence.publications;
    const nativeKey = new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, cancelable: true });
    const syntheticKey = Object.assign(nativeKey, { nativeEvent: nativeKey });
    retainedKeyboard(syntheticKey as never);
    retainedPointer();
    expect(evidence.latest).toBe(freshSnapshot);
    expect(evidence.publications).toBe(publicationsBeforeStaleCallbacks);
    expect(canvas.queryByRole('textbox', { name: 'URL' })).toBeNull();
    expect(canvas.queryByRole('option')).toBeNull();
    const cleanTextbox = canvas.getByRole('textbox', { name: 'Post' });
    expect(cleanTextbox).toHaveAttribute('role', 'textbox');
    expect(cleanTextbox).toHaveAttribute('aria-multiline', 'true');
    expect(cleanTextbox).not.toHaveAttribute('aria-controls');
    expect(cleanTextbox).not.toHaveAttribute('aria-activedescendant');
    expect(cleanTextbox).not.toHaveAttribute('data-mention-aria-owner');

    // A/B/A replacement rejects late success, error, and finally from both old requests, then admits fresh A.
    const abaStart = evidence.requests.length;
    await clickButton('Replace with A');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(abaStart + 1));
    const requestA1 = evidence.requests[abaStart]!;
    expect(requestA1.query).toBe('a');
    await clickButton('Replace with B');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(abaStart + 2));
    const requestB = evidence.requests[abaStart + 1]!;
    expect(requestB.query).toBe('b');
    await clickButton('Replace with A');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(abaStart + 3));
    const requestA2 = evidence.requests[abaStart + 2]!;
    expect(requestA2.query).toBe('a');
    expect(requestA1.signal.aborted).toBe(true);
    expect(requestB.signal.aborted).toBe(true);
    requestA1.resolve(account('obsolete-a', '000000000103'));
    requestB.reject(new Error('late obsolete lookup failure'));
    await Promise.resolve();
    expect(canvas.getByText('Looking up account…')).toBeVisible();
    expect(canvas.queryByRole('option', { name: /obsolete/ })).toBeNull();
    requestA2.resolve(account('current-a', '000000000104'));
    await events.keyboard('{Enter}');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('0192f3a0-6c1e-7b2a-9d4e-000000000104'));
    expect(JSON.stringify(evidence.latest)).not.toContain('current-a');
    expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveAttribute('role', 'textbox');

    // Source removal, readonly, disabled, profile change, and unmount all retire their own pending work.
    const removeIndex = evidence.requests.length;
    await clickButton('Replace with source-removal query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(removeIndex + 1));
    const removedSourceRequest = evidence.requests[removeIndex]!;
    await clickButton('Remove mention source');
    expect(removedSourceRequest.signal.aborted).toBe(true);
    removedSourceRequest.resolve(account('source-removed', '000000000105'));
    await Promise.resolve();
    expect(canvas.queryByRole('option')).toBeNull();
    expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveAttribute('role', 'textbox');

    await clickButton('Restore mention source');
    const lockedIndex = evidence.requests.length;
    await clickButton('Replace with locked query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(lockedIndex + 1));
    const readonlyRequest = evidence.requests[lockedIndex]!;
    await clickButton('Make editor read only');
    readonlyRequest.resolve(account('readonly-late', '000000000106'));
    await Promise.resolve();
    expect(canvas.queryByRole('option')).toBeNull();
    expect(canvas.queryByText('Looking up account…')).toBeNull();

    await clickButton('Enable editor');
    const reenabledIndex = evidence.requests.length;
    await clickButton('Replace with fresh query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(reenabledIndex + 1));
    evidence.requests[reenabledIndex]!.resolve(account('reenabled', '000000000107'));
    await canvas.findByRole('option', { name: /@reenabled/ });
    await events.keyboard('{Tab}');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('000000000107'));

    const disabledIndex = evidence.requests.length;
    await clickButton('Replace with locked query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(disabledIndex + 1));
    const disabledRequest = evidence.requests[disabledIndex]!;
    await clickButton('Disable editor');
    disabledRequest.reject(new Error('late disabled lookup failure'));
    await Promise.resolve();
    expect(canvas.queryByRole('option')).toBeNull();
    await clickButton('Enable editor');
    const afterDisabledIndex = evidence.requests.length;
    await clickButton('Replace with fresh query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(afterDisabledIndex + 1));
    evidence.requests[afterDisabledIndex]!.resolve(account('after-disabled', '000000000112'));
    await canvas.findByRole('option', { name: /@after-disabled/ });
    await events.keyboard('{Enter}');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('000000000112'));

    const profileIndex = evidence.requests.length;
    await clickButton('Replace with profile pending query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(profileIndex + 1));
    const profileRequest = evidence.requests[profileIndex]!;
    const newProfileIndex = profileIndex + 1;
    await clickButton('Replace profile query');
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveTextContent('@profile'));
    expect(profileRequest.signal.aborted).toBe(true);
    profileRequest.resolve(account('old-profile', '000000000108'));
    await Promise.resolve();
    expect(canvas.queryByRole('option', { name: /old-profile/ })).toBeNull();
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(newProfileIndex + 1));
    evidence.requests[newProfileIndex]!.resolve(account('new-profile', '000000000109'));
    await canvas.findByRole('option', { name: /@new-profile/ });
    await events.keyboard('{Enter}');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('000000000109'));

    const unmountIndex = evidence.requests.length;
    await clickButton('Replace with unmount query');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(unmountIndex + 1));
    const unmountRequest = evidence.requests[unmountIndex]!;
    await clickButton('Unmount editor');
    unmountRequest.resolve(account('unmounted', '000000000110'));
    await Promise.resolve();
    expect(canvas.queryByRole('textbox', { name: 'Post' })).toBeNull();
    expect(canvas.queryByRole('option')).toBeNull();

    const remountIndex = evidence.requests.length;
    await clickButton('Mount editor');
    await caretAtEnd(canvas);
    await waitFor(() => expect(evidence.requests.length).toBe(remountIndex + 1));
    evidence.requests[remountIndex]!.resolve(account('remounted', '000000000111'));
    await canvas.findByRole('option', { name: /@remounted/ });
    await events.keyboard('{Enter}');
    await waitFor(() => expect(JSON.stringify(evidence.latest)).toContain('000000000111'));

    // Dismissing the block menu queues a return to its opener. Replacing the document retires that opener.
    await clickButton('Use touch toolbar');
    await clickButton('Replace with touch target');
    await clickButton(/^Blocks\b/, 'Formatting toolbar');
    const dialog = await page.findByRole('dialog', { name: 'Blocks' });
    const blockSearch = within(dialog).getByRole('combobox', { name: 'Find a block' });
    const frames: FrameRequestCallback[] = [];
    const requestFrame = window.requestAnimationFrame;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    }) as typeof window.requestAnimationFrame;
    try {
      blockSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    } finally {
      window.requestAnimationFrame = requestFrame;
    }
    expect(frames.length).toBeGreaterThan(0);
    const replacementControl = canvas.getByRole('button', { name: 'Replace with fresh document', hidden: true });
    reactCallback(replacementControl, 'onClick')();
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Post' })).toHaveTextContent('Fresh document'));
    replacementControl.focus();
    for (const frame of frames) frame(0);
    expect(replacementControl).toHaveFocus();
    expect(page.queryByRole('dialog', { name: 'Blocks' })).toBeNull();
    expect(canvas.queryByRole('listbox', { name: 'Insert block' })).toBeNull();
    expect(evidence.requests.length).toBeGreaterThan(requestCount);
    expect(checkJourneyDocument(evidence.latest)).toBe(evidence.latest);
  },
};

const selectAllLink = demo();
/** Native Ctrl+A keeps its structural selection while opening/cancelling the address field. */
export const AllSelectionLink: Story = {
  render: () => <selectAllLink.Demo />,
  async play({ canvasElement }) {
    const { events } = await editorBrowserInput();
    const canvas = within(canvasElement);
    const textbox = canvas.getByRole('textbox', { name: 'Post' });
    const editor = (textbox as HTMLElement & { editor: Editor }).editor;
    await events.click(textbox);
    await events.keyboard('{Control>}a{/Control}');
    expect(editor.state.selection).toBeInstanceOf(AllSelection);
    const before = editor.state.doc,
      depth = undoDepth(editor.state);
    const open = async () => {
      const toolbar = within(await canvas.findByRole('toolbar', { name: 'Format text' }));
      await events.click(toolbar.getByRole('button', { name: 'Link' }));
      return canvas.findByRole('textbox', { name: 'URL' });
    };
    await open();
    expect(editor.state.doc).toBe(before);
    expect(editor.state.selection).toBeInstanceOf(AllSelection);
    expect(undoDepth(editor.state)).toBe(depth);
    await events.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('textbox', { name: 'URL' })).toBeNull());
    await waitFor(() => expect(textbox).toHaveFocus());
    expect(editor.state.doc).toBe(before);
    expect(editor.state.selection).toBeInstanceOf(AllSelection);
    expect(undoDepth(editor.state)).toBe(depth);
    const address = await open();
    await events.type(address, 'https://example.test/all');
    await events.click(canvas.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(
        editor.state.doc.firstChild!.firstChild!.marks.some(
          (mark) => mark.type.name === 'link' && mark.attrs.href === 'https://example.test/all',
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(textbox).toHaveFocus());
    expect(editor.state.selection).toBeInstanceOf(AllSelection);
    expect(undoDepth(editor.state)).toBe(depth + 1);
    await events.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(editor.state.doc.eq(before)).toBe(true));
    expect(editor.state.selection).toBeInstanceOf(AllSelection);
  },
};
