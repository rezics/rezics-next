import { useId, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { ClassificationOwnState, OwnClassification } from './own-classifications/types';

type Answer = Pick<ClassificationOwnState, 'assessment' | 'falsePositive'>;
type Vote = NonNullable<Answer['assessment']>;

const optionClass =
  'ui-control cursor-pointer items-center font-normal has-data-checked:bg-transparent dark:has-data-checked:bg-transparent';

function voteLabel(value: Vote, locale: Locale) {
  return value === 'support'
    ? m.subject_classification_assessment_support({}, { locale })
    : m.subject_classification_assessment_oppose({}, { locale });
}

export function classificationCountStatus(
  status: OwnClassification['own']['pending'] | 'withdrawing',
  snapshot: boolean,
  locale: Locale,
) {
  const message = {
    current: snapshot ? m.own_classifications_snapshot_current : m.own_classifications_current,
    pending: snapshot ? m.own_classifications_snapshot_pending : m.subject_classification_assessment_pending,
    unknown: snapshot ? m.own_classifications_snapshot_unknown : m.own_classifications_unknown,
    withdrawing: snapshot
      ? m.own_classifications_snapshot_withdrawing
      : m.subject_classification_assessment_withdrawing,
  }[status];
  return message({}, { locale });
}

/** A read, an edit and a request are distinct observations of the same two independent values. */
export function ClassificationAnswer({
  kind,
  value,
  locale,
}: {
  kind: 'saved' | 'loaded' | 'draft' | 'request' | 'latest';
  value: Answer | null;
  locale: Locale;
}) {
  const o = { locale };
  const label = {
    saved: m.subject_classification_assessment_saved({}, o),
    loaded: m.own_classifications_snapshot({}, o),
    draft: m.library_my_ratings_unsaved({}, o),
    request: m.subject_classification_assessment_request({}, o),
    latest: m.own_classifications_latest({}, o),
  }[kind];
  return (
    <div
      data-assessment={kind}
      className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm wrap-anywhere"
    >
      <span className={kind === 'draft' ? 'font-semibold' : 'text-muted-foreground'}>{label}</span>
      <span className="font-medium">
        {!value ? (
          m.subject_classification_assessment_withdraw({}, o)
        ) : value.assessment ? (
          <>
            {voteLabel(value.assessment, locale)}
            {value.falsePositive ? ' + ' : ' · '}
            {value.falsePositive
              ? m.subject_classification_assessment_own_lie({}, o)
              : m.subject_classification_assessment_no_flag({}, o)}
          </>
        ) : kind === 'draft' ? (
          m.subject_classification_assessment_need_vote({}, o)
        ) : (
          m.subject_classification_assessment_absent({}, o)
        )}
      </span>
    </div>
  );
}

export function ClassificationFields({
  saved,
  value,
  disabled,
  locale,
  onVote,
  onFlag,
  onDiscard,
  onSave,
}: {
  saved: Answer;
  value: Answer;
  disabled: boolean;
  locale: Locale;
  onVote: (choice: Vote) => void;
  onFlag: (flag: boolean) => void;
  onDiscard: () => void;
  onSave?: () => void;
}) {
  const o = { locale };
  const question = useId();
  const hint = useId();
  const root = useRef<HTMLFieldSetElement>(null);
  const dirty = saved.assessment !== value.assessment || saved.falsePositive !== value.falsePositive;
  const keptFlag =
    saved.assessment && value.assessment !== saved.assessment && saved.falsePositive && value.falsePositive;
  return (
    <fieldset ref={root} disabled={disabled} className="min-w-0 max-w-xl text-sm">
      <legend id={question} className="font-medium">
        {m.subject_classification_assessment_question({}, o)}
      </legend>
      <RadioGroup
        className="flex flex-wrap gap-x-6 gap-y-0"
        aria-labelledby={question}
        value={value.assessment ?? ''}
        disabled={disabled}
        onValueChange={(next) => {
          if (next === 'support' || next === 'oppose') onVote(next);
        }}
      >
        {(['support', 'oppose'] as const).map((item) => (
          <Field key={item} orientation="horizontal" className="w-auto">
            <FieldLabel className={optionClass}>
              <RadioGroupItem value={item} />
              {voteLabel(item, locale)}
            </FieldLabel>
          </Field>
        ))}
      </RadioGroup>
      <Field className="gap-0">
        <FieldLabel className={optionClass}>
          <Checkbox
            disabled={disabled}
            aria-describedby={hint}
            checked={value.falsePositive}
            onCheckedChange={(checked) => onFlag(checked === true)}
          />
          {m.subject_classification_assessment_lie({}, o)}
        </FieldLabel>
        <p
          id={hint}
          aria-live="polite"
          className={`ps-6 text-sm ${keptFlag ? 'font-medium' : 'text-muted-foreground'}`}
        >
          {keptFlag
            ? m.subject_classification_assessment_flag_kept({}, o)
            : m.subject_classification_assessment_flag_help({}, o)}
        </p>
      </Field>
      <div aria-live="polite" aria-atomic="true" className="mt-3 empty:hidden">
        {dirty && <ClassificationAnswer kind="draft" locale={locale} value={value} />}
      </div>
      {(dirty || !saved.assessment) && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type={onSave ? 'button' : 'submit'}
            className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
            disabled={disabled || !value.assessment || !dirty}
            onClick={onSave}
          >
            {saved.assessment
              ? m.subject_classification_assessment_change({}, o)
              : m.subject_classification_assessment_submit({}, o)}
          </Button>
          {dirty && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
              onClick={() => {
                onDiscard();
                requestAnimationFrame(() => {
                  const fields = root.current;
                  (
                    fields?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
                    fields?.querySelector<HTMLElement>('[role="radio"]')
                  )?.focus({ preventScroll: true });
                });
              }}
            >
              {m.subject_classification_assessment_discard({}, o)}
            </Button>
          )}
        </div>
      )}
    </fieldset>
  );
}

export function ConfirmClassificationWithdrawal({
  locale,
  cancel,
  confirm,
}: {
  locale: Locale;
  cancel: () => void;
  confirm: () => void;
}) {
  const o = { locale };
  return (
    <div
      role="group"
      aria-label={m.subject_classification_assessment_withdraw({}, o)}
      className="flex flex-wrap items-center gap-2 text-sm"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancel();
        }
      }}
    >
      <p className="w-full">{m.own_classifications_confirm_withdraw({}, o)}</p>
      <Button type="button" variant="destructive" className="ui-control" onClick={confirm}>
        {m.subject_classification_assessment_confirm({}, o)}
      </Button>
      <Button type="button" autoFocus variant="outline" className="ui-control" onClick={cancel}>
        {m.action_cancel({}, o)}
      </Button>
    </div>
  );
}
