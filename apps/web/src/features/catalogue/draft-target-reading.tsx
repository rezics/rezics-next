import { useState } from 'react';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { targetPeers } from './credit-fields';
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
  const peers = targetPeers(chosen);
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
      <bdi>{chosen.title || m.subject_value_unlabelled({}, { locale: locale as never })}</bdi>
      {(chosen.typeLabel || chosen.year != null) && (
        <span className="text-sm text-muted-foreground">
          {[chosen.typeLabel, chosen.year].filter((x) => x != null && x !== '').join(' · ')}
        </span>
      )}
      {(!chosen.title || peers.length > 0) && <ResourceIdentifier value={chosen.id} peers={peers} locale={locale} />}
    </span>
  );
}
