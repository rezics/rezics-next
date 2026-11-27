import { tableControlLabels, type TableControlLabels } from './editor-upstream/reactjs-tiptap-editor/table-labels.ts';
import {
  productControlLabels,
  type ProductControlLabels,
} from './editor-upstream/reactjs-tiptap-editor/control-labels.ts';
import { behaviorControlLabels, type BehaviorControlLabels } from './editor-behavior-labels.ts';
import { formattingControlLabels, type FormattingControlLabels } from './editor-formatting-labels.ts';
import { editorMediaLabels, type EditorMediaLabels } from './editor-media-labels.ts';

/** English defaults for the editor's controls and upload announcements. */
const baseEditorLabels = {
  toolbar: 'Formatting toolbar',
  blocks: 'Blocks',
  undo: 'Undo',
  redo: 'Redo',
  hideKeyboard: 'Hide keyboard',
  formatting: 'Format text',
  turnInto: 'Turn into',
  paragraph: 'Paragraph',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  bulletList: 'Bullet list',
  orderedList: 'Numbered list',
  taskList: 'Checklist',
  quote: 'Quote',
  codeBlock: 'Code block',
  horizontalRule: 'Divider',
  table: 'Table',
  insertBlock: 'Insert block',
  slashEmpty: 'No matching blocks',
  mentionAccounts: 'Mention an account',
  mentionLoading: 'Looking up account…',
  bold: 'Bold',
  italic: 'Italic',
  strike: 'Strikethrough',
  inlineCode: 'Inline code',
  link: 'Link',
  clearFormatting: 'Clear formatting',
  url: 'URL',
  apply: 'Apply',
  cancel: 'Cancel',
  unlink: 'Remove link',
  editLink: 'Edit link',
  openLink: 'Open link',
  invalidUrl: 'Enter an http:, https: or mailto: address.',
  image: 'Image',
  uploadFile: 'Choose image file',
  imageAlt: 'Alt text',
  editImageAlt: 'Edit alt text',
  insertImage: 'Insert image',
  uploading: 'Uploading image',
  uploadFailed: 'Image upload failed',
  retryUpload: 'Retry upload',
  dismissUpload: 'Dismiss upload',
  unsupportedImage: 'Choose a PNG, JPEG, WebP, GIF or AVIF image.',
  imageLimit: 'A post can contain up to 32 media files.',
  documentError: 'This document could not be saved.',
};

const inlineScriptControlLabels = { superscript: 'Superscript', subscript: 'Subscript' };
type InlineScriptControlLabels = { readonly [K in keyof typeof inlineScriptControlLabels]: string };

export const richTextEditorLabels = {
  ...baseEditorLabels,
  ...inlineScriptControlLabels,
  ...tableControlLabels,
  ...productControlLabels,
  ...behaviorControlLabels,
  ...formattingControlLabels,
  ...editorMediaLabels,
};
export type EditorCommandLabel =
  | keyof typeof baseEditorLabels
  | keyof InlineScriptControlLabels
  | keyof BehaviorControlLabels
  | keyof FormattingControlLabels
  | keyof EditorMediaLabels;
// New control labels remain optional for existing callers that supply a complete original label map.
export type RichTextEditorLabels = { readonly [K in keyof typeof baseEditorLabels]: string } & Partial<
  TableControlLabels &
    ProductControlLabels &
    BehaviorControlLabels &
    FormattingControlLabels &
    EditorMediaLabels &
    InlineScriptControlLabels
>;

export function editorCommandLabel(labels: RichTextEditorLabels, key: EditorCommandLabel): string {
  return labels[key] ?? richTextEditorLabels[key];
}
