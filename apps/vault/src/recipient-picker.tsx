import type { View } from '@rezics/vault';
import { ChoiceField } from '@rezics/ui/choice-field';
import { access } from './messages';
import { searchPrefixes } from './references';
import { Field } from './ui';

// The service looks up one exact profile. Offer only recipients from the owner's
// existing shares in this scope, without searching a directory or reusing rights.
function recipients(views: readonly View[]) {
  const profiles = new Map<string, string>();
  for (const view of views) {
    const { owner, members } = view.directory;
    const titles = new Map(
      view.heads.filter((row) => !row.redacted && !row.destroyed).map((row) => [row.item, row.value.title]),
    );
    for (const { id, item, emergency } of members) {
      if (id === owner || emergency || profiles.has(id)) continue;
      const context = item ? (titles.get(item) ?? access.item) : access.whole;
      profiles.set(id, views.length > 1 ? view.name + ' / ' + context : context);
    }
  }
  return profiles;
}

export function RecipientPicker({
  views,
  name,
  label,
  selection,
  onSelect,
  disabled,
  problem,
  clear,
}: {
  views: readonly View[];
  name: string;
  label: string;
  selection: string;
  onSelect: (selection: string) => void;
  disabled: boolean;
  problem?: string | undefined;
  clear?: () => void;
}) {
  const profiles = recipients(views);
  const prefixes = searchPrefixes([...profiles.keys()]);
  const manual = !profiles.size || selection === 'new';
  return (
    <>
      {!!profiles.size && (
        <ChoiceField
          label={access.choose}
          name={manual ? undefined : name}
          required
          disabled={disabled}
          value={manual ? 'new' : profiles.has(selection) ? selection : ''}
          onValueChange={onSelect}
          items={[
            { value: '', label: access.known, disabled: true },
            ...[...profiles].map(([value, scope]) => ({ value, label: prefixes.get(value) + ' · ' + scope })),
            { value: 'new', label: access.another },
          ]}
        />
      )}
      {manual && (
        <Field
          name={name}
          label={label}
          disabled={disabled}
          required
          hint={access.help}
          problem={problem}
          onChange={clear}
        />
      )}
    </>
  );
}
