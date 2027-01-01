import { PagedItemList } from './paged-item-list';
import { downloadLocalBlob } from '../../../shell/local-download';
import { useLayoutEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { CollectionPublicContext } from './collection-public-document';
import { collectionRenderPolicy, type CollectionPageResult } from './collection-load';
import {
  captureCollectionExport,
  captureCollectionWindow,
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

/** Public and owner controls require an admitted native request before browser delivery. */
export function CollectionExport({
  page,
  publicPage = page,
  context,
  laterPage = false,
  sessionViewer,
  firstPageHref,
  request = nativeExportRequest,
}: {
  page: CollectionPageResult;
  publicPage?: CollectionPageResult;
  context: CollectionPublicContext;
  laterPage?: boolean;
  sessionViewer?: string;
  firstPageHref?: string;
  request?: ExportRequest;
}) {
  const { origin, locale } = context;
  const builtin =
    'preparing' in page &&
    !!page.builtinKind &&
    !!sessionViewer &&
    page.provenance?.mode === 'session' &&
    page.provenance.viewerId === sessionViewer &&
    page.curatorAccountId === sessionViewer &&
    !page.cursorRestarted;
  const capture =
    (builtin && !laterPage) || collectionRenderPolicy(page, laterPage).completeItemList
      ? captureCollectionExport(page)
      : null;
  const captures: ExportCaptures = {
    'item-list': capture,
    markdown:
      publicPage.id === page.id &&
      publicPage.provenance?.mode === 'anonymous' &&
      publicPage.provenance.viewerId === null &&
      collectionRenderPolicy(publicPage, laterPage).completeItemList
        ? publicPage === page
          ? capture
          : captureCollectionExport(publicPage)
        : null,
  };
  const paged = builtin && !laterPage && !page.cursor && page.next !== null ? captureCollectionWindow(page) : null;
  const signature = JSON.stringify([captures, paged]);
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

  if (paged) return <PagedItemList key={lifetime.key} capture={paged} locale={locale} />;
  if (builtin && !capture)
    return (
      <p className="text-sm text-muted-foreground">
        {laterPage
          ? m.library_collection_export_dynamic_limit({}, { locale })
          : m.library_collection_export_dynamic_changed({}, { locale })}
        {laterPage && firstPageHref ? (
          <a href={firstPageHref} className="ms-2 underline underline-offset-2">
            {m.library_collections_first_page()}
          </a>
        ) : null}
      </p>
    );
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
  const itemListDescription = useId();
  const markdownDescription = useId();
  const [attempts] = useState(() => ({
    'item-list': captures['item-list'] ? new CollectionExportAttempt(captures['item-list']) : null,
    markdown: captures.markdown ? new CollectionExportAttempt(captures.markdown) : null,
  }));
  const inFlight = useRef<object | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const feedback = useRef<HTMLParagraphElement | null>(null);
  const prepared = useRef<Partial<Record<CollectionExportFormat, CollectionExportFile>>>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const builtin = !!captures['item-list']?.dynamic;
  const messageOptions = { locale: context.locale };
  useLayoutEffect(
    () => () => {
      for (const attempt of Object.values(attempts)) attempt?.cancel();
      inFlight.current = null;
      prepared.current = {};
    },
    [attempts],
  );

  useLayoutEffect(() => {
    const button = trigger.current;
    if (pending || !button?.isConnected) return;
    const { activeElement, body, documentElement } = button.ownerDocument;
    if (activeElement !== button && activeElement !== body) return;
    const bounds = button.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= documentElement.clientHeight) return;
    // Disabling the action temporarily drops keyboard focus. Keep its result in reach on a phone.
    if (activeElement === body) button.focus({ preventScroll: true });
    if (notice) feedback.current?.scrollIntoView?.({ block: 'nearest' });
  }, [pending, notice]);

  function cancel() {
    for (const attempt of Object.values(attempts)) attempt?.cancel();
    inFlight.current = null;
    prepared.current = {};
    setPending(false);
    setNotice('');
  }

  async function perform(
    button: HTMLButtonElement,
    kind: 'download' | 'copy',
    format: CollectionExportFormat = 'item-list',
  ) {
    const attempt = attempts[format];
    if (!attempt || inFlight.current) return;
    trigger.current = button;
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
          message = builtin
            ? m.library_collection_export_dynamic_changed({}, messageOptions)
            : m.library_collection_export_unavailable({}, messageOptions);
          return;
        }
        // Keep the admitted bytes and file metadata for deliberate local retries in this lifetime.
        file = { ...result.file };
        prepared.current[format] = file;
      }
      delivering = true;
      if (kind === 'download') {
        downloadLocalBlob(new Blob([file.text], { type: file.mediaType }), file.filename);
        message = markdown
          ? m.noterescue_requested({}, messageOptions)
          : m.library_collection_export_downloaded({}, messageOptions);
      } else {
        await navigator.clipboard.writeText(file.text);
        if (markdown && inFlight.current === operation) delete prepared.current.markdown;
        message = markdown
          ? m.library_collection_export_markdown_copied({}, messageOptions)
          : m.library_collection_export_copied({}, messageOptions);
      }
      if (builtin && inFlight.current === operation) delete prepared.current[format];
    } catch {
      if (delivering && !markdown) message = m.library_collection_export_delivery_failed({}, messageOptions);
      if (delivering && markdown && kind === 'download') message = m.library_export_save_failed({}, messageOptions);
    } finally {
      if (inFlight.current === operation) {
        inFlight.current = null;
        setPending(false);
        setNotice(message);
      }
    }
  }

  const buttonClass = 'ui-control';
  return (
    <div
      role="group"
      aria-label={
        builtin
          ? m.library_collection_export_dynamic({}, messageOptions)
          : m.library_collection_export_label({}, messageOptions)
      }
      className="max-w-sm space-y-2"
    >
      <p className="text-sm text-muted-foreground">
        {attempts['item-list'] && (
          <span className="block" id={itemListDescription}>
            {builtin
              ? m.library_collection_export_dynamic_note({}, messageOptions)
              : m.library_collection_export_note({}, messageOptions)}
          </span>
        )}
        {attempts.markdown && (
          <span className="block" id={markdownDescription}>
            {m.library_collection_export_markdown_note({}, messageOptions)}
          </span>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {attempts['item-list'] ? (
          <>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={itemListDescription}
              onClick={(event) => void perform(event.currentTarget, 'download')}
            >
              {m.library_collection_export_download({}, messageOptions)}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={itemListDescription}
              onClick={(event) => void perform(event.currentTarget, 'copy')}
            >
              {m.library_collection_export_copy({}, messageOptions)}
            </Button>
          </>
        ) : null}
        {attempts.markdown ? (
          <>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={markdownDescription}
              onClick={(event) => void perform(event.currentTarget, 'download', 'markdown')}
            >
              {m.notes_export_download({}, messageOptions)} Markdown
            </Button>
            <Button
              type="button"
              variant="outline"
              className={buttonClass}
              disabled={pending}
              aria-describedby={markdownDescription}
              onClick={(event) => void perform(event.currentTarget, 'copy', 'markdown')}
            >
              {m.library_collection_export_markdown_copy({}, messageOptions)}
            </Button>
          </>
        ) : null}
        {pending || Object.keys(prepared.current).length ? (
          <Button type="button" variant="outline" className={buttonClass} onClick={cancel}>
            {m.library_collection_cancel({}, messageOptions)}
          </Button>
        ) : null}
      </div>
      <p ref={feedback} role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        {notice}
      </p>
    </div>
  );
}
