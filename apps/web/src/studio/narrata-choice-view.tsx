import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DocumentSnapshot, JsonValue } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import type { Locale } from '../paraglide/runtime.js';
import {
  chapterChoiceAnchors,
  chapterChoiceMarkers,
  savedChoiceMatches,
  type NarrataChoice,
  type NarrataChoiceCommand,
  type NarrataChoiceContext,
  type NarrataChoiceOption,
  type NarrataChoicePort,
  type NarrataChoiceSource,
} from './narrata-choice';
import { narrataChoiceCopy } from './narrata-choice-copy';

type OptionFields = {
  key: string;
  id: string | undefined;
  label: string;
  destinationId: string;
  visibleIf: string;
  enabledIf: string;
  effects: string;
};
type ChoiceForm = {
  markerId: string;
  choicePointId: string | undefined;
  afterBlockId: string;
  needsPlacement: boolean;
  options: readonly OptionFields[];
};

function optionFields(option?: NarrataChoiceOption): OptionFields {
  return {
    key: option?.id ?? crypto.randomUUID(),
    id: option?.id,
    label: option?.label ?? '',
    destinationId: option?.destinationId ?? '',
    visibleIf: option?.visibleIf == null ? '' : JSON.stringify(option.visibleIf),
    enabledIf: option?.enabledIf == null ? '' : JSON.stringify(option.enabledIf),
    effects: option?.effects?.length ? JSON.stringify(option.effects) : '',
  };
}

function optionValues(options: readonly OptionFields[], source: NarrataChoiceSource): NarrataChoiceOption[] | null {
  const available = new Set(source.destinations.map(({ id }) => id));
  try {
    return options.map(({ id, label, destinationId, visibleIf, enabledIf, effects }) => {
      if (!label.trim() || !available.has(destinationId)) throw new Error();
      const show = visibleIf.trim() ? (JSON.parse(visibleIf) as JsonValue) : undefined;
      const enable = enabledIf.trim() ? (JSON.parse(enabledIf) as JsonValue) : undefined;
      const assignments: unknown = effects.trim() ? JSON.parse(effects) : undefined;
      if (assignments !== undefined && !Array.isArray(assignments)) throw new Error();
      return {
        ...(id ? { id } : {}),
        label: label.trim(),
        destinationId,
        ...(show !== undefined ? { visibleIf: show } : {}),
        ...(enable !== undefined ? { enabledIf: enable } : {}),
        ...(assignments !== undefined ? { effects: assignments } : {}),
      };
    });
  } catch {
    return null;
  }
}

type Props = {
  body: DocumentSnapshot;
  context: NarrataChoiceContext;
  disabled: boolean;
  locale: Locale;
  port: NarrataChoicePort;
  isCurrent: (reviewed: DocumentSnapshot) => boolean;
  place: (
    reviewed: DocumentSnapshot,
    choice: NarrataChoice,
    afterBlockId: string | undefined,
    fallback: string,
  ) => boolean;
};

