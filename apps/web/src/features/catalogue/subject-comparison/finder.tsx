import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { useState } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { distinguishTargets } from '../credit-fields';
import { findEntries, type Match } from './lookup';

type Props = {
  locale: string;
  label: string;
  input: string;
  current: () => boolean;
  choose: (item: Match) => void;
  disabled?: boolean;
  exclude?: readonly string[];
};

/** The same public choices and rejection messages serve setup and replacement. */
export function ComparisonFinder({ locale, label, input, choose, current, disabled = false, exclude }: Props) {
  const o = { locale: locale as never };
  const [notice, setNotice] = useState<string>();
  const search: EntityPickerSearch = async (text, signal) => {
    const result = await findEntries(text, locale, signal);
    signal.throwIfAborted();
    if (!current()) return [];
    if (result.kind !== 'ready') {
      setNotice(
        result.kind === 'limit'
          ? m.library_copy_lookup_limit({}, o)
          : result.kind === 'invalid'
            ? m.subject_compare_invalid({}, o)
            : result.kind === 'unavailable'
              ? m.subject_compare_unavailable({}, o)
              : undefined,
      );
      throw new Error('Comparison lookup unavailable');
    }
    const items = distinguishTargets(result.items);
    setNotice(
      result.incomplete
        ? m.subject_compare_incomplete({}, o)
        : items.some((item) => item.distinction?.preview)
          ? m.subject_compare_ambiguous({}, o)
          : undefined,
    );
    if (result.incomplete && !result.items.length) throw new Error('Incomplete comparison lookup');
    return items;
  };
  return (
    <div className="min-w-0 space-y-2" onChange={() => setNotice(undefined)}>
      <EntityPicker
        multiple={false}
        inlineResults
        disabled={disabled}
        inputId={input}
        label={label}
        placeholder={m.subject_compare_hint({}, o)}
        search={search}
        src={coverSrc}
        value={[]}
        onValueChange={([choice]) => {
          if (!choice || !current()) return;
          if (exclude?.includes(choice.id)) {
            setNotice(m.subject_compare_equal({}, o));
            return;
          }
          choose(choice);
        }}
        className="[&_[role=option]_.line-clamp-2]:line-clamp-none"
      />
      {!disabled && notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
