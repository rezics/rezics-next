import type { ReadingSelection, ReadingSource } from '@rezics/client/reading-choice';
import { emptyReadingPlan, isReadingPlan, type ReadingPlan } from '@rezics/operations/reading-choice';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { DialogDescription } from '@rezics/ui/shadcn/dialog';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useRef, useState } from 'react';
import { HostedReviewGroup, usePaymentPending } from '../../ai/hosted-review';
import { getLocale } from '../../paraglide/runtime.js';
import { Interpret, TasteSuggestion } from './assistance';
import { choiceCopy } from './copy';
import { Criteria, filterSummary, Unresolved } from './criteria';
import type { ChoicePort, ChoiceStart } from './port';
import { PickResults } from './results';
import { SourcePicker } from './source';

function initialSource({ viewer, capabilities }: ChoicePort, start: ChoiceStart): ReadingSource | null {
  if (start !== 'catalogue') {
    if (!viewer || !capabilities.shelf || (start === 'next' && !capabilities.lists)) return null;
    return { kind: start };
  }
  if (capabilities.catalogue) return { kind: 'catalogue' };
  if (viewer && capabilities.shelf) return { kind: 'shelf' };
  if (viewer && capabilities.canContinue) return { kind: 'stalled' };
  return null;
}

type ChoiceProps = {
  port: ChoicePort;
  start?: ChoiceStart;
  draft?: string;
};

export function BookChoice(props: ChoiceProps) {
  return (
    <HostedReviewGroup>
      <Choice {...props} />
    </HostedReviewGroup>
  );
}

