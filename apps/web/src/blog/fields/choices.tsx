import {
  currentPageChoices,
  pageClassificationLimits,
  pageOptionRestricted,
  type ArticleKind,
  type PageClassification,
  type PageFiling,
  type PageOption,
} from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { optionText, selectedOptions, Toggle } from './options';

type Props = {
  kind: ArticleKind;
  policy: PageClassification;
  value: PageFiling;
  onChange: (value: PageFiling) => void;
  manager: boolean;
  previous: readonly string[];
  disabled?: boolean;
};

export function ArticleChoices({ kind, policy, value, onChange, manager, previous, disabled = false }: Props) {
  // If a manager restricted a branch while the author was editing, follow the saved revision there.
  const current = currentPageChoices(policy, value.choices);
  const choices: string[] = [];
  let stale = value.policyRevision !== policy.revision || current.length !== value.choices.length;
  for (const field of policy.fields) {
    for (const option of field.options) {
      const selected = current.includes(option.id);
      const keep = !manager && pageOptionRestricted(field, option) ? previous.includes(option.id) : selected;
      if (keep !== selected) stale = true;
      if (keep) choices.push(option.id);
    }
  }
  if (!policy.fields.length && !stale) return null;
  const full = choices.length >= pageClassificationLimits.choices;
  const update = (next: string[]) => onChange({ policyRevision: policy.revision, choices: next });
  return (
    <section className="grid min-w-0 gap-4">
      <h3 className="font-semibold">{m.blog_webfields_title()}</h3>
      {stale && (
        <div className="space-y-2">
          <p role="status" className="text-sm">
            {m.blog_webfields_changed()}
          </p>
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={disabled}
            onClick={() => update(choices)}
          >
            {m.rfc_refresh()}
          </Button>
        </div>
      )}
      {full && (
        <p role="status" className="text-sm">
          {m.rcm_filter_limit()}
        </p>
      )}
      {policy.fields.map((field) => {
        const selected = selectedOptions(field, choices);
        const locked = (option: PageOption) => !manager && pageOptionRestricted(field, option);
        const required = kind === 'article' && field.required ? m.rfm_required() : m.rfm_optional();
        const label = (
          <span className="min-w-0 wrap-anywhere">
            <bdi>{field.name}</bdi>
            {' · '}
            {required}
          </span>
        );
        // A reduced maximum can leave multiple saved choices. Show each until the writer can reconcile them.
        if (field.maximum === 1 && selected.length <= 1) {
          const current = selected[0];
          const rest = choices.filter((id) => id !== current?.id);
          return (
            <ChoiceField
              key={field.id}
              label={label}
              wrap
              value={current?.id ?? ''}
              disabled={disabled || stale || selected.some(locked) || (full && !current)}
              items={[
                { value: '', label: m.blog_webfields_none() },
                ...field.options.map((option) => ({
                  value: option.id,
                  label: optionText(field, option, true),
                  disabled: locked(option),
                })),
              ]}
              onValueChange={(id) => update(id ? [...rest, id] : rest)}
            />
          );
        }
        const limit = selected.length >= field.maximum;
        return (
          <fieldset key={field.id} className="min-w-0">
            <legend className="text-sm font-medium">{label}</legend>
            <p className="text-xs text-muted-foreground" role="status">
              {m.rfc_count({ count: selected.length, maximum: field.maximum })}
            </p>
            {selected.length > field.maximum && <p className="text-sm text-destructive">{m.blog_webfields_over()}</p>}
            {field.options.map((option) => {
              const checked = choices.includes(option.id);
              return (
                <Toggle
                  key={option.id}
                  checked={checked}
                  disabled={disabled || stale || locked(option) || (!checked && (limit || full))}
                  onChange={(add) => update(add ? [...choices, option.id] : choices.filter((id) => id !== option.id))}
                >
                  {optionText(field, option, true)}
                </Toggle>
              );
            })}
          </fieldset>
        );
      })}
    </section>
  );
}