export function NarrataChoiceEditor({ body, context, disabled, locale, port, isCurrent, place }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<NarrataChoiceCommand | null>(null);
  const live = useRef({ body, isCurrent, place });
  live.current = { body, isCurrent, place };
  const copy = narrataChoiceCopy(locale);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<NarrataChoiceSource | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<ChoiceForm | null>(null);
  const [saving, setSaving] = useState(false);
  const needsPlacement = open && form?.needsPlacement === true;
  const markers = useMemo(() => (open ? chapterChoiceMarkers(body) : new Map<string, string>()), [body, open]);
  const anchors = useMemo(() => (needsPlacement ? chapterChoiceAnchors(body) : []), [body, needsPlacement]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void port
      .load(context, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) setSource(result.value);
        else setLoadError(result.error.message);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(copy.unavailable);
      });
    return () => controller.abort();
  }, [attempt, context, copy, open, port]);

  useEffect(() => () => pending.current?.abort(), []);

  function toggle(next: boolean) {
    if (pending.current || (next && disabled)) return;
    retry.current = null;
    setForm(null);
    setSource(null);
    setLoadError(null);
    setError(null);
    if (next) setNotice(null);
    setOpen(next);
  }

  function start(choice?: NarrataChoice) {
    setError(null);
    retry.current = null;
    setForm({
      markerId: choice?.markerId ?? crypto.randomUUID(),
      choicePointId: choice?.id,
      afterBlockId: '',
      needsPlacement: !choice || markers.get(choice.markerId) !== choice.id,
      options: choice?.options.length ? choice.options.map(optionFields) : [optionFields()],
    });
  }

  function change(next: ChoiceForm) {
    retry.current = null;
    setError(null);
    setForm(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || !source || pending.current || disabled || !isCurrent(body)) return;
    const options = optionValues(form.options, source);
    if (!options || (form.afterBlockId && !anchors.some((anchor) => anchor.id === form.afterBlockId))) {
      setError(copy.invalid);
      return;
    }
    if (
      form.needsPlacement &&
      ((body.doc.content ?? []).some((block) => block.attrs?.id === form.markerId) ||
        [...markers.values()].some((pointId) => pointId === form.choicePointId))
    ) {
      setError(copy.changed);
      return;
    }
    const reviewed = body;
    const command = retry.current ?? {
      context,
      markerId: form.markerId,
      expectedAuthorRevision: source.revision,
      commandId: crypto.randomUUID(),
      ...(form.choicePointId ? { choicePointId: form.choicePointId } : {}),
      ...(form.afterBlockId ? { afterBlockId: form.afterBlockId } : {}),
      options,
    };
    const request = new AbortController();
    retry.current = command;
    pending.current = request;
    setSaving(true);
    setError(null);
    try {
      const result = await port.save(command, request.signal);
      if (request.signal.aborted) return;
      if (!result.ok) {
        if (result.error.kind !== 'uncertain') retry.current = null;
        setError(result.error.message);
        return;
      }
      if (!savedChoiceMatches(command, result.value.choice)) {
        setError(copy.unavailable);
        return;
      }
      retry.current = null;
      const current = live.current;
      const applied =
        form.needsPlacement &&
        current.body === reviewed &&
        current.isCurrent(reviewed) &&
        current.place(
          reviewed,
          result.value.choice,
          command.afterBlockId,
          narrataChoiceCopy(context.language).fallback,
        );
      setNotice(form.needsPlacement ? (applied ? copy.inserted : copy.staged) : copy.saved);
      setOpen(false);
    } catch {
      if (!request.signal.aborted) setError(copy.unavailable);
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setSaving(false);
    }
  }

  return (
    <>
      <div className="studio-action-row">
        <Button className="ui-control" ref={trigger} type="button" variant="outline" onClick={() => toggle(true)} disabled={disabled}>
          {copy.title}
        </Button>
        {notice ? <p role="status">{notice}</p> : null}
      </div>
      <ResponsiveDialog
        open={open}
        onOpenChange={toggle}
        title={copy.title}
        description={copy.description}
        closeLabel={copy.close}
        finalFocus={() => trigger.current ?? false}
      >
        {!source && !loadError ? <p role="status">{copy.loading}</p> : null}
        {loadError ? (
          <div className="studio-stack">
            <p role="alert">{loadError}</p>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setLoadError(null);
                setAttempt(attempt + 1);
              }}
            >
              {copy.retry}
            </Button>
          </div>
        ) : null}
        {source && !form ? (
          <div className="studio-stack">
            {source.choices.length ? (
              <ul className="studio-stack">
                {source.choices.map((choice) => (
                  <li key={choice.id} className="flex flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0 wrap-anywhere">
                      {choice.options.map((option) => option.label).join(' / ')}
                    </span>
                    <Button className="ui-control-sm" size="sm" type="button" variant="outline" onClick={() => start(choice)} disabled={disabled}>
                      {markers.get(choice.markerId) === choice.id ? copy.editChoice : copy.placeChoice}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{copy.empty}</p>
            )}
            <Button className="ui-control" type="button" onClick={() => start()} disabled={disabled || !source.destinations.length}>
              {copy.addChoice}
            </Button>
          </div>
        ) : null}
        {source && form ? (
          <form className="studio-stack" onSubmit={save}>
            <fieldset className="studio-stack min-w-0" disabled={saving || disabled || retry.current !== null}>
              {form.needsPlacement ? (
                <div className="studio-stack">
                  <label htmlFor={`${id}-position`}>{copy.position}</label>
                  <NativeSelect
                    id={`${id}-position`}
                    className="w-full"
                    value={form.afterBlockId}
                    onChange={(event) => change({ ...form, afterBlockId: event.target.value })}
                  >
                    <NativeSelectOption value="">{copy.chapterEnd}</NativeSelectOption>
                    {anchors.map((anchor) => (
                      <NativeSelectOption key={anchor.id} value={anchor.id}>
                        {copy.block} {anchor.position}
                        {anchor.label ? ` — ${anchor.label}` : ''}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              ) : null}
              {form.options.map((option, index) => {
                const optionId = `${id}-${option.key}`;
                const update = (values: Partial<OptionFields>) =>
                  change({
                    ...form,
                    options: form.options.map((item) => (item === option ? { ...item, ...values } : item)),
                  });
                return (
                  <fieldset key={option.key} className="studio-stack min-w-0 border-b border-border pb-3">
                    <legend className="text-sm font-medium">
                      {copy.option} {index + 1}
                    </legend>
                    <label htmlFor={`${optionId}-label`}>{copy.optionLabel}</label>
                    <Input
                      id={`${optionId}-label`}
                      lang={context.language}
                      value={option.label}
                      required
                      onChange={(event) => update({ label: event.target.value })}
                    />
                    <label htmlFor={`${optionId}-destination`}>{copy.destination}</label>
                    <NativeSelect
                      id={`${optionId}-destination`}
                      className="w-full"
                      value={option.destinationId}
                      required
                      onChange={(event) => update({ destinationId: event.target.value })}
                    >
                      <NativeSelectOption value="">{copy.selectDestination}</NativeSelectOption>
                      {source.destinations.map(({ id, label }) => (
                        <NativeSelectOption key={id} value={id}>
                          {label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <details>
                      <summary className="cursor-pointer">{copy.advanced}</summary>
                      <div className="studio-stack mt-2">
                        <label htmlFor={`${optionId}-visible`}>{copy.visibleIf}</label>
                        <Textarea
                          id={`${optionId}-visible`}
                          value={option.visibleIf}
                          onChange={(event) => update({ visibleIf: event.target.value })}
                        />
                        <label htmlFor={`${optionId}-enabled`}>{copy.enabledIf}</label>
                        <Textarea
                          id={`${optionId}-enabled`}
                          value={option.enabledIf}
                          onChange={(event) => update({ enabledIf: event.target.value })}
                        />
                        <label htmlFor={`${optionId}-effects`}>{copy.effects}</label>
                        <Textarea
                          id={`${optionId}-effects`}
                          value={option.effects}
                          onChange={(event) => update({ effects: event.target.value })}
                        />
                      </div>
                    </details>
                    {form.options.length > 1 ? (
                      <Button
                        className="ui-control-sm"
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => change({ ...form, options: form.options.filter((item) => item !== option) })}
                      >
                        {copy.removeOption}
                      </Button>
                    ) : null}
                  </fieldset>
                );
              })}
              <Button
                type="button"
                variant="outline"
                className="ui-control justify-self-start"
                onClick={() => change({ ...form, options: [...form.options, optionFields()] })}
              >
                {copy.addOption}
              </Button>
            </fieldset>
            <div className="studio-action-row">
              <Button className="ui-control" type="submit" disabled={saving || disabled}>
                {saving ? copy.saving : retry.current ? copy.retry : copy.save}
              </Button>
            </div>
            {error ? <p role="alert">{error}</p> : null}
          </form>
        ) : null}
      </ResponsiveDialog>
    </>
  );
}
