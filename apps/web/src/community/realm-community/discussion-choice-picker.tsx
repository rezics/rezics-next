import type { DiscussionClassificationsPage } from '@rezics/client';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useLayoutEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { fullLabel, type ClassificationLabel } from './classification-labels';
import { discussionChoices } from './discussion-choices';

export { validDiscussionChoices } from './discussion-choices';

export type DiscussionChoiceDisplay = {
  page: DiscussionClassificationsPage;
  labels: Map<string, ClassificationLabel>;
  choices: string[];
};

export function DiscussionChoiceLabel({ label }: { label: ClassificationLabel }) {
  const { subject } = label;
  if (!subject) return <bdi>{label.value}</bdi>;
  return (
    <>
      <bdi>{subject.name}</bdi>
      <span className="text-muted-foreground">
        {' '}
        · <bdi>{subject.typeLabel}</bdi>
        {subject.reference ? (
          <>
            {' '}
            · <bdi className="inline-block max-w-full">{subject.reference}</bdi>
          </>
        ) : null}
      </span>
    </>
  );
}

export function DiscussionChoicePicker({
  page,
  labels,
  choices,
  onChange,
  disabled = false,
}: DiscussionChoiceDisplay & {
  onChange: (choices: string[]) => void;
  disabled?: boolean;
}) {
  const prefix = useId();
  const rules = discussionChoices(page);
  const region = useRef<HTMLDivElement>(null);
  // Replacing removes the opener. Focus the new choice only after its edit was accepted.
  const focus = useRef<{ id: string; next: string[] } | null>(null);
  useLayoutEffect(() => {
    const pending = focus.current;
    focus.current = null;
    if (pending?.next !== choices) return;
    region.current?.querySelector<HTMLButtonElement>(`[data-replace-choice="${pending.id}"]`)?.focus();
  }, [choices]);

  // Use the same disambiguated paths as the Thread labels, without navigation.
  const label = (id: string) => labels.get(id)!;
  return (
    <div ref={region} className="min-w-0 space-y-4">
      {page.fields.map((field) => {
        const options = rules.operations(choices, field);
        const selected = options.filter((row) => row.checked);
        const missing = field.required && !selected.length;
        // A different selection can release a combination or limit. Only a missing
        // path or an inherited management requirement rules out a choice entirely.
        const needsRepair =
          missing && !options.some(({ path }) => page.canManage || !path.some((value) => value.managerOnly));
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
              {options.map(({ option, path, checked, next, blocked, replacements }) => {
                const id = `${prefix}-${option.id}`;
                const source = replacements.length ? fullLabel(label(option.id)) : null;
                const restriction =
                  blocked === 'approval'
                    ? m.rfc_approval()
                    : blocked === 'unavailable'
                      ? m.rfc_unavailable()
                      : blocked === 'manager'
                        ? source
                          ? m.rfc_replace_hint()
                          : m.rfc_manager()
                        : null;
                const alternatives = replacements.map(({ id, next }) => ({
                  id,
                  next,
                  name: label(id).path.join(' › '),
                }));
                return (
                  <Field key={option.id} orientation="horizontal" className="min-h-11 min-w-0 gap-2">
                    <Checkbox
                      data-discussion-choice={option.id}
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
                            <DiscussionChoiceLabel label={label(item.id)} />
                          </span>
                        ))}
                        {option.description ? (
                          <bdi className="block text-xs font-normal text-muted-foreground">{option.description}</bdi>
                        ) : null}
                        {restriction ? (
                          <span className="block text-xs font-normal text-muted-foreground">{restriction}</span>
                        ) : null}
                      </span>
                    </FieldLabel>
                    {source && !disabled && (
                      <Menu
                        key={JSON.stringify([
                          page.policyRevision,
                          page.thread?.revision,
                          choices,
                          source,
                          alternatives.map(({ id, name }) => [id, name]),
                        ])}
                        title={m.rfc_replace()}
                        sheetDescription={
                          <span className="line-clamp-4" dir="auto">
                            {source}
                          </span>
                        }
                        closeOnNavigation
                        trigger={
                          <Button
                            type="button"
                            variant="outline"
                            className="ui-control-sm"
                            aria-label={m.rfc_replace_choice({ name: source })}
                            data-replace-choice={option.id}
                          >
                            {m.rfc_replace()}
                          </Button>
                        }
                        entries={alternatives.map(({ id, next, name }) => ({
                          type: 'item',
                          label: name,
                          onSelect: () => {
                            focus.current = { id, next };
                            onChange(next);
                          },
                        }))}
                      />
                    )}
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
