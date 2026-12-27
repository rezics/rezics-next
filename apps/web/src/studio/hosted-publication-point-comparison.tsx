import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';
import { bookReleaseCopy } from './book-release-copy';
import { OutlineParent } from './hosted-draft-point-version-view';
import { RevisionReference } from './version-reference';
import { sameHostedTarget, type HostedOutlineWindowPage } from './hosted-contract';
import type { HostedPublicationPointVisit, PublicationPointAnchor } from './hosted-publication-point';
import type { PublicPointPin, readPublicPointPin } from './hosted-publication-point-public';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

type Chapter = Extract<PublicationPointAnchor['item'], { kind: 'chapter' }>;

/** These are the author's two frozen outline rows. Anonymous access has a separate check below. */
export function ReplacementSummary({
  released,
  acknowledged,
  draft,
  page,
  locale,
}: {
  released: Chapter;
  acknowledged: boolean;
  draft: Chapter;
  page: HostedOutlineWindowPage | undefined;
  locale: Locale;
}) {
  const options = { locale };
  const copy = bookReleaseCopy[locale];
  const languages = releaseSelectionCopy[locale];
  const revisions = [released.target.revisionId, draft.target.revisionId];
  function version(item: Chapter, label: string) {
    const code = item.selectedLanguage;
    const name = code && languageName(code, locale);
    return (
      <div className="min-w-0">
        <dt className="studio-help">{label}</dt>
        <dd>
          <strong>
            <bdi>{name ? `${name} (${code})` : (code ?? languages.unlabelledLanguage)}</bdi>
          </strong>
          <div>
            <RevisionReference
              message={m.studio_book_history_version_value}
              value={item.target.revisionId}
              peers={revisions}
              locale={locale}
            />
          </div>
        </dd>
      </div>
    );
  }
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <div>
        {!acknowledged ? <p className="studio-help">{copy.retained}</p> : null}
        <h3>
          <bdi>{released.title}</bdi>
        </h3>
        <p className="studio-help">
          <OutlineParent page={page} parentId={released.parentId} locale={locale} />
          {' · '}
          {m.studio_draft_point_position({ position: released.position.toLocaleString(locale) }, options)}
          {' · '}
          <ResourceIdentifier
            label={m.studio_draft_point_occurrence({}, options)}
            value={released.occurrenceId}
            locale={locale}
          />
        </p>
        {!acknowledged && draft.title !== released.title ? (
          <p className="studio-help">
            {copy.draftTitle} · <bdi>{draft.title}</bdi>
          </p>
        ) : null}
      </div>
      {acknowledged ? (
        <dl>{version(draft, languages.defaultLanguage)}</dl>
      ) : (
        <div>
          <h4 className="font-medium">{languages.defaultLanguage}</h4>
          <dl className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
            {version(released, m.studio_book_history_current_release({}, options))}
            {version(draft, copy.next)}
          </dl>
        </div>
      )}
    </div>
  );
}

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

export type PublicPinReader = (options: Parameters<typeof readPublicPointPin>[0]) => Promise<PublicPointPin | null>;

export function HostedPublicationPointComparison({
  visit,
  catalogueId,
  releaseRevisionId,
  chapter,
  paired,
  read,
  locale,
}: {
  visit: HostedPublicationPointVisit;
  catalogueId: string;
  releaseRevisionId: string;
  chapter: Chapter;
  paired: boolean;
  read: PublicPinReader;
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

  const details =
    result && typeof result === 'object' ? (
      <>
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
    ) : null;
  return (
    <div className="studio-stack">
      <div className="studio-action-row">
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={result === 'loading'}
          onClick={() => void compare()}
        >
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
            {paired ? (
              <NativeDisclosure label={m.catalogue_technical_details({}, options)}>{details}</NativeDisclosure>
            ) : (
              details
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
