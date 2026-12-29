export {
  DocumentBody,
  documentBodyLabels,
  safeDocumentUrl,
  type DocumentBodyProps,
  type DocumentBodyLabels,
  type DocumentHeadingAttributes,
  type DocumentLinkAttributes,
} from './components/document-body.tsx';
export { DocumentSpoiler } from './components/document-spoiler.tsx';
export { Prose } from './components/prose.tsx';
export type { DocumentImageOccurrence, DocumentMentions } from './reader-input.ts';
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
