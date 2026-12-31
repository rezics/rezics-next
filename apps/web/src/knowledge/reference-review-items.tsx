import type { KnowledgeReview } from '@rezics/client/knowledge-review';
import { Check } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState } from 'react';
import { ResourceDetails } from '../resource-details';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { PassagePreview } from './passage-preview';
import { referenceCopy } from './reference-copy';
import type { Decisions } from './reference-review';
import { knowledgeControl, KnowledgeIdentity } from './workspace';

type Item = KnowledgeReview['items'][number];
const pageSize = 4;

export function ReferenceReviewItems({
  evidence,
  decisions,
  change,
  repair,
  locale,
}: {
  evidence: KnowledgeReview;
  decisions: Decisions;
  change: (next: Decisions) => void;
  repair: ((item: Item, opener: HTMLButtonElement) => void) | null;
  locale: Locale;
}) {
  const { items, selection } = evidence;
  const options = { locale };
  const copy = referenceCopy(locale);
  const [keptOnly, setKeptOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const group = useId();
  const kept = items.filter(({ reference }) => decisions.get(reference.id) === 'keep');
  const shown = keptOnly && kept.length ? kept : items;
  const start = offset < shown.length ? offset : 0;
  const status = {
    live: m.knowledge_review_live({}, options),
    frozen: m.knowledge_review_frozen({}, options),
    current: m.knowledge_review_latest({}, options),
    unresolved: m.knowledge_review_unresolved({}, options),
  };
  const button = { type: 'button' as const, className: knowledgeControl, variant: 'outline' as const };
  function page(next: number) {
    setOffset(next);
    list.current?.focus();
    list.current?.scrollIntoView({ block: 'start' });
  }
  function decide(id: string, decision: 'keep' | 'dismiss') {
    const next = new Map(decisions);
    if (next.get(id) === decision) next.delete(id);
    else next.set(id, decision);
    change(next);
    if (keptOnly) {
      if (kept.length === 1) setKeptOnly(false);
      page(0);
    }
  }
  function text(label: string, value: string | undefined) {
    return (
      <div className="min-w-0 space-y-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        {value ? (
          <PassagePreview text={value} />
        ) : (
          <p className="text-sm">
            {value === undefined
              ? m.knowledge_review_missing({}, options)
              : m.knowledge_backlinks_empty_preview({}, options)}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status">
          {m.knowledge_review_progress({ pending: items.length - decisions.size, count: items.length }, options)}
        </p>
        {kept.length > 0 && (
          <Button
            {...button}
            onClick={() => {
              setKeptOnly(!keptOnly);
              page(0);
            }}
          >
            {keptOnly
              ? m.knowledge_review_show_all({ count: items.length }, options)
              : m.knowledge_review_filtered({ count: kept.length }, options)}
          </Button>
        )}
      </div>
      <ul
        ref={list}
        tabIndex={-1}
        aria-label={m.knowledge_review_title({}, options)}
        className="min-w-0 scroll-mt-6 divide-y divide-border border-t border-border"
      >
        {shown.slice(start, start + pageSize).map((item) => {
          const { reference, number, state } = item;
          const { id, target, sourceBlockId } = reference;
          const pin = target.kind === 'revision' ? target : null;
          const decision = decisions.get(id);
          const label = m.knowledge_review_location({ number, role: copy.roles[reference.role] }, options);
          const description = group + '-' + number;
          return (
            <li key={id} className="min-w-0 space-y-3 py-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div id={description} className="min-w-0 space-y-1">
                  <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-semibold">
                      {status[state]}
                      {pin && !pin.blockId && <> · {m.knowledge_review_whole({}, options)}</>}
                    </span>
                    <span className="text-xs text-muted-foreground">{label}</span>
                  </h3>
                  {item.sourceText ? (
                    <p dir="auto">{item.sourceText}</p>
                  ) : (
                    <p>{sourceBlockId ? m.knowledge_backlinks_empty_preview({}, options) : copy.whole}</p>
                  )}
                </div>
                <ResourceDetails label={label}>
                  <dl className="space-y-2">
                    <KnowledgeIdentity label={m.rwkbfix_occurrence({}, options)} value={id} locale={locale} />
                    {sourceBlockId && (
                      <KnowledgeIdentity label={copy.sourceBlock} value={sourceBlockId} locale={locale} />
                    )}
                    <KnowledgeIdentity label={copy.documentId} value={selection.target.documentId} locale={locale} />
                    {pin && (
                      <>
                        <KnowledgeIdentity label={copy.revisionId} value={pin.revisionId} locale={locale} />
                        <KnowledgeIdentity label={copy.digest} value={pin.sha256} locale={locale} />
                        {pin.blockId && <KnowledgeIdentity label={copy.blockId} value={pin.blockId} locale={locale} />}
                      </>
                    )}
                  </dl>
                </ResourceDetails>
              </div>
              {decision !== 'dismiss' &&
                (item.state === 'unresolved' ? (
                  <p>{m.knowledge_review_why({}, options)}</p>
                ) : item.state === 'current' ? (
                  text(
                    pin?.blockId
                      ? m.knowledge_review_latest_passage({}, options)
                      : m.knowledge_review_latest_opening({}, options),
                    item.currentText,
                  )
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {text(
                      pin?.blockId ? m.knowledge_review_passage({}, options) : m.knowledge_review_opening({}, options),
                      item.previousText,
                    )}
                    {text(
                      item.currentText === undefined
                        ? m.knowledge_review_current({}, options)
                        : pin?.blockId
                          ? m.knowledge_review_now({}, options)
                          : m.knowledge_review_latest_opening({}, options),
                      item.currentText,
                    )}
                  </div>
                ))}
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby={description}>
                <Button {...button} aria-pressed={decision === 'keep'} onClick={() => decide(id, 'keep')}>
                  {decision === 'keep' && <Check aria-hidden />}
                  {decision === 'keep' ? m.knowledge_review_kept({}, options) : m.knowledge_review_keep({}, options)}
                </Button>
                <Button {...button} aria-pressed={decision === 'dismiss'} onClick={() => decide(id, 'dismiss')}>
                  {decision === 'dismiss' && <Check aria-hidden />}
                  {decision === 'dismiss'
                    ? m.knowledge_review_dismissed({}, options)
                    : m.knowledge_review_dismiss({}, options)}
                </Button>
                {repair && state === 'frozen' && decision !== 'dismiss' && (
                  <Button
                    type="button"
                    aria-haspopup="dialog"
                    className={knowledgeControl}
                    onClick={(event) => repair(item, event.currentTarget)}
                  >
                    {m.knowledge_review_repair({}, options)}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {shown.length > pageSize && (
        <div className="flex flex-wrap gap-2">
          <Button {...button} disabled={!start} onClick={() => page(start - pageSize)}>
            {m.knowledge_review_previous({}, options)}
          </Button>
          <Button {...button} disabled={start + pageSize >= shown.length} onClick={() => page(start + pageSize)}>
            {m.knowledge_review_more({}, options)}
          </Button>
        </div>
      )}
    </>
  );
}
