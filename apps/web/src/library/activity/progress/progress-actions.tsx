import { measureText } from './elapsed-time';
import { ResourceIdentifier } from '../../../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { ProgressRecordInput } from './progress-reads';

/** The same labelled control is used for discovery and native recording choices. */
export function ProgressChoice({
  id: controlId,
  name,
  label,
  value,
  options,
  onValueChange,
  disabled = false,
}: {
  id?: string;
  name?: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onValueChange: (value: string) => void;
  disabled?: boolean;
}) {
  const generatedId = useId();
  const id = controlId ?? generatedId;
  return (
    <Field className="min-w-0 gap-2">
      <FieldLabel id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
        {label}
      </FieldLabel>
      <Select<string, false>
        name={name}
        items={options}
        value={value}
        disabled={disabled}
        onValueChange={(next) => onValueChange(next ?? '')}
      >
        <SelectTrigger
          id={id}
          aria-labelledby={`${id}-label`}
          className="h-auto  w-full whitespace-normal wrap-anywhere"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

/** Show the captured request, including exact sparse keys, before sending or retrying it. */
export function ProgressCorrectionReview({
  data,
  measureLabel,
  dimension,
  children,
  savedAmount,
  retry,
  allowed,
  busy,
  conflict,
  onConfirm,
  onCancel,
  onReload,
}: {
  data: ProgressRecordInput;
  measureLabel: string | undefined;
  dimension?: string | undefined;
  children: ReactNode;
  savedAmount: string | undefined;
  retry: boolean;
  allowed: boolean;
  busy: boolean;
  conflict: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [conflict, retry]);
  return (
    <section
      className="min-w-0 space-y-4 border-b pb-5 [overflow-wrap:anywhere]"
      aria-label={m.library_progress_review()}
    >
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.library_progress_review()}
      </h2>
      {children}
      {data.measureId !== undefined ? (
        <p className="flex min-w-0 flex-wrap items-center gap-x-2">
          {m.library_progress_unit()}
          {measureLabel && measureLabel !== data.measureId ? <bdi>{measureLabel}</bdi> : null}
          <ResourceIdentifier full label={m.library_insights_unit_id()} value={data.measureId} />
        </p>
      ) : null}
      {data.clear ? (
        <p>{data.measureId === undefined ? m.library_progress_clear_scope() : m.library_progress_measure_clear()}</p>
      ) : (
        <dl className="space-y-3">
          {data.amount !== undefined ? (
            <div className="space-y-1">
              <dt className="sr-only">{m.library_progress_amount()}</dt>
              {savedAmount !== undefined ? (
                <dd className="text-muted-foreground">{m.library_progress_current_total({ value: savedAmount })}</dd>
              ) : null}
              <dd className="font-medium">
                {m.library_progress_resulting_total({ value: measureText(data.amount, dimension) })}
              </dd>
            </div>
          ) : null}
          {data.locator !== undefined ? (
            <div>
              <dt>{m.library_progress_locator()}</dt>
              <dd className="whitespace-pre-wrap break-all">{data.locator}</dd>
            </div>
          ) : null}
          {data.position !== undefined ? (
            <div>
              <dt>{m.library_progress_position()}</dt>
              <dd>{data.position}</dd>
            </div>
          ) : null}
          {(
            [
              ['add', m.library_progress_add_units()],
              ['remove', m.library_progress_remove_units()],
            ] as const
          ).map(([field, label]) =>
            data[field] ? (
              <div key={field}>
                <dt>{label}</dt>
                <dd>
                  <ul>
                    {data[field].map((id) => (
                      <li key={id} className="break-all">
                        {id}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        {conflict ? (
          <Button className="ui-control" disabled={busy} onClick={onReload}>
            {m.library_progress_review_latest()}
          </Button>
        ) : retry || allowed ? (
          <Button className="ui-control" disabled={busy} onClick={onConfirm}>
            {retry
              ? m.library_progress_measures_retry()
              : data.clear
                ? m.library_progress_confirm_clear()
                : m.library_progress_confirm_correction()}
          </Button>
        ) : null}
        {!retry && !conflict ? (
          <Button className="ui-control" variant="outline" disabled={busy} onClick={onCancel}>
            {m.library_progress_cancel()}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
