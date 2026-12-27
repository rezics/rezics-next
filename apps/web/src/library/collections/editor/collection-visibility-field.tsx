import { Field, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../../../paraglide/messages.js';
import type { CollectionVisibility } from '../../reads';

const visibilities = ['private', 'unlisted', 'public'] as const;

export function visibilityLabel(visibility: CollectionVisibility): string {
  if (visibility === 'public') return m.library_visibility_public();
  if (visibility === 'unlisted') return m.library_visibility_unlisted();
  return m.library_visibility_private();
}

export function VisibilityField({
  value,
  onChange,
  disabled = false,
  publication = false,
}: {
  value: CollectionVisibility | '';
  onChange: (value: CollectionVisibility) => void;
  disabled?: boolean;
  publication?: boolean;
}) {
  const legend = publication ? m.library_query_publication_visibility() : m.library_collection_visibility();
  return (
    <FieldSet className="gap-2" disabled={disabled}>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <RadioGroup
        aria-label={legend}
        disabled={disabled}
        value={value}
        onValueChange={(next) => onChange(next as CollectionVisibility)}
        className="gap-0"
      >
        {visibilities
          .filter((option) => !publication || option !== 'private')
          .map((option) => (
            <Field key={option} orientation="horizontal" className="min-h-11 items-center">
              <RadioGroupItem id={`collection-visibility-${option}`} value={option} />
              <FieldLabel
                htmlFor={`collection-visibility-${option}`}
                className="min-h-11 cursor-pointer items-center py-1"
              >
                <span className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(6rem,auto)_1fr]">
                  <strong className="font-semibold">{visibilityLabel(option)}</strong>{' '}
                  <span className="font-normal text-muted-foreground">{visibilityNote(option)}</span>
                </span>
              </FieldLabel>
            </Field>
          ))}
      </RadioGroup>
    </FieldSet>
  );
}

export function visibilityNote(visibility: CollectionVisibility): string {
  if (visibility === 'public') return m.library_visibility_public_note();
  if (visibility === 'unlisted') return m.library_visibility_unlisted_note();
  return m.library_visibility_private_note();
}
