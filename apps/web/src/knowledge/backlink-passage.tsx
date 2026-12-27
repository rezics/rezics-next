import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { PassagePreview } from './passage-preview';
import { referenceCopy } from './reference-copy';
import { referenceBlock, type KnowledgeReferenceTarget } from './reference-model';
import { inspectedPassage } from './reference-paste';
import type { ReferenceInspection } from './reference-read';
import { knowledgeControl } from './workspace';

type Target = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;
type Reading = 'authoring' | 'public';

// Only the requested representation can supply text. A disclosed body's digest can differ from the citation digest.
export function citedPassage(result: ReferenceInspection, target: Target, reading: Reading) {
  if (
    result.state !== 'ready' ||
    result.mediaSelection?.representation !== reading ||
    result.mediaSelection.documentId !== target.documentId ||
    result.mediaSelection.revisionId !== target.revisionId ||
    result.mediaSelection.sourceSha256 !== target.sha256 ||
    result.documentId !== target.documentId ||
    result.revisionId !== target.revisionId ||
    result.sha256 !== target.sha256
  )
    return null;
  if (!target.blockId) return { title: result.title, excerpt: '' };
  const block = referenceBlock(result.body, target.blockId);
  return block ? { title: result.title, excerpt: inspectedPassage(result.body, block) } : null;
}

export function BacklinkPassage({
  target,
  locale,
  busy,
  check,
}: {
  target: Target;
  locale: Locale;
  busy: boolean;
  check: (reading: Reading, receive: (result: ReferenceInspection) => void) => void;
}) {
  const options = { locale };
  const copy = referenceCopy(locale);
  const [result, setResult] = useState<{
    reading: Reading;
    passage?: ReturnType<typeof citedPassage>;
  } | null>(null);
  const labels = {
    authoring: m.knowledge_backlinks_private({}, options),
    public: m.knowledge_backlinks_public({}, options),
  };
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        {(['authoring', 'public'] as const).map((reading) => (
          <Button
            key={reading}
            type="button"
            className={knowledgeControl}
            variant="outline"
            aria-disabled={busy}
            onClick={() => {
              if (busy) return;
              setResult({ reading });
              check(reading, (response) => setResult({ reading, passage: citedPassage(response, target, reading) }));
            }}
          >
            {labels[reading]}
          </Button>
        ))}
      </div>
      <div role="status" className="min-w-0 space-y-1 text-sm">
        {result && (
          <>
            <p className="text-muted-foreground">
              {result.reading === 'public' ? copy.publicMode : copy.privateMode} ·{' '}
              {result.passage === undefined ? (
                copy.loading
              ) : result.passage === null ? (
                copy.unavailable
              ) : (
                <bdi>{result.passage.title}</bdi>
              )}
            </p>
            {result.passage &&
              target.blockId &&
              (result.passage.excerpt ? (
                <PassagePreview text={result.passage.excerpt} />
              ) : (
                <p>{m.knowledge_backlinks_empty_preview({}, options)}</p>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