function Choice({ port, start = 'catalogue', draft = '' }: ChoiceProps) {
  const pending = usePaymentPending();
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const [source, setSource] = useState<ReadingSource | null>(() => initialSource(port, start));
  const [selection, select] = useState<ReadingSelection>();
  const [intent, write] = useState(draft);
  const request = intent.trim();
  const [reviewed, acknowledge] = useState('');
  const [plan, setPlan] = useState(emptyReadingPlan);
  const [edit, setEdit] = useState(false);
  const [assist, setAssist] = useState(false);
  const [opened, setOpened] = useState(false);
  const [includeLibrary, include] = useState(false);
  const [revision, refresh] = useState(0);
  const review = useRef<HTMLFieldSetElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const requestId = useId();
  const shelfId = useId();
  const summary = filterSummary(plan);
  const privatePreference = plan.owned !== 'any' || plan.purchased !== 'any' || plan.unread !== 'any';
  const enrich = !!source && ['catalogue', 'collection', 'series', 'editions', 'stalled'].includes(source.kind);
  const hasLibrary = !!port.viewer && port.capabilities.overlay;
  const valid = isReadingPlan(plan);
  const ready = !request || request === reviewed;

  function showReview(next: ReadingPlan, mode: 'personal' | 'hosted' | 'taste') {
    setPlan(next);
    refresh((x) => x + 1);
    if (mode !== 'taste') acknowledge(request);
    if (mode === 'personal') setAssist(false);
    setEdit(false);
    requestAnimationFrame(() => {
      if (!port.current()) return;
      review.current?.focus({ preventScroll: true });
      review.current?.scrollIntoView({ block: 'nearest' });
      if (mode !== 'hosted') submit.current?.scrollIntoView({ block: 'nearest' });
    });
  }

  return (
    <div className="min-w-0 text-sm leading-relaxed">
      <DialogDescription className="sr-only">{copy.review}</DialogDescription>
      <div hidden={!!selection}>
        <div className="grid min-w-0 gap-4">
          <div className="grid min-w-0 gap-1.5">
            <label className="font-medium" htmlFor={requestId}>
              {copy.request}
            </label>
            <Textarea
              id={requestId}
              autoComplete="off"
              className="min-h-16 max-h-36 resize-y"
              value={intent}
              readOnly={pending}
              maxLength={1000}
              placeholder={copy.example}
              onChange={(event) => {
                write(event.currentTarget.value);
                setAssist(false);
                setOpened(false);
                setEdit(false);
                acknowledge('');
              }}
            />
            {request && (
              <details
                open={assist}
                onToggle={(event) => {
                  setAssist(event.currentTarget.open);
                  if (event.currentTarget.open) setOpened(true);
                }}
              >
                <NativeDisclosureSummary className="ui-touch-target py-1.5 font-medium text-primary">
                  {copy.interpret}
                </NativeDisclosureSummary>
                {opened && (
                  <Interpret
                    key={request}
                    request={request}
                    draft={selection ? null : plan}
                    current={port.current}
                    review={showReview}
                  />
                )}
              </details>
            )}
          </div>
          <SourcePicker value={source} onChange={setSource} viewer={port.viewer} capabilities={port.capabilities} />
          {port.taste && (
            <TasteSuggestion
              load={port.taste}
              current={port.current}
              apply={({ moods, pace }) => {
                showReview({ ...plan, ...(moods.length && { moods }), ...(pace && { pace }) }, 'taste');
              }}
            />
          )}
          <fieldset disabled={pending} className="grid min-w-0 gap-2 border-y py-2" ref={review} tabIndex={-1}>
            <h3 className="font-medium" aria-label={copy.filters}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={edit}
                className="ui-touch-target h-auto w-full justify-between whitespace-normal py-2"
                onClick={() => {
                  setEdit(!edit);
                  if (edit) acknowledge(request);
                }}
              >
                <span aria-hidden>{copy.filters}</span>
                {edit ? copy.done : summary ? copy.edit : copy.manual}
              </Button>
            </h3>
            {summary && valid && (
              <p className="wrap-anywhere" aria-live="polite">
                {summary}
              </p>
            )}
            {plan.unresolved.length > 0 && <Unresolved plan={plan} change={setPlan} />}
            {edit && (
              <div inert={pending}>
                <Criteria key={revision} plan={plan} change={setPlan} />
              </div>
            )}
            {!valid && (
              <p role="alert" className="text-destructive">
                {copy.invalid}
              </p>
            )}
            {privatePreference && (
              <>
                {enrich && hasLibrary && (
                  <label htmlFor={shelfId} className="ui-touch-target flex cursor-pointer items-center gap-2">
                    <Checkbox id={shelfId} checked={includeLibrary} disabled={pending} onCheckedChange={include} />
                    {copy.checkShelf}
                  </label>
                )}
                <p className="text-muted-foreground">
                  {enrich && (!hasLibrary || !includeLibrary) ? copy.unknownPrivate : copy.privateHint}
                </p>
              </>
            )}
          </fieldset>
          {request && <p className="text-sm text-muted-foreground">{ready || edit ? copy.review : copy.promptHelp}</p>}
          <Button
            type="button"
            ref={submit}
            className="ui-control h-auto min-h-11 justify-self-stretch whitespace-normal sm:justify-self-end"
            disabled={pending || !source || !valid || (!ready && !edit)}
            onClick={() => {
              if (!source || (!ready && !edit) || !valid || !port.current()) return;
              if (edit) {
                acknowledge(request);
                setEdit(false);
              }
              select({
                source,
                language: locale,
                plan,
                ...(enrich && hasLibrary && privatePreference && includeLibrary && { includeLibrary: true }),
              });
            }}
          >
            {copy.find}
          </Button>
        </div>
      </div>
      {selection && (
        <PickResults
          selection={selection}
          intent={request || copy.preview}
          port={port}
          refine={(next) => {
            if (!port.current()) return;
            select(undefined);
            setPlan(next);
            refresh((value) => value + 1);
            setEdit(true);
            setAssist(false);
            requestAnimationFrame(() => {
              if (!port.current()) return;
              review.current?.focus({ preventScroll: true });
              review.current?.scrollIntoView({ block: 'start' });
            });
          }}
          edit={() => {
            select(undefined);
            requestAnimationFrame(() => submit.current?.focus());
          }}
        />
      )}
    </div>
  );
}
