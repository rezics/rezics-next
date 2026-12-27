import type { DiscussionClassificationsPage } from '@rezics/client';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import { discussionChoices } from './discussion-choices';

export { validDiscussionChoices } from './discussion-choices';

type Display = {
  page: DiscussionClassificationsPage;
  typeLabels?: Record<string, string> | undefined;
};

export function DiscussionChoiceLabel({
  page,
  option,
  typeLabels,
}: Display & {
  option: DiscussionClassificationsPage['fields'][number]['options'][number];
}) {
  if (!option.subjectId) return <bdi>{option.label}</bdi>;
  const subject = page.subjects.find((value) => value.id === option.subjectId);
  if (!subject) return null;
  const typeName = (type: string) => typeLabels?.[type] ?? type;
  const peers = page.subjects
    .filter((other) => typeName(other.type) === typeName(subject.type) && other.name === subject.name)
    .map((other) => other.id);
  return (
    <>
      <bdi>{subject.name}</bdi>
      <span className="text-muted-foreground">
        {' '}
        · <bdi>{typeName(subject.type)}</bdi>
        {peers.length > 1 ? (
          <>
            {' '}
            · <bdi>{shortenIdentifier(subject.id, peers)}</bdi>
          </>
        ) : null}
      </span>
    </>
  );
}

export function DiscussionChoicePicker({
  page,
  typeLabels,
  choices,
  onChange,
  disabled = false,
}: Display & {
  choices: string[];
  onChange: (choices: string[]) => void;
  disabled?: boolean;
}) {
  const prefix = useId();
  const rules = discussionChoices(page);
  return (
    <div className="min-w-0 space-y-4">
      {page.fields.map((field) => {
        const selected = field.options.filter((option) => choices.includes(option.id));
        const options = field.options.filter((option) => rules.paths.has(option.id));
        const missing = field.required && !selected.length;
        // A different selection can release a combination or limit. Only a missing
        // path or an inherited management requirement rules out a choice entirely.
        const needsRepair =
          missing &&
          !options.some((option) => page.canManage || !rules.paths.get(option.id)!.some((value) => value.managerOnly));
        const hint = !options.length
          ? m.rfc_no_choices()
          : missing
            ? m.rfc_required({ maximum: field.maximum })
            : m.rfc_count({ count: selected.length, maximum: field.maximum });
        const details = `${prefix}-${field.id}`;
        return (
          <fieldset key={field.id} className="min-w-0 space-y-1" aria-describedby={details}>
            <legend className="text-sm font-medium wrap-anywhere">
              <bdi>{field.name}</bdi>
            </legend>
            <p id={details} className={missing ? 'text-sm font-medium' : 'text-sm text-muted-foreground'}>
              {needsRepair
                ? page.canManage
                  ? m.rfc_repair_manager({ manage: m.rw_realm_manage() })
                  : m.rfc_repair_field()
                : hint}
            </p>
            <div className="grid min-w-0 gap-x-4 sm:grid-cols-2">
              {options.map((option) => {
                const checked = choices.includes(option.id);
                const next = rules.toggle(choices, field, option.id);
                const blocked = rules.blocked(next, choices);
                const id = `${prefix}-${option.id}`;
                const path = rules.paths.get(option.id)!;
                return (
                  <Field key={option.id} orientation="horizontal" className="min-h-11 min-w-0 gap-2">
                    <Checkbox
                      id={id}
                      checked={checked}
                      disabled={disabled || !!blocked}
                      aria-describedby={details}
                      onCheckedChange={(value) => {
                        if (!disabled && !blocked && value === !checked) onChange(next);
                      }}
                    />
                    <FieldLabel
                      htmlFor={id}
                      className="min-h-11 min-w-0 flex-1 cursor-pointer items-center whitespace-normal"
                    >
                      <span className="min-w-0 py-1 text-sm wrap-anywhere">
                        {path.toReversed().map((item, index) => (
                          <span key={item.id}>
                            {index ? ' › ' : null}
                            <DiscussionChoiceLabel page={page} option={item} typeLabels={typeLabels} />
                          </span>
                        ))}
                        {option.description ? (
                          <bdi className="block text-xs font-normal text-muted-foreground">{option.description}</bdi>
                        ) : null}
                        {blocked && blocked !== 'maximum' ? (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {blocked === 'approval'
                              ? m.rfc_approval()
                              : blocked === 'manager'
                                ? m.rfc_manager()
                                : m.rfc_unavailable()}
                          </span>
                        ) : null}
                      </span>
                    </FieldLabel>
                  </Field>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
