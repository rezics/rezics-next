import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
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
  busy,
  conflict,
  onConfirm,
  onCancel,
  onReload,
}: {
  data: ProgressRecordInput;
  measureLabel: string | undefined;
  busy: boolean;
  conflict: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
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
      {data.measureId !== undefined ? (
        <p className="break-all">
          {m.library_progress_unit()}: {measureLabel ?? data.measureId}
          {measureLabel && measureLabel !== data.measureId ? (
            <span className="block text-sm text-muted-foreground">
              {m.library_progress_unit_identity({ unit: data.measureId })}
            </span>
          ) : null}
        </p>
      ) : null}
      {data.clear ? (
        <p>{data.measureId === undefined ? m.library_progress_clear_scope() : m.library_progress_measure_clear()}</p>
      ) : (
        <dl className="space-y-3">
          {data.amount !== undefined ? (
            <div>
              <dt>{m.library_progress_amount()}</dt>
              <dd className="break-all">{data.amount}</dd>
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
        <Button className="ui-control" disabled={busy} onClick={onConfirm}>
          {data.clear ? m.library_progress_confirm_clear() : m.library_progress_confirm_correction()}
        </Button>
        <Button className="ui-control" variant="outline" disabled={busy} onClick={onCancel}>
          {m.library_progress_cancel()}
        </Button>
        {conflict ? (
          <Button className="ui-control" variant="outline" disabled={busy} onClick={onReload}>
            {m.library_progress_review_latest()}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
