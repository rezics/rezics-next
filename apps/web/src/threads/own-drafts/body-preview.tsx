import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useState } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { DocumentSnapshot } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { PostReadingBody } from '../post-reading-body';
import type { OwnDraftLocale, OwnDraftReadback } from './model';

const sourceLabels = {
  server: m.own_drafts_server_source,
  browser: m.own_drafts_browser_source,
  readback: m.own_drafts_readback_heading,
};

/** Private, supplied bytes only: this caller has no media, mention or Subject resolver. */
export function OwnDraftBodyPreview({
  document,
  fallbackText,
  source,
  visitKey,
  documentLanguage,
  locale,
  current,
}: {
  document: DocumentSnapshot | null | undefined;
  fallbackText?: string;
  source: 'server' | 'browser' | 'readback';
  visitKey: string;
  documentLanguage: string | null;
  locale: OwnDraftLocale;
  current: () => boolean;
}) {
  const sourceVisit = JSON.stringify([source, visitKey]);
  if (!document) {
    return source === 'browser' ? (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{m.own_drafts_browser_text_fallback({}, { locale })}</p>
        <p lang={documentLanguage ?? ''} dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {fallbackText}
        </p>
      </div>
    ) : null;
  }
  // Fragment navigation retires the private draft visit. Keep footnote jumps inside this source.
  return (
    <PostReadingBody
      key={sourceVisit}
      document={document}
      documentLanguage={documentLanguage}
      locale={locale}
      readerIdentity={sourceVisit}
      visitKey={sourceVisit}
      wideVisitKey={sourceVisit}
      returnFromFootnotes
      tableContextLabel={sourceLabels[source]({}, { locale })}
      isReaderCurrent={current}
    />
  );
}

export function OwnDraftCurrentPost({
  compact = false,
  readback,
  visitKey,
  locale,
  current,
}: {
  compact?: boolean;
  readback: Extract<OwnDraftReadback, { state: 'available' }>;
  visitKey: string;
  locale: OwnDraftLocale;
  current: () => boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const body = readback.body ? (
    <OwnDraftBodyPreview
      document={readback.body}
      source="readback"
      visitKey={visitKey}
      documentLanguage={null}
      locale={locale}
      current={current}
    />
  ) : (
    <p>{m.own_drafts_readback_body_unavailable({}, { locale })}</p>
  );
  return (
    <article
      className={compact ? 'min-w-0 space-y-1 text-sm' : 'min-w-0 space-y-3 rounded-md bg-muted/40 p-3'}
      aria-label={m.own_drafts_readback_heading({}, { locale })}
    >
      {!compact && <h3 className="font-medium">{m.own_drafts_readback_heading({}, { locale })}</h3>}
      <p role="status">
        {(readback.visibility === 'published'
          ? m.own_drafts_readback_published
          : readback.visibility === 'draft'
            ? m.own_drafts_readback_draft
            : m.own_drafts_readback_other)({ revision: shortenIdentifier(readback.revision) }, { locale })}
      </p>
      {compact && readback.body ? (
        <NativeDisclosure
          label={m.own_drafts_show_current({}, { locale })}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          {expanded ? body : null}
        </NativeDisclosure>
      ) : (
        body
      )}
    </article>
  );
}
