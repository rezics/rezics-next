import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { sameHostedTarget } from './hosted-contract';
import type { HostedPublicationPointVisit, PublicationPointAnchor } from './hosted-publication-point';
import type { PublicPointPin, readPublicPointPin } from './hosted-publication-point-public';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

type Chapter = Extract<PublicationPointAnchor['item'], { kind: 'chapter' }>;

function Pin({ pin, label, locale }: { pin: PublicPointPin | Chapter; label: string; locale: Locale }) {
  const copy = releaseSelectionCopy[locale];
  return (
    <div className="min-w-0">
      <h3>{label}</h3>
      <dl className="break-all">
        <dt>{m.studio_draft_point_title({}, { locale })}</dt>
        <dd>
          <bdi>{pin.title}</bdi>
        </dd>
        <dt>{copy.defaultLanguage}</dt>
        <dd>
          <bdi>{pin.selectedLanguage ?? copy.unlabelledLanguage}</bdi>
        </dd>
      </dl>
      <NativeDisclosure label={m.studio_book_history_pinned({}, { locale })}>
        <dl>
          <IdentifierDetail label={m.studio_root_append_revision({}, { locale })} value={pin.target.revisionId} />
          <div>
            <dt>{m.studio_root_append_digest({}, { locale })}</dt>
            <dd className="select-all break-all">{pin.target.sha256}</dd>
          </div>
        </dl>
      </NativeDisclosure>
    </div>
  );
}

export function HostedPublicationPointComparison({
  visit,
  catalogueId,
  releaseRevisionId,
  chapter,
  read,
  locale,
}: {
  visit: HostedPublicationPointVisit;
  catalogueId: string;
  releaseRevisionId: string;
  chapter: Chapter;
  read: typeof readPublicPointPin;
  locale: Locale;
}) {
  const options = { locale };
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<PublicPointPin | 'loading' | 'unconfirmed' | null>(null);
  useEffect(() => {
    const clear = () => {
      request.current?.abort();
      request.current = null;
      setResult(null);
    };
    const unsubscribe = visit.sourceConsent?.subscribe(clear);
    document.addEventListener('visibilitychange', clear);
    return () => {
      unsubscribe?.();
      document.removeEventListener('visibilitychange', clear);
      request.current?.abort();
    };
  }, [visit]);

  async function compare() {
    if (!visit.isCurrent() || !visit.canEdit()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult('loading');
    const pin = await read({
      data: { catalogueId, releaseRevisionId, occurrenceId: chapter.occurrenceId },
      signal: controller.signal,
    }).catch(() => null);
    if (controller.signal.aborted || !visit.isCurrent() || !visit.canEdit()) return;
    setResult(pin ?? 'unconfirmed');
  }

  return (
    <div className="studio-stack">
      <div className="studio-action-row">
        <Button className="ui-control" type="button" variant="outline" disabled={result === 'loading'} onClick={() => void compare()}>
          {m.arc_point_compare_public({}, options)}
        </Button>
      </div>
      <div role="status">
        {result === 'loading' ? m.studio_draft_point_loading({}, options) : null}
        {result === 'unconfirmed' ? m.arc_point_compare_unconfirmed({}, options) : null}
        {result && typeof result === 'object' ? (
          <>
            <p>
              {sameHostedTarget(result.target, chapter.target)
                ? m.arc_point_compare_same({}, options)
                : m.arc_point_compare_different({}, options)}
            </p>
            <p className="studio-help break-all">
              {m.studio_book_history_occurrence({}, options)}{' '}
              <ResourceIdentifier
                label={m.studio_draft_point_occurrence({}, options)}
                value={chapter.occurrenceId}
                locale={locale}
              />
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Pin pin={result} label={m.studio_book_history_current_release({}, options)} locale={locale} />
              <Pin pin={chapter} label={m.studio_book_history_current_draft({}, options)} locale={locale} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
