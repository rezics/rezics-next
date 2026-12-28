import {
  readingMoods,
  readingPaces,
  readingDifficulties,
  readingFocuses,
  readingDnfReasons,
  readingWarnings,
  readingIntensities,
  isReadingFeedback,
  type ReadingIntensity,
  type ReadingFeedback,
  type ReadingFeedbackChange,
  type OwnReadingFeedback,
  type ReadingWarning,
} from '@rezics/operations/reading-signals';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { signalCopy } from './copy';
import type { FeedbackFailure } from './commands';

export type AuthorCredit = { id: string; name: string };
const control = 'ui-control min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere';
const check = 'flex min-h-11 cursor-pointer items-center gap-2 text-sm';
type EditProps = {
  item: OwnReadingFeedback | null;
  credits: AuthorCredit[];
  busy: boolean;
  failure: FeedbackFailure | undefined;
  close: () => void;
  reload: () => void;
  submit: (next: ReadingFeedbackChange | null) => void;
};

function MultiChoice<V extends string>({
  title,
  choices,
  selected = [],
  change,
}: {
  title: string;
  choices: readonly V[];
  selected: V[] | undefined;
  change: (values: V[]) => void;
}) {
  const copy: Record<string, string> = signalCopy[getLocale()];
  return (
    <fieldset className="min-w-0">
      <legend className="font-medium">{title}</legend>
      <div className="flex flex-wrap gap-x-1.5 gap-y-1 pt-1">
        {choices.map((value) => (
          <Button
            type="button"
            key={value}
            size="sm"
            variant={selected.includes(value) ? 'default' : 'outline'}
            className="h-auto min-h-9 max-w-full rounded-full px-3 py-1.5 whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
            aria-pressed={selected.includes(value)}
            onClick={() =>
              change(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])
            }
          >
            {copy[value]}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function FeedbackEditor({ item, credits, busy, failure, close, reload, submit }: EditProps) {
  const copy = signalCopy[getLocale()];
  const [draft, set] = useState<ReadingFeedback>(item?.feedback ?? {});
  const [shared, share] = useState(item?.shared ?? false);
  const [credit, declare] = useState(item?.creatorCreditId ?? '');
  const [confirm, removing] = useState(false);
  const [invalid, warn] = useState(false);
  const frozen = busy || failure === 'uncertain' || failure === 'changed';
  const change = <K extends keyof ReadingFeedback>(field: K, value: ReadingFeedback[K]) => {
    const next = { ...draft };
    if (value === undefined) delete next[field];
    else next[field] = value;
    if (field === 'warnings' && value === undefined) declare('');
    set(next);
    warn(false);
  };
  const intensity = (warning: ReadingWarning, value: ReadingIntensity | '') => {
    const warnings = (draft.warnings ?? []).filter((item) => item.warning !== warning);
    if (value) warnings.push({ warning, intensity: value });
    change('warnings', warnings.length ? warnings : undefined);
  };
  const fields = [
    { field: 'pace', label: copy.pace, values: readingPaces },
    { field: 'difficulty', label: copy.difficulty, values: readingDifficulties },
    { field: 'dnfReason', label: copy.myDnf, values: readingDnfReasons },
  ] as const;
  const creditPresent = credits.some((candidate) => candidate.id === credit);
  return (
    <form
      className="flex min-h-0 min-w-0 flex-col overflow-y-auto text-sm"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (frozen) return;
        if (confirm) return submit(null);
        if (!isReadingFeedback(draft)) return warn(true);
        submit({
          revision: item?.revision ?? null,
          feedback: draft,
          shared,
          ...(shared && credit ? { creatorCreditId: credit } : {}),
        });
      }}
    >
      {!confirm && (
        <div className="min-h-24 min-w-0 overflow-y-auto overscroll-contain px-1 pb-3">
          <fieldset disabled={frozen} className="min-w-0 space-y-4">
            <MultiChoice
              title={copy.moods}
              choices={readingMoods}
              selected={draft.moods}
              change={(list) => change('moods', list.length ? list : undefined)}
            />
            <MultiChoice
              title={copy.focus}
              choices={readingFocuses}
              selected={draft.focus}
              change={(list) => change('focus', list.length ? list : undefined)}
            />
            <div className="grid min-w-0 gap-3 sm:grid-cols-3">
              {fields.map(({ field, label, values }) => (
                <ChoiceField
                  key={field}
                  label={label}
                  wrap
                  disabled={frozen}
                  value={draft[field] ?? ''}
                  items={[
                    { value: '' as const, label: copy.unanswered },
                    ...values.map((value) => ({ value, label: copy[value] })),
                  ]}
                  onValueChange={(value) => change(field, value || undefined)}
                />
              ))}
            </div>
            <details className="min-w-0 border-y border-border">
              <NativeDisclosureSummary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 py-2 font-medium">
                {copy.warnings}
                <span className="text-muted-foreground">
                  {draft.warnings?.length === 0 ? copy.noneChoice : (draft.warnings?.length ?? copy.unanswered)}
                </span>
              </NativeDisclosureSummary>
              <label className={check}>
                <NativeCheckbox
                  checked={draft.warnings?.length === 0}
                  onChange={(e) => change('warnings', e.target.checked ? [] : undefined)}
                />
                {copy.noneChoice}
              </label>
              <div className="grid gap-3 pb-4 sm:grid-cols-2">
                {readingWarnings.map((warning) => (
                  <ChoiceField
                    key={warning}
                    label={copy[warning]}
                    wrap
                    disabled={frozen}
                    items={[
                      { value: '' as const, label: copy.unanswered },
                      ...readingIntensities.map((value) => ({ value, label: copy[value] })),
                    ]}
                    value={draft.warnings?.find((report) => report.warning === warning)?.intensity ?? ''}
                    onValueChange={(value) => intensity(warning, value)}
                  />
                ))}
              </div>
            </details>
            <div>
              <label className={check}>
                <NativeCheckbox
                  checked={shared}
                  onChange={(event) => {
                    share(event.target.checked);
                    if (!event.target.checked) declare('');
                  }}
                />
                {copy.share}
              </label>
              <p className="text-muted-foreground">{shared ? copy.explain : copy.private}</p>
              {shared && draft.warnings && (credits.length > 0 || credit) && (
                <div className="mt-2 space-y-2">
                  <label className={check}>
                    <NativeCheckbox
                      checked={!!credit}
                      onChange={(event) => declare(event.target.checked ? credits[0]!.id : '')}
                    />
                    {copy.declare}
                  </label>
                  {credit && (
                    <>
                      <p className="text-muted-foreground">{copy.declaration}</p>
                      {creditPresent ? (
                        <ChoiceField
                          label={copy.author}
                          wrap
                          disabled={frozen}
                          value={credit}
                          items={credits.map(({ id, name }) => ({ value: id, label: name }))}
                          onValueChange={declare}
                        />
                      ) : (
                        <p role="status">{copy.blocked}</p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </fieldset>
        </div>
      )}
      {confirm && <p className="py-3 font-medium">{copy.confirm}</p>}
      <div className="shrink-0 space-y-2 border-t border-border pt-3">
        {(failure || invalid) && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-destructive">
            {failure ? copy[failure] : copy.choose}
            {failure && (
              <Button type="button" variant="outline" onClick={reload}>
                {copy.reload}
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {item && !confirm && (
            <Button
              type="button"
              variant="ghost"
              className={control + ' me-auto text-destructive'}
              disabled={frozen}
              onClick={() => removing(true)}
            >
              {copy.remove}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className={control}
            disabled={busy}
            onClick={() => (confirm ? removing(false) : close())}
          >
            {copy.cancel}
          </Button>
          <Button type="submit" className={control} disabled={frozen || (!confirm && !!credit && !creditPresent)}>
            {confirm ? copy.remove : shared ? copy.publish : copy.save}
          </Button>
        </div>
      </div>
    </form>
  );
}
