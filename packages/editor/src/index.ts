export type { ReviewedPassage } from './components/editor-section-range.ts';
export type { PassageEdit, PassageEditReader } from './components/editor-passage-edit.ts';
export { findSnapshotPassages, type EditorPassage } from './components/editor-find.tsx';
export { RichTextEditor, type ReplyEditorMode, type RichTextEditorProps } from './components/rich-text-editor.tsx';
export { productLabelsForLanguage } from './components/editor-upstream/reactjs-tiptap-editor/control-labels.ts';
export { richTextEditorLabels, type RichTextEditorLabels } from './components/editor-labels.ts';
export type {
  ImageUploader,
  UploadedImage,
  UploadState,
  UploadAttachment,
  UploadAttachmentActions,
} from './components/editor-uploads.ts';
export type { MentionAccount, MentionSource } from './components/editor-mention.tsx';
export type { EditorEditPosition, EditorEditPositionRestorer } from './components/editor-edit-position.ts';
export {
  EditorPreferencesPanel,
  editorPreferencesLabels,
  type EditorPreferencesPanelProps,
  type EditorPreferencesLabels,
  type EditorPreferencesScope,
  type EditorPreferencesStatus,
  type EditorPreferenceControl,
} from './components/editor-preferences.tsx';
export { editorWorkbenchLabels, type EditorWorkbenchLabels } from './components/editor-workbench-labels.ts';
export type { EditorEmojiPickerOptions } from './components/editor-emoji-picker.tsx';
export type { EditorPreset } from './components/editor-workbench.tsx';
export {
  tableControlLabels,
  type TableControlLabels,
  type TableControlLabels as EditorTableLabels,
} from './components/editor-upstream/reactjs-tiptap-editor/table-labels.ts';
export { behaviorControlLabels, type BehaviorControlLabels } from './components/editor-behavior-labels.ts';
export { editorMediaLabels, type EditorMediaLabels } from './components/editor-media-labels.ts';
export { AuthorFormattingControls } from './components/editor-formatting-controls.tsx';
export { formattingControlLabels, type FormattingControlLabels } from './components/editor-formatting-labels.ts';
export type { DocumentImageOccurrence } from './reader-input.ts';
export type {
  DocumentMediaOccurrence,
  DocumentVideoOccurrence,
  DocumentVideoRenderer,
  DocumentImageRenderer,
  DocumentMediaRenderer,
} from './components/document-media.tsx';
export type {
  DocumentExtensionOccurrence,
  DocumentExtensionContext,
  DocumentExtensionInput,
  DocumentExtensionRenderer,
} from './components/document-extension.ts';
export type {
  EditorExtensionControls,
  EditorExtensionRenderer,
  EditorVideoRenderer,
  EditorExtensionTools,
} from './components/editor-extension-commands.ts';

export { EditorExtensionAction } from './components/editor-extension-action.tsx';
export type { InlineQuery } from './components/editor-inline-query.tsx';
