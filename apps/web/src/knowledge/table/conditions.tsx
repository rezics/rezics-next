import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { TableCopy } from './copy';
import { optionLabel, propertyLabel } from './labels';
import { presenceCopy } from './presence-copy';
import {
  lengths,
  missingFields,
  withAnswer,
  withPresence,
  type PresenceField,
  type Property,
  type View,
} from './records';

type Props = { view: View; copy: TableCopy; properties: Property[] };
const fixed = ['source', 'finding'] as const;

export function presenceSummary({ view, copy, properties }: Props) {
  const words = presenceCopy[getLocale()];
  const fields = ['year', ...fixed, ...properties.map((p) => p.key)] as const;
  function list(rule: 'missing' | 'answered', label: string) {
    const names = fields
      .filter((key) => view.presence?.[key] === rule)
      .map((key) =>
        key === 'year' || key === 'source' || key === 'finding'
          ? copy[key]
          : propertyLabel(properties.find((p) => p.key === key)!.name, copy),
      );
    return names.length ? `${label} (${names.join(', ')})` : '';
  }
  return [
    list('missing', missingFields(view).length < 2 ? words.missing : view.anyMissing ? words.any : words.all),
    list('answered', words.answered),
  ];
}

export function FieldConditions({ view, copy, properties, change }: Props & { change: (view: View) => void }) {
  const words = presenceCopy[getLocale()];
  const modes = [
    { value: 'missing', label: words.missing },
    { value: 'answered', label: words.answered },
  ] as const;
  const any = { value: '', label: m.library_copy_filter_any() };
  const fields: (Property | { type: 'year'; key: 'year'; name: string })[] = [
    { type: 'year', key: 'year', name: copy.year },
    ...properties,
  ];
  function setMode(key: PresenceField, mode: string) {
    change(withPresence(view, key, mode === 'missing' || mode === 'answered' ? mode : ''));
  }
  return (
    <>
      {fields.map((field) => {
        const { key, type } = field;
        const name = type === 'year' ? copy.year : propertyLabel(field.name, copy);
        const mode = view.presence?.[key];
        const current = key === 'year' ? view.year : view.where[key];
        if (field.type === 'choice') {
          // Never put a user-supplied option in the same key space as a filter operator.
          const choices = field.options.map((option, i) => ({
            value: String(i),
            label: optionLabel(field, option, [words.missing, words.answered]),
          }));
          return (
            <ChoiceField
              key={key}
              wrap
              label={name}
              items={[any, ...modes, ...choices]}
              value={mode ?? (current === undefined ? '' : String(field.options.indexOf(String(current))))}
              onValueChange={(value) => {
                if (!value || value === 'missing' || value === 'answered') return setMode(key, value);
                const next = withPresence(view, field.key, '');
                change({ ...next, where: withAnswer(next.where, field.key, field.options[Number(value)]) });
              }}
            />
          );
        }
        const operator = type === 'year' ? words.exact : type === 'count' ? m.refinement_lower() : copy.contains;
        return (
          <div key={key} className="grid min-w-0 grid-cols-2 items-end gap-x-2 gap-y-1.5">
            <span className="col-span-full text-sm font-medium">
              <bdi>{name}</bdi>
            </span>
            <div className={mode ? 'col-span-full' : 'min-w-0'}>
              <ChoiceField
                wrap
                aria-label={name}
                value={mode ?? ''}
                items={[{ value: '', label: operator }, ...modes]}
                onValueChange={(value) => setMode(key, value)}
              />
            </div>
            {!mode && (
              <Input
                dir="auto"
                className="ui-control"
                autoComplete="off"
                aria-label={`${name} · ${operator}`}
                inputMode={type === 'text' ? 'text' : 'numeric'}
                placeholder={type === 'year' ? '1–9999' : any.label}
                maxLength={type === 'year' ? 4 : type === 'count' ? 9 : lengths.answer}
                value={current ?? ''}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (key === 'year') {
                    if (/^(?:[1-9][0-9]{0,3})?$/.test(raw)) change({ ...view, year: raw });
                  } else if (type === 'text' || /^\d{0,9}$/.test(raw)) {
                    const value = type === 'count' && raw ? Number(raw) : raw.trim() ? raw : '';
                    change({ ...view, where: withAnswer(view.where, key, value) });
                  }
                }}
              />
            )}
          </div>
        );
      })}
      <div className="grid min-w-0 grid-cols-2 items-end gap-2">
        {fixed.map((key) => (
          <ChoiceField
            key={key}
            wrap
            label={copy[key]}
            value={view.presence?.[key] ?? ''}
            items={[any, ...modes]}
            onValueChange={(value) => setMode(key, value)}
          />
        ))}
      </div>
      {missingFields(view).length >= 2 && (
        <ChoiceField
          wrap
          label={words.combine}
          value={view.anyMissing ? 'any' : 'all'}
          items={[
            { value: 'all', label: words.all },
            { value: 'any', label: words.any },
          ]}
          onValueChange={(value) => {
            const next = { ...view };
            if (value === 'any') next.anyMissing = true;
            else delete next.anyMissing;
            change(next);
          }}
        />
      )}
    </>
  );
}
