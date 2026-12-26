import { Copy, ArrowDown, ArrowUp, GitBranch, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { documentVersion, type DocumentSnapshot } from '@rezics/document';
import type { EditorExtensionControls, EditorExtensionTools } from '@rezics/editor';
import {
  choiceBlock,
  choiceLimits,
  isChoice,
  readChoice,
  type Choice,
  type ChoiceOption,
  type Outcome,
} from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { choiceAnchors, choiceValue, newChoice, newOption } from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';
import { ChapterDestination, label, useChoiceDestinations, type chapterDestinations } from './narrata-destination';
import { RuleVocabulary, OptionRules } from './narrata-rules';
import { authorCopy } from './narrata-author-copy';
import type { DraftSource } from './narrata-draft';
import type { HostedOwnerViewer } from './hosted-contract';
import { independentChoice } from './narrata-translation';
import { TryChoice } from './narrata-trial-entry';
import { NewDestination } from './narrata-new-destination';

export type ChoiceHost = {
  occurrenceId?: string | undefined;
  viewer?: HostedOwnerViewer | undefined;
  csrfToken?: string | undefined;
  acceptAppend?: (expected: string, next: string) => boolean;
  documentId?: () => string | undefined;
  draft?: () => DraftSource;
  source: ReturnType<typeof chapterDestinations>;
  locale: Locale;
  language: string;
  current: () => boolean;
  body: () => DocumentSnapshot | null;
};

type Target =
  | { kind: 'edit'; controls: EditorExtensionControls; markerId: string; initial: Choice }
  | { kind: 'insert'; tools: EditorExtensionTools };

function changeOutcome(current: Outcome, kind: Outcome['kind']): Outcome {
  if (kind === 'goto' || kind === 'call') {
    return { kind, occurrenceId: 'occurrenceId' in current ? current.occurrenceId : '' };
  }
  return { kind };
}

function ChoiceDialog({
  host,
  target,
  close,
  focus,
}: {
  host: ChoiceHost;
  target: Target;
  close: (copyId?: string) => void;
  focus: () => HTMLElement | false;
}) {
  const { locale, language, source, current } = host;
  const copy = choiceCopy[locale];
  const id = useId();
  const [insert] = useState(() =>
    target.kind === 'insert' ? target.tools.prepareInsertion({ rootCaret: true }) : null,
  );
  const [placement] = useState(() => {
    if (target.kind === 'insert') return null;
    const snapshot = target.controls.snapshot();
    return snapshot && choiceAnchors(snapshot, target.markerId);
  });
  const [after, setAfter] = useState(placement?.after ?? '');
  const [choice, setChoice] = useState(() => (target.kind === 'edit' ? target.initial : newChoice()));
  const [error, setError] = useState<string>();
  const [adding, add] = useState<{ option: string; existing: boolean }>();
  const [added, announce] = useState<string>();
  const [writing, busy] = useState(false);
  const words = authorCopy[locale];
  const options = choice.options;
  const multiple = (choice.max ?? 1) > 1;
  const branching = options.some((option) => option.outcome.kind !== 'continue');
  const destinations = useChoiceDestinations(
    source,
    options.some(({ outcome }) => 'occurrenceId' in outcome),
    current,
  );
  const message = useRef<HTMLParagraphElement>(null);
  const selectLabel = (optionId: string) => {
    requestAnimationFrame(() => document.getElementById(id + optionId)?.focus());
  };

  function setOptions(next: ChoiceOption[]) {
    setError(undefined);
    setChoice({
      ...choice,
      options: next,
      ...(multiple ? { min: Math.min(choice.min ?? 1, next.length), max: Math.min(choice.max!, next.length) } : {}),
    });
  }

  function fail(text: string) {
    setError(text);
    requestAnimationFrame(() => message.current?.focus());
  }

  function apply(duplicate = false) {
    if (adding || writing) return;
    const body = host.body();
    if (!current() || !body) return fail(copy.changed);
    const next = choiceValue(choice);
    for (const option of next.options) {
      const { outcome } = option;
      if (!('occurrenceId' in outcome) || destinations.chapters.some((c) => c.id === outcome.occurrenceId)) continue;
      const original = target.kind === 'edit' && target.initial.options.find((item) => item.id === option.id)?.outcome;
      if (
        !original ||
        !('occurrenceId' in original) ||
        original.occurrenceId !== outcome.occurrenceId ||
        !(destinations.more || destinations.failed || destinations.pending)
      ) {
        const detail = document.getElementById(id + option.id + '-outcome');
        detail?.setAttribute('open', '');
        setError(copy.missing);
        requestAnimationFrame(() =>
          (
            detail?.querySelector<HTMLElement>('[role="combobox"]:enabled') ?? detail?.querySelector('summary')
          )?.focus(),
        );
        return;
      }
    }
    if (!isChoice(next)) return fail(copy.invalid);
    const fallback = next.options.map((option) => option.label).join(' / ');
    if (target.kind === 'insert') {
      if ((body.doc.content ?? []).filter(readChoice).length >= choiceLimits.points) return fail(copy.limit);
      if (
        !insert?.({
          version: documentVersion,
          profile: 'blocks',
          doc: { type: 'doc', content: [choiceBlock(crypto.randomUUID(), next, fallback)] },
        })
      )
        return fail(copy.changed);
    } else if (duplicate) {
      if ((body.doc.content ?? []).filter(readChoice).length >= choiceLimits.points) return fail(copy.limit);
      const copyId = target.controls.duplicate(independentChoice(next), fallback);
      if (!copyId) return fail(copy.changed);
      return close(copyId);
    } else if (!target.controls.update(next, fallback, after === placement?.after ? undefined : after || null)) {
      return fail(copy.changed);
    }
    close();
  }

  const remove = () => {
    if (target.kind !== 'edit' || !current() || !host.body() || !target.controls.remove()) return fail(copy.changed);
    close();
  };
  return (
    <ResponsiveDialog
      open
      title={target.kind === 'edit' ? copy.edit : copy.insert}
      description={target.kind === 'insert' && !insert ? copy.caret : copy.help}
      closeLabel={m.editor_cancel({}, { locale })}
      className="sm:max-w-2xl"
      finalFocus={focus}
      onOpenChange={(open) => {
        if (!open && !writing) close();
      }}
    >
      {target.kind === 'insert' && !insert ? null : (
        <RuleVocabulary host={host}>
          <form
            className="grid min-w-0 gap-2 text-sm [&_:is(input,textarea,select,summary,button)]:scroll-mb-24"
            data-private-writing
            inert={writing}
            aria-busy={writing}
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              apply();
            }}
            onInvalidCapture={(event) => {
              const field = event.target as HTMLElement;
              let parent = field.closest('details');
              while (parent) {
                parent.open = true;
                parent = parent.parentElement?.closest('details') ?? null;
              }
              requestAnimationFrame(() => {
                if (document.activeElement === field) field.scrollIntoView({ block: 'center' });
              });
            }}
          >
            {options.map((option, index) => {
              const update = (patch: Partial<ChoiceOption>) =>
                setOptions(options.map((item) => (item === option ? { ...option, ...patch } : item)));
              const move = (direction: -1 | 1) => {
                const next = [...options];
                next.splice(index, 1);
                next.splice(index + direction, 0, option);
                setOptions(next);
                selectLabel(option.id);
              };
              const { outcome } = option;
              const destination =
                'occurrenceId' in outcome &&
                destinations.chapters.find((chapter) => chapter.id === outcome.occurrenceId);
              return (
                <fieldset data-option-row={option.id} key={option.id} className="grid min-w-0 border-b pb-1">
                  <legend className="sr-only">
                    {copy.option} {index + 1}
                  </legend>
                  <div className="flex min-w-0 items-center gap-1">
                    <label htmlFor={id + option.id} className="me-1 tabular-nums">
                      <span className="sr-only">{copy.option} </span>
                      {index + 1}
                    </label>
                    <Textarea
                      rows={1}
                      className="max-h-28 min-h-9 min-w-0 py-2 pointer-coarse:min-h-11"
                      required
                      id={id + option.id}
                      lang={language}
                      placeholder={copy.label}
                      maxLength={choiceLimits.label}
                      value={option.label}
                      onChange={(event) => update({ label: event.target.value })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={m.editor_preferences_move_up({}, { locale })}
                      disabled={!index}
                      onClick={() => move(-1)}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={m.editor_preferences_move_down({}, { locale })}
                      disabled={index === options.length - 1}
                      onClick={() => move(1)}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="ui-touch-target"
                      aria-label={copy.removeOption}
                      disabled={options.length === 1 || adding?.option === option.id}
                      onClick={() => {
                        setOptions(options.filter((item) => item !== option));
                        selectLabel((options[index + 1] ?? options[index - 1])!.id);
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  <NativeDisclosure
                    id={id + option.id + '-outcome'}
                    label={
                      <span className="min-w-0 text-start wrap-anywhere">
                        {copy[outcome.kind]}
                        {destination ? (
                          <span className="font-normal text-muted-foreground"> · {label(destination)}</span>
                        ) : null}
                        {'occurrenceId' in outcome && !destination && !destinations.pending ? (
                          <span className="text-muted-foreground">
                            {' '}
                            ·{' '}
                            {outcome.occurrenceId
                              ? destinations.failed
                                ? copy.failed
                                : destinations.more
                                  ? copy.unknown
                                  : copy.missing
                              : copy.destination}
                          </span>
                        ) : null}
                      </span>
                    }
                  >
                    <div className="grid min-w-0 gap-2">
                      <label className="grid gap-1">
                        {copy.outcome}
                        <NativeSelect
                          data-outcome
                          aria-label={copy.outcome}
                          className="w-full min-w-0"
                          value={outcome.kind}
                          disabled={multiple || adding?.option === option.id}
                          onChange={(event) =>
                            update({ outcome: changeOutcome(outcome, event.target.value as Outcome['kind']) })
                          }
                        >
                          {(['continue', 'goto', 'call', 'return', 'end'] as const).map((kind) => (
                            <NativeSelectOption key={kind} value={kind}>
                              {copy[kind]}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </label>
                      {'occurrenceId' in outcome ? (
                        <>
                          <ChapterDestination
                            key={added}
                            locale={locale}
                            destinations={destinations}
                            value={outcome.occurrenceId}
                            onChange={(occurrenceId) => update({ outcome: { ...outcome, occurrenceId } })}
                          />
                          {added && added === outcome.occurrenceId ? <p role="status">{words.created}</p> : null}
                          {adding?.option === option.id ? (
                            <NewDestination
                              host={host}
                              pending={writing}
                              busy={busy}
                              existing={adding.existing}
                              cancel={() => add(undefined)}
                              added={(receipt) => {
                                source.append(receipt);
                                update({ outcome: { ...outcome, occurrenceId: receipt.occurrenceId } });
                                announce(receipt.occurrenceId);
                                add(undefined);
                                requestAnimationFrame(() =>
                                  document
                                    .getElementById(id + option.id + '-outcome')
                                    ?.querySelector<HTMLElement>('[data-option-target]')
                                    ?.focus(),
                                );
                              }}
                            />
                          ) : !adding && host.viewer && host.csrfToken && 'native' in source.outline ? (
                            <div className="flex flex-wrap items-center gap-x-4">
                              <Button
                                type="button"
                                className="ui-control-sm px-0"
                                variant="link"
                                size="sm"
                                onClick={() => add({ option: option.id, existing: false })}
                              >
                                <Plus aria-hidden />
                                {words.create}
                              </Button>
                              <Button
                                type="button"
                                className="ui-control-sm px-0"
                                variant="link"
                                size="sm"
                                onClick={() => add({ option: option.id, existing: true })}
                              >
                                {words.draft}
                              </Button>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                      <OptionRules option={option} update={update} />
                    </div>
                  </NativeDisclosure>
                </fieldset>
              );
            })}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control-sm"
                disabled={options.length >= choiceLimits.options}
                onClick={() => {
                  const option = newOption();
                  setOptions([...options, option]);
                  selectLabel(option.id);
                }}
              >
                <Plus aria-hidden />
                {copy.addOption}
              </Button>
              {options.length > 1 ? (
                <label className="ui-touch-target flex items-center gap-2">
                  <Checkbox
                    disabled={branching}
                    checked={multiple}
                    onCheckedChange={(value) => setChoice({ ...choice, min: 1, max: value ? options.length : 1 })}
                  />
                  {copy.multiple}
                </label>
              ) : null}
            </div>
            {multiple || (options.length > 1 && branching) ? (
              <p className="text-muted-foreground">{copy.range}</p>
            ) : null}
            {multiple ? (
              <div className="grid grid-cols-2 gap-3">
                {(['min', 'max'] as const).map((field) => (
                  <label key={field} className="grid min-w-0 gap-1">
                    {copy[field]}
                    <NativeSelect
                      className="w-full"
                      value={choice[field] ?? 1}
                      onChange={(event) => setChoice({ ...choice, [field]: Number(event.target.value) })}
                    >
                      {options.map((option, index) => (
                        <NativeSelectOption
                          key={option.id}
                          value={index + 1}
                          disabled={
                            field === 'max' ? index + 1 < Math.max(choice.min ?? 1, 2) : index + 1 > choice.max!
                          }
                        >
                          {index + 1}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </label>
                ))}
              </div>
            ) : null}
            {placement ? (
              <label className="grid min-w-0 gap-1">
                {copy.after}
                <NativeSelect
                  className="w-full min-w-0"
                  value={after}
                  onChange={(event) => setAfter(event.target.value)}
                >
                  <NativeSelectOption value="">{copy.start}</NativeSelectOption>
                  {placement.anchors.map((anchor) => (
                    <NativeSelectOption key={anchor.id} value={anchor.id}>
                      {anchor.position}. {anchor.text}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
            ) : null}
            {!adding && target.kind === 'edit' ? <CopyControl locale={locale} duplicate={() => apply(true)} /> : null}
            {!adding ? (
              <div className="sticky -bottom-4 z-10 -mb-4 grid min-w-0 gap-2 border-t bg-background pt-2 pb-4 sm:-bottom-6 sm:-mb-6 sm:pb-6">
                {error ? (
                  <p role="alert" tabIndex={-1} ref={message} className="text-destructive">
                    {error}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {target.kind === 'edit' ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control me-auto text-destructive"
                      onClick={remove}
                    >
                      <Trash2 aria-hidden />
                      {copy.remove}
                    </Button>
                  ) : null}
                  <Button type="submit" className="ui-control">
                    {m.editor_apply({}, { locale })}
                  </Button>
                </div>
              </div>
            ) : null}
          </form>
        </RuleVocabulary>
      )}
    </ResponsiveDialog>
  );
}

export function CopyControl({ locale, duplicate }: { locale: Locale; duplicate: () => void }) {
  const copy = authorCopy[locale];
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        onClick={(event) => {
          if (event.currentTarget.form?.reportValidity()) duplicate();
        }}
      >
        <Copy aria-hidden />
        {copy.duplicate}
      </Button>
      <span className="text-xs text-muted-foreground">{copy.copyHelp}</span>
    </div>
  );
}

export function ChoiceInsert({ host, tools }: { host: ChoiceHost; tools: EditorExtensionTools }) {
  const [open, setOpen] = useState(false);
  const copy = choiceCopy[host.locale];
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ui-control-sm"
        aria-haspopup="dialog"
        title={copy.insert + ' · /choice'}
        onClick={() => setOpen(true)}
      >
        <GitBranch aria-hidden />
        {copy.title}
      </Button>
      {open || tools.shortcut === '/choice' ? (
        <ChoiceDialog
          key={tools.request}
          target={{ kind: 'insert', tools }}
          host={host}
          focus={() => false}
          close={() => {
            setOpen(false);
            tools.dismiss();
          }}
        />
      ) : null}
    </>
  );
}

export function ChoiceInChapter({
  host,
  choice,
  controls,
  markerId,
}: {
  host: ChoiceHost;
  choice: Choice;
  controls: EditorExtensionControls;
  markerId: string;
}) {
  const [editor, setEditor] = useState<HTMLElement | null>(null);
  const focus = () =>
    editor?.querySelector<HTMLButtonElement>(`[data-block-id="${CSS.escape(markerId)}"] [data-choice-edit]`) ??
    editor ??
    false;
  const copy = choiceCopy[host.locale];
  return (
    <div className="min-w-0 border-s-2 border-foreground/30 ps-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="inline-flex items-center gap-2 font-medium">
          <GitBranch aria-hidden className="size-4" />
          {copy.title}
          {(choice.max ?? 1) > 1 ? ' · ' + (choice.min ?? 1) + '–' + choice.max : null}
        </span>
        {controls.editable ? (
          <div className="flex flex-wrap gap-1">
            <TryChoice markerId={markerId} />
            <Button
              type="button"
              data-choice-edit
              size="sm"
              variant="ghost"
              className="ui-control-sm"
              aria-haspopup="dialog"
              onClick={(event) => setEditor(event.currentTarget.closest<HTMLElement>('[contenteditable="true"]'))}
            >
              <Pencil aria-hidden />
              {copy.edit}
            </Button>
          </div>
        ) : null}
      </div>
      <div className="grid gap-1 py-1">
        {choice.options.map(({ id, label, outcome }) => (
          <div key={id} className="grid gap-x-2 wrap-anywhere sm:flex sm:items-baseline sm:justify-between">
            <span lang={host.language}>{label}</span>
            <span className="text-xs text-muted-foreground">{copy[outcome.kind]}</span>
          </div>
        ))}
      </div>
      {editor && controls.editable ? (
        <ChoiceDialog
          host={host}
          target={{ kind: 'edit', controls, markerId, initial: choice }}
          close={(copyId) => {
            setEditor(null);
            if (copyId) {
              requestAnimationFrame(() =>
                editor
                  .querySelector<HTMLButtonElement>(`[data-block-id="${CSS.escape(copyId)}"] [data-choice-edit]`)
                  ?.focus(),
              );
              return;
            }
            // Moving the choice can replace its node view and its original trigger.
            requestAnimationFrame(() => {
              if (
                !host.current() ||
                !editor.isConnected ||
                editor.ownerDocument.activeElement !== editor.ownerDocument.body
              )
                return;
              const target = focus();
              if (target) target.focus();
            });
          }}
          focus={focus}
        />
      ) : null}
    </div>
  );
}
