import { useLayoutEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import {
  collectionPublicDocument,
  type CollectionPublicContext,
  type CollectionPublicPage,
} from './collection-public-document';

import { collectionRenderPolicy, type CollectionPageResult } from './collection-load';
import {
  captureCollectionExport,
  CollectionExportAttempt,
  type CollectionExportCapture,
  type CollectionExportFile,
  type CollectionExportFormat,
  type CollectionExportResult,
} from './collection-export-request';

type ExportRequest = (
  capture: CollectionExportCapture,
  context: CollectionPublicContext,
  format: CollectionExportFormat,
) => Promise<CollectionExportResult>;
type ExportCaptures = Record<CollectionExportFormat, CollectionExportCapture | null>;
const nativeExportRequest: ExportRequest = async (capture, context, format) => {
  const { readCollectionExport } = await import('./collection-export-read');
  return readCollectionExport({ data: { capture, context, format } });
};

export function downloadCollectionItemList(
  page: CollectionPublicPage,
  context: CollectionPublicContext,
  laterPage = false,
) {
  const file = collectionPublicDocument(page, context, laterPage);
  if (!file) return false;
  return downloadFile(file);
}

function downloadFile(file: CollectionExportFile) {
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mediaType }));
  try {
    anchor.href = url;
    anchor.download = file.filename;
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Let the browser consume the download before releasing this short-lived, local URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export async function copyCollectionItemList(
  page: CollectionPublicPage,
  context: CollectionPublicContext,
  laterPage = false,
) {
  const file = collectionPublicDocument(page, context, laterPage);
  if (!file) return false;
  await navigator.clipboard.writeText(file.text);
  return true;
}

/** The public document controls require an admitted native request before browser delivery. */
export function CollectionExport({
  page,
  publicPage = page,
  context,
  laterPage = false,
  request = nativeExportRequest,
}: {
  page: CollectionPublicPage;
  publicPage?: CollectionPublicPage;
  context: CollectionPublicContext;
  laterPage?: boolean;
  request?: ExportRequest;
}) {
  const { origin, locale } = context;
  const capture = captureCollectionExport(page as CollectionPageResult);
  const captures: ExportCaptures = {
    'item-list': collectionRenderPolicy(page, laterPage).completeItemList ? capture : null,
    markdown:
      publicPage.id === page.id &&
      publicPage.provenance?.mode === 'anonymous' &&
      publicPage.provenance.viewerId === null &&
      collectionRenderPolicy(publicPage, laterPage).completeItemList
        ? publicPage === page
          ? capture
          : captureCollectionExport(publicPage as CollectionPageResult)
        : null,
  };
  const signature = JSON.stringify(captures);
  const [lifetime, setLifetime] = useState({ page, publicPage, origin, locale, laterPage, signature, key: 0 });
  if (
    lifetime.page !== page ||
    lifetime.publicPage !== publicPage ||
    lifetime.origin !== origin ||
    lifetime.locale !== locale ||
    lifetime.laterPage !== laterPage ||
    lifetime.signature !== signature
  ) {
    // Reset before committing the replacement view, including a return to an earlier payload.
    setLifetime({ page, publicPage, origin, locale, laterPage, signature, key: lifetime.key + 1 });
  }

  if (!captures['item-list'] && !captures.markdown) return null;
  return <CollectionExportActions key={lifetime.key} captures={captures} context={context} request={request} />;
}

/** A retired instance may finish clipboard IO, but its state cannot reach the replacement controls. */
function CollectionExportActions({
  captures,
  context,
  request,
}: {
  captures: ExportCaptures;
  context: CollectionPublicContext;
  request: ExportRequest;
}) {
  const descriptionId = useId();
  const [attempts] = useState(() => ({
    'item-list': captures['item-list'] ? new CollectionExportAttempt(captures['item-list']) : null,
    markdown: captures.markdown ? new CollectionExportAttempt(captures.markdown) : null,
  }));
  const inFlight = useRef<object | null>(null);
  const prepared = useRef<Partial<Record<CollectionExportFormat, CollectionExportFile>>>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const messageOptions = { locale: context.locale };
  useLayoutEffect(
    () => () => {
      for (const attempt of Object.values(attempts)) attempt?.cancel();
      inFlight.current = null;
      prepared.current = {};
    },
    [attempts],
  );

  function cancel() {
    for (const attempt of Object.values(attempts)) attempt?.cancel();
    inFlight.current = null;
    prepared.current = {};
    setPending(false);
    setNotice('');
  }

  async function perform(kind: 'download' | 'copy', format: CollectionExportFormat = 'item-list') {
    const attempt = attempts[format];
    if (!attempt || inFlight.current) return;
    const operation = {};
    inFlight.current = operation;
    setPending(true);
    setNotice('');
    const markdown = format === 'markdown';
    let message = markdown
      ? m.library_collection_export_markdown_failed({}, messageOptions)
      : m.library_collection_export_failed({}, messageOptions);
    let delivering = false;
    try {
      let file = prepared.current[format];
      if (!file) {
        const result = await attempt.run((captured) => request(captured, context, format));
        if (inFlight.current !== operation || result.state === 'cancelled') return;
        if (result.state !== 'complete') {
          message = m.library_collection_export_unavailable({}, messageOptions);
          return;
        }
        // Keep the admitted bytes and file metadata for deliberate local retries in this lifetime.
        file = { ...result.file };
        prepared.current[format] = file;
      }
      delivering = true;
      if (kind === 'download') downloadFile(file);
      else {
        await navigator.clipboard.writeText(file.text);
        if (markdown && inFlight.current === operation) delete prepared.current.markdown;
      }
      message = markdown
        ? m.library_collection_export_markdown_copied({}, messageOptions)
        : kind === 'download'
          ? m.library_collection_export_downloaded({}, messageOptions)
          : m.library_collection_export_copied({}, messageOptions);
    } catch {
      if (delivering && !markdown) message = m.library_collection_export_delivery_failed({}, messageOptions);
    } finally {
      if (inFlight.current === operation) {
        inFlight.current = null;
        setPending(false);
        setNotice(message);
      }
    }
  }

  const buttonClass = 'h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]';
  return (
    <div role="group" aria-label={m.library_collection_export_label({}, messageOptions)} className="max-w-sm space-y-2">
      <p id={descriptionId} className="text-sm text-muted-foreground">
        {m.library_collection_export_note({}, messageOptions)}
      </p>
      <div className="flex flex-wrap gap-2">
        {attempts['item-list'] ? (
          <>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={descriptionId}
              onClick={() => void perform('download')}
            >
              {m.library_collection_export_download({}, messageOptions)}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={descriptionId}
              onClick={() => void perform('copy')}
            >
              {m.library_collection_export_copy({}, messageOptions)}
            </Button>
          </>
        ) : null}
        {attempts.markdown ? (
          <Button
            type="button"
            variant="outline"
            className={buttonClass}
            disabled={pending}
            aria-describedby={descriptionId}
            onClick={() => void perform('copy', 'markdown')}
          >
            {m.library_collection_export_markdown_copy({}, messageOptions)}
          </Button>
        ) : null}
        {pending || Object.keys(prepared.current).length ? (
          <Button type="button" variant="outline" className={buttonClass} onClick={cancel}>
            {m.library_collection_cancel({}, messageOptions)}
          </Button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        {notice}
      </p>
    </div>
  );
}
