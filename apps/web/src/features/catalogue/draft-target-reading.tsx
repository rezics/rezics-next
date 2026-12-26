import { useState } from 'react';
import { entityPickerDistinction, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { TargetDistinction } from './credit-fields';
import { useStatementReading, type StatementReadingPort } from './statement-reading';

/** Keep only deliberate choices for the current reading. Never feed search labels to a current assertion or a command. */
export function useDraftTargetReading(scope: unknown, locale: string) {
  const original = useStatementReading();
  const [state, setState] = useState({ scope, locale, choices: new Map<string, EntityPickerSubject>() });
  const current = state.scope === scope && state.locale === locale;
  if (!current) setState({ scope, locale, choices: new Map() });
  const reading: StatementReadingPort = {
    hasChosenTarget: (id) => current && state.choices.has(id),
    renderValue(props) {
      const { property, value } = props.snak;
      if (
        !current ||
        property.data_type !== 'wikibase-item' ||
        value.type !== 'value' ||
        typeof value.content !== 'string'
      )
        return original.renderValue(props);
      const chosen = state.choices.get(value.content);
      if (!chosen || Object.hasOwn(props.related, chosen.id)) return original.renderValue(props);
      return <DraftTargetLabel chosen={chosen} locale={locale} />;
    },
  };
  return {
    reading,
    pick(choice: EntityPickerSubject) {
      setState((previous) =>
        previous.scope === scope && previous.locale === locale
          ? { ...previous, choices: new Map(previous.choices).set(choice.id, choice) }
          : previous,
      );
    },
  };
}

export function DraftTargetLabel({ chosen, locale }: { chosen: EntityPickerSubject; locale: string }) {
  const preview = entityPickerDistinction(chosen)?.preview;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
      <bdi>{chosen.title || m.subject_value_unlabelled({}, { locale: locale as never })}</bdi>
      {(chosen.typeLabel || chosen.year != null) && (
        <span className="text-sm text-muted-foreground">
          {[chosen.typeLabel, chosen.year].filter((x) => x != null && x !== '').join(' · ')}
        </span>
      )}
      {(!chosen.title || preview) && <ResourceIdentifier value={chosen.id} preview={preview} locale={locale} />}
    </span>
  );
}

/** Render one prepared value at a time, including credit roles and reference parts. */
export function reviewedTargetReading(
  reading: StatementReadingPort,
  picked: Record<string, EntityPickerSubject> | undefined,
  locale: string,
  admits?: (property: string, type: string) => boolean,
): StatementReadingPort {
  return {
    renderValue(props) {
      const { property, value } = props.snak;
      if (property.data_type !== 'wikibase-item' || value.type !== 'value' || typeof value.content !== 'string')
        return reading.renderValue(props);
      const id = value.content;
      const target = picked?.[id];
      const type = target?.types.find((type) => !admits || admits(property.id, type));
      const named = target?.id === id && !!target.title && (!admits || !!type);
      const related = named ? { [id]: { labels: { [locale]: target.title }, ...(type && { type }) } } : {};
      const content = reading.renderValue({ ...props, related });
      if (named && !entityPickerDistinction(target)) return content;
      return (
        <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
          {content}
          {named ? (
            <TargetDistinction target={target} locale={locale} />
          ) : (
            <ResourceIdentifier value={id} locale={locale} />
          )}
        </span>
      );
    },
  };
}
