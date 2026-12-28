import { originalLanguage } from '../../subject/language';
import type { Subject } from '../../subject/read-contract';
import type { Stmt } from '../pages/reading-values';
import { SUMMARY_PROPERTY } from '../pages/subject-summary-reading/contract';
import { publicSourceStatements } from './source-statements';

/** Choose the disclosed replacement or inherited field to explain alongside a Realm reading. */
export function realmSourceChoice(subject: Subject, locale: string, labelFor: (property: string) => string) {
  const rows = subject.statementSelections;
  let choice: { statement: Stmt; label: string } | undefined;
  // The synopsis publishes its own exact choice below the passage. A different replacement still matters.
  if (rows) {
    const original = originalLanguage(subject);
    for (const [property, entries] of Object.entries(subject.statements)) {
      if (property === SUMMARY_PROPERTY) continue;
      const candidates = publicSourceStatements(subject, property, entries as Stmt[], locale, original);
      const selected =
        candidates.find((item) => rows[item.id] === 'replace') ??
        (!choice &&
          !subject.statements[SUMMARY_PROPERTY]?.length &&
          candidates.find((item) => rows[item.id] === 'inherit'));
      if (!selected || ['document', 'media'].includes(selected.property.data_type)) continue;
      const label = labelFor(property);
      if (!label) continue;
      choice = { statement: selected, label };
      if (rows[selected.id] === 'replace') break;
    }
  }
  return choice;
}
