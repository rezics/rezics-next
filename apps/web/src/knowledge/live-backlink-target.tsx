import { documentTextOutsideSpoilers } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { LiveHead } from './backlinks-read';
import { PassagePreview } from './passage-preview';
import { isKnowledgeId } from './private-knowledge';
import { referenceCopy } from './reference-copy';
import type { ReferenceInspection } from './reference-read';
import { knowledgeControl } from './workspace';

function opening(result: ReferenceInspection, documentId: string, observed: LiveHead) {
  if (
    result.state !== 'ready' ||
    result.mediaSelection?.representation !== 'authoring' ||
    result.documentId !== documentId ||
    result.mediaSelection.documentId !== documentId ||
    !isKnowledgeId(result.revisionId) ||
    result.mediaSelection.revisionId !== result.revisionId ||
    !/^[0-9a-f]{64}$/.test(result.sha256) ||
    result.mediaSelection.sourceSha256 !== result.sha256 ||
    (result.revisionId === observed.revisionId && result.sha256 !== observed.sha256)
  )
    return null;
  const text = documentTextOutsideSpoilers(result.body).join(' … ').trim();
  return {
    title: result.title,
    revisionId: result.revisionId,
    text: text.length > 320 ? text.slice(0, 320) + '…' : text,
  };
}

/** A live link identifies a document. Its list-time head is evidence for comparison only. */
export function LiveBacklinkTarget({
  documentId,
  observed,
  locale,
  checking,
  check,
}: {
  documentId: string;
  observed: LiveHead;
  locale: Locale;
  checking: boolean;
  check: (receive: (result: ReferenceInspection) => void) => void;
}) {
  const [preview, setPreview] = useState<ReturnType<typeof opening>>();
  const copy = referenceCopy(locale);
  const options = { locale };
  return (
    <div className="min-w-0 space-y-2 border-t border-border pt-3 text-sm">
      <Button
        type="button"
        className={knowledgeControl}
        variant="outline"
        aria-disabled={checking}
        onClick={() => {
          if (checking) return;
          setPreview(undefined);
          check((result) => setPreview(opening(result, documentId, observed)));
        }}
      >
        {m.knowledge_backlinks_live_check({}, options)}
      </Button>
      <div role="status" className="space-y-1">
        {checking
          ? copy.loading
          : preview === null
            ? copy.unavailable
            : preview && (
                <>
                  {preview.revisionId !== observed.revisionId && (
                    <p>{m.knowledge_backlinks_live_changed({}, options)}</p>
                  )}
                  <p>
                    <span className="text-muted-foreground">{m.knowledge_private_native_version({}, options)}</span>{' '}
                    <bdi>{preview.title}</bdi>{' '}
                    <ResourceIdentifier label={copy.revisionId} locale={locale} value={preview.revisionId} />
                  </p>
                  {preview.text ? (
                    <PassagePreview text={preview.text} />
                  ) : (
                    m.knowledge_backlinks_empty_preview({}, options)
                  )}
                </>
              )}
      </div>
    </div>
  );
}
