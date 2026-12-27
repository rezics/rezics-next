import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { useState } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { distinguishTargets } from '../credit-fields';
import { entryFeedback, type EntryFeedback } from '../entry-lookup';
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
  const [feedback, setFeedback] = useState<EntryFeedback>();
  const search: EntityPickerSearch = async (text, signal) => {
    const result = await findEntries(text, locale, signal);
    signal.throwIfAborted();
    if (!current()) return [];
    const message = entryFeedback(result, locale);
    if (result.kind !== 'ready') {
      setFeedback(result.kind === 'unavailable' ? { notice: m.subject_compare_unavailable({}, o) } : message);
      if (message?.validation) return [];
      throw new Error('Comparison lookup unavailable');
    }
    const items = distinguishTargets(result.items);
    const namesakes = items.some((item) => item.distinction?.preview);
    setFeedback(message ?? (namesakes ? { notice: m.subject_compare_ambiguous({}, o) } : undefined));
    return items;
  };
  return (
    <div className="min-w-0 space-y-2" onChange={() => setFeedback(undefined)}>
      <EntityPicker
        multiple={false}
        inlineResults
        disabled={disabled}
        inputId={input}
        validationMessage={feedback?.validation}
        label={label}
        placeholder={m.subject_compare_hint({}, o)}
        search={search}
        src={coverSrc}
        value={[]}
        onValueChange={([choice]) => {
          if (!choice || !current()) return;
          if (exclude?.includes(choice.id)) {
            setFeedback({ notice: m.subject_compare_equal({}, o) });
            return;
          }
          choose(choice);
        }}
        className="[&_[role=option]_.line-clamp-2]:line-clamp-none"
      />
      {!disabled && feedback?.notice && (
        <p role="status" className="text-sm">
          {feedback.notice}
        </p>
      )}
    </div>
  );
}
