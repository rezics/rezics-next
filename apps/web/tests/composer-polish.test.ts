import { expect, test } from 'bun:test';

const read = (path: string) => Bun.file(new URL(path, import.meta.url)).text();

test('reply composer starts compact and grows to a bounded scrolling editor', async () => {
  const composer = await read('../src/threads/composer.tsx');
  const styles = await read('../../../packages/editor/src/components/rich-text-editor.tsx');
  const css = await read('../src/styles.css');
  const source = `${composer}\n${styles}\n${css}`;
  expect(source).toContain('thread-reply-editor');
  expect(source).toContain('thread_reply_placeholder');
  for (const selector of ['.thread-reply-editor .tiptap', '.thread-reply-fallback'])
    expect(
      css.split('}').some((rule) => rule.includes(selector + ' {') && rule.includes('min-height: calc(1lh + 1.5rem)')),
    ).toBe(true);
  expect(source).toContain('max-height: 100dvh');
  expect(source).toMatch(/overflow-y:\s*auto/);
});

test('send is unavailable without content and uses the theme primary and disabled states', async () => {
  const composer = await read('../src/threads/composer.tsx');
  const button = await read('../../../packages/ui/src/shadcn/button.tsx');
  expect(composer).toContain('disabled={!ready || submitting || pendingUploads > 0}');
  expect(button).toContain('bg-primary text-primary-foreground');
  expect(button).toContain('disabled:opacity-50');
});

test('new thread body begins around eight lines, grows, and exposes supported formatting actions', async () => {
  const composer = await read('../src/threads/composer.tsx');
  const editor = await read('../../../packages/editor/src/components/rich-text-editor.tsx');
  const toolbar = await read('../../../packages/editor/src/components/editor-touch-bar.tsx');
  const selection = await read('../../../packages/editor/src/components/editor-selection-menu.tsx');
  const blocks = await read('../../../packages/editor/src/components/editor-slash-menu.tsx');
  const css = await read('../src/styles.css');
  expect(composer).toContain('thread-opening-editor');
  for (const selector of ['.thread-opening-editor .tiptap', '.thread-opening-fallback'])
    expect(
      css.split('}').some((rule) => rule.includes(selector + ' {') && rule.includes('min-height: calc(8lh + 1.5rem)')),
    ).toBe(true);
  expect(composer).toContain("toolbar: 'always'");
  expect(toolbar).toContain('labels.toolbar');
  expect(selection).toContain('labels.formatting');
  expect(blocks).toContain('labels.insertBlock');
  expect(editor).toContain('EditorTouchBar');
  expect(editor).toContain('SelectionMenu');
  expect(editor).toContain('SlashMenu');
});

test('composer defers kernel writes until send and retains existing refusal and upload handling', async () => {
  const composer = await read('../src/threads/composer.tsx');
  const postComposer = composer.slice(
    composer.indexOf('export function PostComposer'),
    composer.indexOf('export function postEditFailureText'),
  );
  expect(postComposer).toContain('const command = replyIntent.current.prepare(draft,');
  expect(postComposer).toContain('send: () => onSubmit(command)');
  expect(composer).toContain('send: () => sender(input)');
  expect(postComposer.match(/\bonSubmit\(/gu)).toHaveLength(1);
  expect(postComposer).toContain('onUploadState: handleUploadState');
  expect(composer).toContain('refusalText(failure)');
  expect(postComposer).toContain('snapshotPhaseRef.current');
});

test('composer state plays share the phone and desktop viewport globals', async () => {
  const stories = await read('../src/stories/composer.stories.tsx');
  const preview = await read('../.storybook/preview.tsx');
  for (const [state, play] of Object.entries({
    ReplyEmpty: 'emptyReplyPlay',
    ReplyWithText: 'textReplyPlay',
    ReplyWithImage: 'imageReplyPlay',
    ReplyRefusal: 'refusalPlay',
    NewThreadEmpty: 'newThreadReady',
    NewThreadLong: 'longThreadPlay',
    ReplyPastedImageUploading: 'pasteReuploadPlay',
    ReplyImageUsed: 'reusedMediaPlay',
  })) {
    const story = stories.split(`export const ${state}: Story = `)[1]?.split('export const ')[0];
    expect(story).toBeDefined();
    expect(story).toMatch(new RegExp(`(?:play: ${play}\\b|await ${play}\\(context\\))`));
    expect(story).toContain('render:');
  }
  expect(preview).toContain("phone390: { name: 'Phone 390', styles: { width: '390px'");
  expect(preview).toContain("desktop1280: { name: 'Desktop 1280', styles: { width: '1280px'");
  expect(stories).not.toMatch(/export const \w+(?:390|1280|Phone|Desktop):/);
  expect(stories).not.toContain('viewport:');
});
