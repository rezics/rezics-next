import { VersionPages } from './version-pages';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';
import { RevisionReference } from './version-reference';
import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useEffect, useId, useRef, useState } from 'react';
import { canonicalLanguageKey, MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { hostedId } from './hosted-contract';
import { ExactVersionFacts } from './revisions';
import {
  readTranslationHandoff,
  type TranslationHandoffPage,
  type TranslationHandoffRequest,
} from './translation-handoff-actions';
import { translationHandoffCopy } from './translation-handoff-copy';

type Props = Readonly<{
  accountId: string;
  catalogueId: string;
  draftRevisionId: string;
  isCurrent: () => boolean;
  locale: Locale;
}>;
type Review = { navigation: VersionNavigation } & (
  | { kind: 'loading' | 'stale' | 'unavailable'; input: TranslationHandoffRequest }
  | { kind: 'ready'; input: TranslationHandoffRequest; page: TranslationHandoffPage }
);

export function TranslationHandoff(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details className="studio-technical" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <NativeDisclosureSummary>{translationHandoffCopy[props.locale].heading}</NativeDisclosureSummary>
      {open ? <Comparison {...props} /> : null}
    </details>
  );
}

function Comparison({ accountId, catalogueId, draftRevisionId, isCurrent, locale }: Props) {
  const id = useId();
  const request = useRef<AbortController | null>(null);
  const [handoffDraft, setHandoffDraft] = useState('');
  const [sourceInput, setSourceInput] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const copy = translationHandoffCopy[locale];
  const options = { locale };
  const handoffRevisionId = handoffDraft.trim();
  const sourceLanguage = canonicalLanguageKey(sourceInput.trim());
  const targetLanguage = canonicalLanguageKey(targetInput.trim());
  const loading = review?.kind === 'loading';

  useEffect(() => () => request.current?.abort(), []);

  async function load(
    input: TranslationHandoffRequest,
    navigation = initialVersionNavigation(),
    address: VersionAddress = { movement: 'first', cursor: null },
  ) {
    if (request.current || !isCurrent()) return;
    const pending = new AbortController();
    request.current = pending;
    const staged = { ...navigation, staged: address };
    setReview({ kind: 'loading', input, navigation: staged });
    try {
      const result = await readTranslationHandoff({ data: input, signal: pending.signal });
      if (!pending.signal.aborted && isCurrent())
        setReview({
          ...result,
          input,
          navigation: result.kind === 'ready' ? admitVersionAddress(navigation, address) : staged,
        });
    } catch {
      if (!pending.signal.aborted && isCurrent()) setReview({ kind: 'unavailable', input, navigation: staged });
    } finally {
      if (request.current === pending) request.current = null;
    }
  }

  function changePage(movement: VersionMovement | 'retry') {
    if (!review || (review.kind !== 'ready' && review.kind !== 'unavailable')) return;
    const address = versionAddress(
      review.navigation,
      movement,
      review.kind === 'ready' ? review.page.nextCursor : null,
    );
    if (address) void load({ ...review.input, cursor: address.cursor }, review.navigation, address);
  }

  const valid =
    v.is(hostedId, handoffRevisionId) &&
    handoffRevisionId !== draftRevisionId &&
    !!sourceLanguage &&
    !!targetLanguage &&
    sourceLanguage !== targetLanguage;
  if (!isCurrent()) return null;

  return (
    <div role="region" aria-label={copy.heading} tabIndex={-1} className="studio-stack min-w-0" aria-busy={loading}>
      <p className="studio-help">{copy.help}</p>
      <p className="studio-help break-all">
        {copy.current} <ResourceIdentifier label={copy.current} value={draftRevisionId} locale={locale} />
      </p>
      <form
        className="studio-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && sourceLanguage && targetLanguage)
            void load({
              accountId,
              catalogueId,
              draftRevisionId,
              handoffRevisionId,
              sourceLanguage,
              targetLanguage,
              cursor: null,
            });
        }}
      >
        <Field>
          <FieldLabel htmlFor={`${id}-history`}>{copy.baseline}</FieldLabel>
          <Input
            id={`${id}-history`}
            value={handoffDraft}
            maxLength={36}
            autoComplete="off"
            disabled={loading}
            onChange={(event) => {
              setHandoffDraft(event.target.value);
              setReview(null);
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-source`}>{copy.source}</FieldLabel>
          <Input
            id={`${id}-source`}
            value={sourceInput}
            maxLength={MAX_LANGUAGE_KEY_LENGTH}
            autoComplete="off"
            disabled={loading}
            onChange={(event) => {
              setSourceInput(event.target.value);
              setReview(null);
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-target`}>{copy.target}</FieldLabel>
          <Input
            id={`${id}-target`}
            value={targetInput}
            maxLength={MAX_LANGUAGE_KEY_LENGTH}
            autoComplete="off"
            disabled={loading}
            onChange={(event) => {
              setTargetInput(event.target.value);
              setReview(null);
            }}
          />
        </Field>
        <Button className="ui-control" type="submit" variant="outline" disabled={!valid || loading}>
          {copy.compare}
        </Button>
      </form>
      {loading ? <p role="status">{m.studio_draft_point_loading({}, options)}</p> : null}
      {review?.kind === 'stale' ? <p role="status">{copy.stale}</p> : null}
      {review?.kind === 'unavailable' ? (
        <div className="studio-stack">
          <p role="alert">{m.studio_draft_point_read_failed({}, options)}</p>
          <Button className="ui-control" type="button" variant="outline" onClick={() => changePage('retry')}>
            {m.studio_draft_point_retry_read({}, options)}
          </Button>
        </div>
      ) : null}
      {review?.kind === 'ready' ? (
        <div className="studio-stack">
          {review.page.items.length ? (
            <ol className="divide-y">
              {review.page.items.map((item) => (
                <li key={item.occurrenceId} className="studio-stack min-w-0 py-2">
                  <h3 className="break-words font-medium" lang={review.input.sourceLanguage} dir="auto">
                    {item.title}
                  </h3>
                  <p>{copy[item.status]}</p>
                  <p className="studio-help break-all">
                    <RevisionReference
                      message={m.studio_book_pinned_version}
                      value={item.source.revisionId}
                      locale={options.locale}
                    />
                  </p>
                  <ResourceDetails
                    label={m.studio_book_structure_version({}, options)}
                    locale={locale}
                    className="studio-technical"
                  >
                    <p>{copy.currentSource}</p>
                    <ExactVersionFacts exact={item.source} />
                    {item.previousSource ? (
                      <>
                        <p>{copy.previousSource}</p>
                        <ExactVersionFacts exact={item.previousSource} />
                      </>
                    ) : null}
                    {item.translation ? (
                      <>
                        <p>
                          <bdi>{review.input.targetLanguage}</bdi>
                        </p>
                        <ExactVersionFacts exact={item.translation} />
                      </>
                    ) : null}
                  </ResourceDetails>
                </li>
              ))}
            </ol>
          ) : (
            <p role="status">{copy.empty}</p>
          )}
          <VersionPages
            section={copy.heading}
            navigation={review.navigation}
            next={review.page.nextCursor}
            onMove={(movement, { trigger }) => {
              trigger.closest<HTMLElement>('[role=region]')?.focus({ preventScroll: true });
              changePage(movement);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
