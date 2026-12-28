import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { PassageNavigation } from './passage-navigation.tsx';
import { Check, ChevronDown } from 'lucide-react';
import { location, PassageView } from './comparison-text.tsx';
import { WholeText } from './whole-text.tsx';
import { reviewedDraft, type Choice, type ReviewedDraft } from './reviewed-draft.ts';
import type { Progress, Review } from './comparison-return.tsx';
import { comparisonLimit, type ManuscriptChange } from './manuscript-changes.ts';

type Result = ManuscriptChange[] | 'unavailable' | 'limited' | 'timeout' | 'failed';

function useChanges(edits: string, external: string | null, saved?: string, previous?: ManuscriptChange[]) {
  const [result, setResult] = useState<Result | undefined>(previous);
  useEffect(() => {
    if (previous) return;
    if (external === null) return setResult('unavailable');
    if (edits === external) return setResult([]);
    if (Math.max(edits.length, external.length) > comparisonLimit) return setResult('limited');

    let worker: Worker | undefined;
    const timer = setTimeout(() => finish('timeout'), 4000);
    function finish(value: Result) {
      clearTimeout(timer);
      worker?.terminate();
      setResult(value);
    }
    try {
      worker = new Worker(new URL('./comparison.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<ManuscriptChange[] | null>) => finish(data ?? 'limited');
      worker.onerror = worker.onmessageerror = () => finish('failed');
      worker.postMessage({
        edits,
        external,
        saved: saved !== undefined && saved.length <= comparisonLimit ? saved : undefined,
      });
    } catch {
      finish('failed');
    }
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [edits, external, saved, previous]);
  return result;
}

function status(result: Result | undefined, label: string) {
  switch (result) {
    case undefined:
      return 'Finding changes…';
    case 'limited':
      return 'This comparison is too large for change navigation. Read both full versions below.';
    case 'timeout':
      return 'Finding changes took too long. Read both full versions below.';
    case 'failed':
      return 'Couldn’t locate changes. Read both full versions below.';
    case 'unavailable':
      return `The ${label.toLowerCase()} couldn’t be read as Markdown. You can still save your edits separately.`;
    default:
      return result.length ? 'Full text of both versions' : 'The two versions have identical text.';
  }
}

function changeLabel(change: ManuscriptChange, inspecting: boolean) {
  if (change.changed)
    return { mine: 'Changed in draft', disk: 'Changed on disk', both: 'Both changed' }[change.changed];
  if (!change.edits.count) return inspecting ? 'Removed from draft' : 'Insertion';
  if (!change.external.count) return inspecting ? 'Added to draft' : 'Deletion';
  return inspecting ? 'Revised in draft' : 'Replacement';
}

type ComparisonProps = {
  name: string;
  onCancel: () => void;
  onSource: (line: number, progress?: Progress) => void;
} & (
  | {
      comparison: Review;
      onSave: () => void;
      onApply: (draft: ReviewedDraft, signal: AbortSignal) => Promise<'applied' | 'invalid' | 'stale'>;
    }
  | {
      comparison?: never;
      edits: string;
      earlier: { name: string; source: string };
      onSave?: never;
      onApply?: never;
    }
);

export function ComparisonDialog(props: ComparisonProps) {
  const { name, comparison, onCancel, onSource, onSave, onApply } = props;
  const inspecting = 'earlier' in props;
  const edits = inspecting ? props.edits : props.comparison.edits;
  const saved = comparison?.saved;
  const progress = comparison?.progress;
  const recoveryName = comparison?.conflict.recoveryName;
  const cancel = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const jumping = useRef(false);
  const missing = comparison?.conflict.externalSource === null && !recoveryName;
  const external = inspecting
    ? props.earlier.source
    : missing
      ? props.comparison.saved
      : props.comparison.conflict.externalSource;
  const draftLabel = inspecting ? 'Open draft' : 'Your edits';
  const label = inspecting ? 'Earlier file' : recoveryName ? 'Recovery copy' : missing ? 'Last saved' : 'File on disk';
  const draftName = inspecting ? name : undefined;
  const earlierName = inspecting ? props.earlier.name : undefined;
  const result = useChanges(edits, external, missing || recoveryName ? undefined : saved, progress?.changes);
  const [position, setPosition] = useState(progress?.position ?? 0);
  const [whole, setWhole] = useState(false);
  const [choices, setChoices] = useState(() => progress?.choices ?? new Map<number, Choice>());
  const [draft, setDraft] = useState<ReviewedDraft>();
  const [issue, setIssue] = useState<'invalid' | 'stale' | 'failed'>();
  const [checking, setChecking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const review = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const changes = Array.isArray(result) ? result : [];
  const change = changes[position];
  const selected = !draft && !whole && change;
  const decision = draft?.decisions[position];
  const interactive = comparison && change && !recoveryName && !missing;
  const complete = choices.size === changes.length;
  const choice = choices.get(position);
  const blocked = issue === 'invalid' || issue === 'stale';
  useLayoutEffect(() => {
    if (blocked || checking) cancel.current?.focus();
    else if (draft) back.current?.focus();
    else if (choices.size) review.current?.focus();
  }, [draft, blocked, checking]);

  function dismiss() {
    jumping.current = false;
    if (pending.current) {
      pending.current.abort();
      pending.current = null;
      setChecking(false);
      return;
    }
    onCancel();
  }

  async function apply() {
    if (!draft || pending.current || !onApply) return;
    const check = new AbortController();
    pending.current = check;
    setIssue(undefined);
    setChecking(true);
    jumping.current = true;
    const result = await onApply(draft, check.signal).catch(() => 'failed' as const);
    if (check.signal.aborted || result === 'applied') return;
    jumping.current = false;
    pending.current = null;
    setChecking(false);
    setIssue(result);
  }

  const separate = new Map<number, Choice>();
  changes.forEach(({ changed }, index) => {
    if (changed && changed !== 'both' && !choices.has(index)) separate.set(index, changed);
  });

  function chooseSeparate() {
    const next = new Map([...choices, ...separate]);
    setChoices(next);
    const remaining = changes.findIndex((_, index) => !next.has(index));
    if (remaining >= 0) {
      setPosition(remaining);
      keep.current?.focus();
    } else review.current?.focus();
  }

  function option(value: Choice, label: string) {
    return (
      <Button
        ref={value === 'mine' ? keep : undefined}
        className="ui-control-sm min-w-26"
        size="sm"
        variant={choice === value ? 'secondary' : 'outline'}
        aria-pressed={choice === value}
        onClick={() => setChoices(new Map(choices).set(position, value))}
      >
        {choice === value && <Check aria-hidden />}
        {label}
      </Button>
    );
  }

  function move(by: number) {
    setPosition((current) => Math.max(0, Math.min(changes.length - 1, current + by)));
  }

  function navigate(event: KeyboardEvent) {
    if (
      (!selected && !draft) ||
      !event.currentTarget.contains(event.target as Node) ||
      blocked ||
      checking ||
      event.nativeEvent.isComposing ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    if (event.key === 'ArrowRight') move(1);
    else if (event.key === 'ArrowLeft') move(-1);
    else return;
    event.preventDefault();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <DialogContent
        className="comparison-dialog flex h-[min(40rem,calc(100dvh-1rem))] max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-2 overflow-y-auto p-4 sm:max-w-[min(68rem,calc(100%-2rem))] sm:gap-4 sm:p-6"
        showCloseButton={false}
        initialFocus={progress ? heading : cancel}
        finalFocus={() => !inspecting && !jumping.current}
        onKeyDown={navigate}
      >
        {draft && decision ? (
          <>
            <DialogTitle className="truncate">
              Review draft · <bdi title={name}>{name}</bdi>
            </DialogTitle>
            <p role="status">
              {checking
                ? 'Checking the file on disk… Cancel the check to stay in review with your choices.'
                : draft.revisions.length
                  ? 'Apply to Source, then save a separate copy. You can undo the edit. The file on disk stays untouched.'
                  : 'Your choices keep the draft as it is. Return to Source to save a separate copy.'}
            </p>
            {!blocked && (
              <PassageNavigation
                previous="Previous choice"
                next="Next choice"
                arrowKeys
                onPrevious={position && !checking ? () => move(-1) : undefined}
                onNext={position + 1 < changes.length && !checking ? () => move(1) : undefined}
              >
                <strong className="text-sm text-foreground">
                  {{ mine: 'Your edits', disk: 'File on disk', both: 'Both · your edits first' }[decision.choice]}
                </strong>{' '}
                · {position + 1} of {changes.length}
              </PassageNavigation>
            )}
            <div className="comparison" data-result>
              <WholeText
                key={position}
                label="Draft after applying"
                source={draft.text}
                selection={decision}
                revealOnResize
              />
            </div>
            {issue && (
              <p role="alert" className="text-destructive">
                {issue === 'stale'
                  ? 'The file or draft changed again. Nothing applied. Close to check the latest version.'
                  : issue === 'invalid'
                    ? 'Couldn’t apply this result exactly. Your draft is still open. Save a copy to combine the changes manually.'
                    : 'Couldn’t check the file. Your draft is unchanged. Check file access and try again.'}
              </p>
            )}
            <DialogFooter className="flex-row flex-wrap justify-end gap-1 border-t pt-2 max-[27rem]:[&>button]:px-1.5 sm:gap-2 sm:pt-4">
              {!blocked && (
                <Button
                  ref={back}
                  className="ui-control-sm me-auto"
                  variant="ghost"
                  size="sm"
                  disabled={checking}
                  onClick={() => {
                    setDraft(undefined);
                    setIssue(undefined);
                  }}
                >
                  <span>
                    Back<span className="max-[27rem]:sr-only"> to changes</span>
                  </span>
                </Button>
              )}
              <Button ref={cancel} className="ui-control-sm" variant="outline" size="sm" onClick={dismiss}>
                {blocked ? 'Close' : checking ? 'Cancel check' : 'Discard choices'}
              </Button>
              {!blocked && (
                <Button className="ui-control-sm" size="sm" disabled={checking} onClick={apply}>
                  {checking ? 'Checking…' : draft.revisions.length ? 'Apply to Draft' : 'Keep draft'}
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <DialogTitle ref={heading} tabIndex={-1} className="leading-tight font-semibold outline-none">
                {inspecting ? 'Compare manuscripts' : 'Compare file versions'}
              </DialogTitle>
              {change && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="ui-control-sm min-[34rem]:order-last"
                  onClick={() => setWhole(!whole)}
                >
                  {whole ? 'Show changes' : 'Full text'}
                </Button>
              )}
              {selected && (
                <div className="order-last basis-full min-[34rem]:order-none min-[34rem]:flex-1">
                  <PassageNavigation
                    previous="Previous change"
                    next="Next change"
                    arrowKeys
                    onPrevious={position ? () => move(-1) : undefined}
                    onNext={position + 1 < changes.length ? () => move(1) : undefined}
                  >
                    <strong className="text-sm text-foreground">{changeLabel(selected, inspecting)}</strong> ·{' '}
                    {position + 1} of {changes.length}
                    <span className="sr-only">
                      . {draftLabel}, {location(selected.edits, edits.length)}. {label},{' '}
                      {location(selected.external, external!.length)}.
                    </span>
                  </PassageNavigation>
                </div>
              )}
            </div>
            {comparison?.restarted && (
              <p role="status" className="text-sm">
                {
                  { draft: 'Your draft changed.', disk: 'The file changed again.', both: 'Both versions changed.' }[
                    comparison.restarted
                  ]
                }{' '}
                Started a new comparison.
              </p>
            )}
            {missing && (
              <p role="status" className="text-muted-foreground">
                Can’t read the file on disk. Compare with the last saved text, then save your draft under a new name.
              </p>
            )}
            {interactive && selected && !selected.saved && (
              <p role="status" className="text-muted-foreground">
                Can’t align these changes with the last save. Choose each passage manually.
              </p>
            )}
            {recoveryName && (
              <p className="min-h-12 overflow-auto text-muted-foreground">
                Recovery copy beside your manuscript at <code>{recoveryName}</code>. The selected file may already
                contain the submitted text.
              </p>
            )}
            {!selected && (
              <p className={whole ? 'sr-only' : 'text-muted-foreground'} role="status">
                {status(result, label)}
              </p>
            )}
            {result !== undefined && (
              <div className="comparison">
                {selected && external !== null ? (
                  <>
                    <PassageView
                      label={draftLabel}
                      fileName={draftName}
                      source={edits}
                      action={interactive && option('mine', 'Keep mine')}
                      part={selected.edits}
                      other={external.slice(selected.external.from, selected.external.to)}
                    />
                    <PassageView
                      label={label}
                      fileName={earlierName}
                      source={external}
                      action={interactive && option('disk', 'Use disk')}
                      part={selected.external}
                      other={edits.slice(selected.edits.from, selected.edits.to)}
                    />
                  </>
                ) : (
                  <>
                    <WholeText label={draftLabel} fileName={draftName} source={edits} />
                    <WholeText label={label} fileName={earlierName} source={external} />
                  </>
                )}
              </div>
            )}
            {selected && interactive && (
              <div className="flex flex-wrap items-center justify-between gap-1">
                {saved !== undefined && selected.changed === 'both' && selected.saved && (
                  <Popover key={position}>
                    <PopoverTrigger render={<Button className="ui-control-sm" variant="ghost" size="sm" />}>
                      Last saved · {location(selected.saved, saved.length)}
                      <ChevronDown aria-hidden />
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      side="top"
                      aria-label="Last saved"
                      className="w-[min(32rem,calc(100vw-2rem))] max-h-[min(40dvh,var(--available-height))] overflow-auto overscroll-contain"
                    >
                      <pre className="wrap-anywhere whitespace-pre-wrap">
                        {selected.saved.count
                          ? saved.slice(selected.saved.from, selected.saved.to).replace(/\r(?!\n)/g, '\n')
                          : 'No text here'}
                      </pre>
                    </PopoverContent>
                  </Popover>
                )}
                <p role="status" className="text-sm font-medium tabular-nums">
                  {choices.size} of {changes.length} chosen
                  {choice === 'both' && ' · Your edits first'}
                </p>
                {separate.size > 0 && changes.length > 1 && (
                  <Button
                    className="ui-control-sm"
                    variant="secondary"
                    size="sm"
                    title="Choose the changed side for each unanswered passage that changed on one side only"
                    onClick={chooseSeparate}
                  >
                    Keep {separate.size} separate {separate.size === 1 ? 'edit' : 'edits'}
                  </Button>
                )}
                {selected.edits.count > 0 && selected.external.count > 0 && option('both', 'Keep both')}
              </div>
            )}
            <DialogFooter className="flex-row flex-wrap justify-end gap-1 border-t pt-2 max-[27rem]:[&>button]:px-1.5 sm:gap-2 sm:pt-4">
              {selected && (
                <Button
                  className="ui-control-sm me-auto"
                  variant={inspecting ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => {
                    jumping.current = true;
                    onSource(selected.edits.line, interactive ? { changes, position, choices } : undefined);
                  }}
                >
                  {inspecting ? 'Go to draft' : 'Go to Source'}
                </Button>
              )}
              <Button ref={cancel} className="ui-control-sm" variant="outline" size="sm" onClick={dismiss}>
                {inspecting ? 'Close' : choices.size ? 'Discard choices' : 'Cancel'}
              </Button>
              {onSave &&
                result !== undefined &&
                (interactive ? (
                  selected && (
                    <Button
                      ref={review}
                      className="ui-control-sm aria-disabled:pointer-events-none aria-disabled:opacity-50"
                      size="sm"
                      disabled={!complete && !choice}
                      focusableWhenDisabled
                      onClick={() => {
                        if (complete) setDraft(reviewedDraft(edits, external!, changes, choices));
                        else {
                          const next = changes.findIndex((_, index) => index > position && !choices.has(index));
                          setPosition(next < 0 ? changes.findIndex((_, index) => !choices.has(index)) : next);
                        }
                      }}
                    >
                      {complete ? 'Review draft' : 'Next choice'}
                    </Button>
                  )
                ) : (
                  <Button className="ui-control-sm" size="sm" onClick={onSave}>
                    Save a Copy…
                  </Button>
                ))}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
