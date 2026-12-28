import { useQueryClient } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useRef, useCallback } from 'react';
import { getLocale } from '../../paraglide/runtime';
import { csrfHeaders } from '../../session/browser-state';
import {
  activateCuration,
  publishCuration,
  publishCurationOnly,
  readCuration,
  readCurationActive,
  readDraftPreview,
  type CurationRead,
} from './curate-actions';
import { PresentationViewEditor, type CurationEditorTransport } from './curate-view-editor';
import { PresentationPreviewPanel, PresentationPreviewContext } from './presentation-preview-view';
import { readPresentationPreview } from './curate-actions';
import { CurationReaderAdmission } from './curation-reader-admission';
import type { PresentationPreviewRead } from './presentation-preview';

const publicationTransport: CurationEditorTransport = {
  previewDraft: (input, signal) => readDraftPreview({ data: input, headers: csrfHeaders(), signal }),
  read: (expectedReader) => readCurationActive({ data: { expectedReader }, headers: csrfHeaders() }),
  publish: (intent, expectedReader) => publishCuration({ data: { intent, expectedReader }, headers: csrfHeaders() }),
  publishOnly: (intent, expectedReader) =>
    publishCurationOnly({ data: { intent, expectedReader }, headers: csrfHeaders() }),
  activate: (intent, expectedReader) =>
    activateCuration({ data: { ...intent, expectedReader }, headers: csrfHeaders() }),
  readOpening: (expectedReader, signal) => readCuration({ data: { expectedReader }, signal, headers: csrfHeaders() }),
};

/** Keep session/CSRF preparation at the existing BFF boundary; the editor owns only its local drafts. */
export function CurationView({
  initial,
  transport = publicationTransport,
}: {
  initial: CurationRead;
  transport?: CurationEditorTransport;
}) {
  const preview = useContext(PresentationPreviewContext);
  const queryClient = useQueryClient();
  const admissionRef = useRef<CurationReaderAdmission | null>(null);
  if (!admissionRef.current || admissionRef.current.queryClient !== queryClient) {
    const replaced = admissionRef.current !== null;
    admissionRef.current?.retireForReplacement();
    admissionRef.current = new CurationReaderAdmission(queryClient, initial.ok ? initial.reader : null, {
      forceFresh: replaced,
    });
  } else {
    admissionRef.current.updateInitial(initial.ok ? initial.reader : null);
  }
  const admission = admissionRef.current;
  useLayoutEffect(() => admission.attach(), [admission]);
  const locale = getLocale();
  const readPublished = useCallback<PresentationPreviewRead>(
    (input, signal) => readPresentationPreview({ data: input, signal, headers: csrfHeaders() }),
    [],
  );
  return (
    <PresentationViewEditor
      initial={initial}
      locale={locale}
      admission={admission}
      transport={transport}
      preview={<PresentationPreviewPanel key={locale} locale={locale} read={readPublished} {...preview} />}
    />
  );
}
