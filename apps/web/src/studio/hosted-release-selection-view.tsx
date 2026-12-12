import { useRef } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { hostedTargetId, type HostedOutlineWindowPage } from './hosted-contract';
import { comparisonCopy } from './hosted-release-comparison-copy';
import { hostedOwnerBookHref } from './hosted-inventory';
import type { HostedReleasePreparationVisit, ReleaseState } from './hosted-release-preparation';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

const control = 'h-auto min-h-7 max-w-full whitespace-normal text-start';
const valueStyle = 'min-w-0 break-all font-mono text-sm';

function firstDestinationIssue(items: HostedOutlineWindowPage['items']) {
  const seen = new Map<string, number>();
  for (const [index, item] of items.entries()) {
    const first = seen.get(item.occurrenceId);
    if (first !== undefined) return { kind: 'duplicate', index: first, occurrenceId: item.occurrenceId } as const;
    seen.set(item.occurrenceId, index);
    if (item.kind === 'chapter' && item.availability === 'unavailable')
      return { kind: 'unavailable', index, occurrenceId: item.occurrenceId } as const;
  }
  return null;
}

export function HostedReleaseSelectionView({
  visit,
  state,
  locale,
}: {
  visit: HostedReleasePreparationVisit;
  state: Extract<ReleaseState, { kind: 'active' }>;
  locale: Locale;
}) {
  const copy = releaseSelectionCopy[locale];
  const { progress, selection, pending } = state;
  const issueRow = useRef<HTMLLIElement>(null);
  if (state.mode !== 'selection' || !progress) return null;
  const editable = state.phase === 'selecting' && !state.busy;
  const choices = selection?.occurrenceIds ?? [];
  const outline = selection?.outline;
  // Each page proves only the placements and pinned destinations disclosed in that page.
  const issue = outline?.kind === 'ready' ? firstDestinationIssue(outline.page.items) : null;
  const parts = new Map<string, string>();
  if (outline?.kind === 'ready' && issue?.kind !== 'duplicate') {
    for (const item of outline.page.items) {
      if (item.kind === 'part' && item.availability === 'available') parts.set(item.occurrenceId, item.title);
    }
  }
  const format = (count: string | number) => new Intl.NumberFormat(locale).format(BigInt(count));
  const open = progress.stage.state === 'collecting';
  return (
    <section className="min-w-0 space-y-4" aria-label={copy.heading} aria-busy={state.busy}>
      <h2>{copy.heading}</h2>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{copy.inputCount}</dt>
        <dd className="break-all tabular-nums">{format(progress.stage.inputCount)}</dd>
        <dt>{copy.inputState}</dt>
        <dd>{open ? copy.collecting : copy.frozen}</dd>
      </dl>
      <p className="max-w-prose">{copy.languageScope}</p>
      {pending?.kind === 'append' ? (
        <div className="space-y-2 border-t border-border pt-4">
          <p>{copy.pending}</p>
          <dl>
            <dt>{copy.batch}</dt>
            <dd className={valueStyle}>{pending.body.batchId}</dd>
            <dt>{copy.unsent}</dt>
            <dd>{format(pending.body.occurrenceIds.length)}</dd>
          </dl>
        </div>
      ) : null}
      {outline ? (
        <section className="min-w-0 space-y-3" aria-label={copy.page} aria-busy={outline.kind === 'loading'}>
          <h3>{copy.page}</h3>
          {outline.kind === 'loading' ? <p role="status">{copy.loading}</p> : null}
          {outline.kind === 'failed' ? (
            <div className="space-y-3">
              <p role="alert">{copy.pageFailed}</p>
              <Button
                className={control}
                variant="outline"
                disabled={!editable}
                onClick={() => void visit.loadSelectionPage('retry')}
              >
                {copy.retryPage}
              </Button>
            </div>
          ) : null}
          {outline.kind === 'ready' ? (
            <>
              <p className="max-w-prose">{copy.help}</p>
              {progress.stage.inputCount !== '0' ? (
                <p className="studio-help max-w-prose">
                  {copy.choices} {copy.duplicates}
                </p>
              ) : null}
              {issue ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <p role="status">
                    {issue.kind === 'duplicate' ? copy.duplicateOccurrence : copy.destinationUnavailable}{' '}
                    <bdi className={valueStyle}>{issue.occurrenceId}</bdi>
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      className={control}
                      variant="outline"
                      type="button"
                      onClick={() => issueRow.current?.focus()}
                    >
                      {copy.showOutlineRow}
                    </Button>
                    <a
                      className="underline underline-offset-4"
                      href={localizeHref(`${hostedOwnerBookHref(state.owner.item, state.owner.viewer)}&points=1`, {
                        locale,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.openDraftOutline}
                    </a>
                  </div>
                </div>
              ) : null}
              <ul className="min-w-0 divide-y divide-border">
                {outline.page.items.map((item, index) => (
                  <li
                    key={`${item.occurrenceId}:${index}`}
                    ref={issue?.index === index ? issueRow : undefined}
                    tabIndex={issue?.index === index ? -1 : undefined}
                    className="min-w-0 py-2"
                  >
                    <label className="flex min-w-0 items-start gap-3">
                      <Checkbox
                        className="mt-0.5"
                        checked={choices.includes(item.occurrenceId)}
                        disabled={!editable || item.availability !== 'available'}
                        onCheckedChange={() => visit.choosePlacement(item.occurrenceId)}
                      />
                      <span className="min-w-0 space-y-1">
                        <span className="block break-words font-medium">
                          {item.availability === 'available' ? item.title : copy.unavailable}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {item.kind === 'part' ? copy.part : copy.chapter}
                        </span>
                        {item.parentId && item.availability === 'available' ? (
                          <span className="block break-words text-sm text-muted-foreground">
                            {copy.parent} · <bdi>{parts.get(item.parentId) ?? item.parentId}</bdi>
                          </span>
                        ) : null}
                        {item.kind === 'chapter' && item.availability === 'available' ? (
                          <span className="block text-sm text-muted-foreground">
                            {copy.defaultLanguage} ·{' '}
                            <bdi>{item.selectedLanguage ?? copy.unlabelledLanguage}</bdi>
                          </span>
                        ) : null}
                      </span>
                    </label>
                    {item.kind === 'chapter' && item.availability === 'available' ? (
                      <p className="ms-7 break-all text-sm text-muted-foreground">
                        {m.studio_book_pinned_version({ revision: item.target.revisionId }, { locale })}
                      </p>
                    ) : null}
                    <details className="studio-technical ms-7">
                      <NativeDisclosureSummary>
                        {m.catalogue_technical_details({}, { locale })}
                      </NativeDisclosureSummary>
                      <dl>
                        <dt>{m.studio_book_history_occurrence({}, { locale })}</dt>
                        <dd>{item.occurrenceId}</dd>
                        <dt>{copy.parent}</dt>
                        <dd>{item.parentId ?? copy.root}</dd>
                        {item.kind === 'chapter' && item.availability === 'available' ? (
                          <>
                            <dt>
                              {'documentId' in item.target
                                ? comparisonCopy[locale].documentId
                                : m.studio_revision_post({}, { locale })}
                            </dt>
                            <dd>
                              <bdi>{hostedTargetId(item.target)}</bdi>
                            </dd>
                          </>
                        ) : null}
                      </dl>
                    </details>
                  </li>
                ))}
              </ul>
              {choices.length && pending?.kind !== 'append' ? (
                <p className="tabular-nums">
                  {copy.unsent}: {format(choices.length)} · {copy.resolveChoices}
                </p>
              ) : null}
              <div className="flex flex-wrap items-start gap-3">
                <Button
                  className={control}
                  disabled={!editable || !choices.length}
                  onClick={() => void visit.appendSelection()}
                >
                  {copy.add}
                </Button>
                {outline.page.nextCursor !== null ? (
                  <Button
                    className={control}
                    variant="outline"
                    disabled={!editable || choices.length > 0}
                    onClick={() => void visit.loadSelectionPage('next')}
                  >
                    {copy.next}
                  </Button>
                ) : null}
                {outline.cursor !== null ? (
                  <Button
                    className={control}
                    variant="outline"
                    disabled={!editable || choices.length > 0}
                    onClick={() => void visit.loadSelectionPage('first')}
                  >
                    {copy.first}
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </section>
      ) : null}
      {open ? (
        <div className="space-y-3">
          <p className="max-w-prose">{progress.stage.inputCount === '0' ? copy.empty : copy.freezeHelp}</p>
          <Button
            className={control}
            disabled={!editable || progress.stage.inputCount === '0' || choices.length > 0}
            onClick={() => void visit.freezeSelection()}
          >
            {copy.freeze}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
