import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { originalLanguage } from '../../subject/language';
import { subjectViewHref } from '../../subject/subject-href';
import type { Subject, Related } from '../../subject/read-contract';
import { sourceFact } from '../catalogue/source-fields';
import { SourceFactValue } from '../catalogue/source-value';
import { referencePresentation } from '../catalogue/subject-bibliography';
import { publicSourceStatements } from '../catalogue/subject-sources';
import { valueEvidenceHref } from '../catalogue/value-evidence';
import { contextHref, selectionLabel } from './context-navigation';
import { pageText, PlainLink, type Stmt } from './shared';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import { SUMMARY_PROPERTY } from './subject-summary-reading/contract';

type Reading = {
  subject: Subject;
  related: Related;
  properties: Release['properties'] | undefined;
  title: string;
  locale: string;
  context: SelectedContext | undefined;
  realm: string | undefined;
  shelf: string | undefined;
};

export const RealmReading = createContext<Reading | undefined>(undefined);

function fieldLabel(reading: Reading, id: string) {
  return pageText(reading.related[id]?.labels ?? reading.properties?.[id]?.labels, reading.locale);
}

/** Keep the value pointer separate from the shelf. Both are rechecked against a fresh observation. */
function useSourceAddress(reading: Reading, statement: Stmt) {
  const { subject, title, locale, realm, shelf, context } = reading;
  const base = contextHref(subjectViewHref({ id: subject.id, label: title }, locale, 'sources'), realm);
  const scope = useMemo(() => ({}), [subject, title, locale, realm, shelf, context, statement]);
  const [exact, setExact] = useState<{ scope: object; href: string }>();
  useEffect(() => {
    // A verified Global fallback can open its current bibliography, never the former Realm's value.
    if (realm && context?.population.kind !== 'realm') return;
    let live = true;
    void valueEvidenceHref(
      { id: subject.id, title: { text: title }, context: subject.context, statement },
      locale,
      realm,
    )
      .then((href) => {
        if (live && href) setExact({ scope, href });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [scope, title, subject, context, statement, locale, realm]);
  const href = exact?.scope === scope ? exact.href : base;
  return shelf ? withSubjectVisitReturn(href, shelf, locale) : href;
}

function CurrentField({ reading, statement, label }: { reading: Reading; statement: Stmt; label: string }) {
  const { subject, related, locale, context } = reading;
  const o = { locale: locale as never };
  const href = useSourceAddress(reading, statement);
  const property = statement.property.id;
  const [fact] = sourceFact(statement, related, (id) => fieldLabel(reading, id), true);
  if (!fact) return null;
  const choice = context?.population.kind === 'realm' && subject.statementSelections?.[statement.id];
  const status =
    subject.context === PAGE_GLOBAL_CONTEXT
      ? m.subject_context_global({}, o)
      : choice
        ? selectionLabel(choice, locale)
        : undefined;
  const citation = fact.citations[0];
  const values = { related, locale, link: PlainLink };
  return (
    <div
      data-slot="realm-field-source"
      className="mt-3 min-w-0 border-s-2 border-border ps-3 text-sm leading-relaxed wrap-anywhere"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-muted-foreground">{label}</span>
        {status && <span className="font-medium">{status}</span>}
        {property !== SUMMARY_PROPERTY && <SourceFactValue {...values} fact={fact} />}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-muted-foreground">
        <div className="min-w-0">
          {citation ? referencePresentation(citation, values).heading : m.rwreading_no_citation({}, o)}
        </div>
        <a
          className="ui-touch-target inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-4"
          href={href}
        >
          {m.rwreading_sources({}, o)}
        </a>
      </div>
    </div>
  );
}

/** Mount with the revealed passage. Changing language, selection or spoiler state retires it too. */
export function RealmSynopsisSource({ id, statement }: { id: string; statement: Stmt }) {
  const reading = useContext(RealmReading);
  if (
    !reading ||
    id !== reading.subject.id ||
    statement.property.id !== SUMMARY_PROPERTY ||
    !reading.subject.statements[SUMMARY_PROPERTY]?.some((entry) => entry.id === statement.id)
  )
    return null;
  return (
    <CurrentField
      reading={reading}
      statement={statement}
      label={m.subject_about({}, { locale: reading.locale as never })}
    />
  );
}

/** Only name disclosed fields. A missing row alone cannot prove either a suppression or inheritance. */
export function RealmReadingNote() {
  const reading = useContext(RealmReading);
  if (!reading || reading.context?.population.kind !== 'realm') return null;
  const { subject, locale } = reading;
  const o = { locale: locale as never };
  const states = Object.entries(subject.resolution ?? {});
  const hidden = states.find(
    ([property, status]) =>
      status === 'suppressed' && (property === SUMMARY_PROPERTY || fieldLabel(reading, property).text),
  );
  let notice: string | undefined;
  if (hidden) {
    const field = hidden[0] === SUMMARY_PROPERTY ? m.subject_about({}, o) : fieldLabel(reading, hidden[0]).text;
    if (field) notice = m.rwreading_hidden({ field }, o);
  } else if (subject.resolution && !Object.values(subject.statements).some((entries) => entries.length)) {
    notice = states.some(([, status]) => status === 'unresolved')
      ? m.rwreading_unresolved({}, o)
      : m.rwreading_empty({}, o);
  }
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
      const label = fieldLabel(reading, property).text;
      if (!label) continue;
      choice = { statement: selected, label };
      if (rows[selected.id] === 'replace') break;
    }
  }
  if (!choice && !notice) return null;
  return (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
      {choice && <CurrentField reading={reading} {...choice} />}
      {notice && <p className="text-muted-foreground">{notice}</p>}
    </div>
  );
}
