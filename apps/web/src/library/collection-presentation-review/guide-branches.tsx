import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import type { CollectionMember } from '../reads';
import { displayLibraryTitle } from '../title';
import { guideBranchesCopy } from './guide-branches-copy';

type GuideEntry = {
  occurrence: string;
  subjectId: string;
  title: string;
  lang: string | undefined;
  edition: boolean;
  workId: string | undefined;
};

type GuideRole = 'required' | 'optional';

/** Read the returned occurrence and its disclosed facts as one unit. */
function guideEntries(members: readonly CollectionMember[], locale: Locale): GuideEntry[] {
  return members.flatMap((member) => {
    const subject = member.subject;
    if (!subject) return [];
    const title = displayLibraryTitle(subject.label, locale);
    const edition = subject.type === 'bf:Instance' || subject.types.includes('bf:Instance');
    const facts = edition ? member.facts?.['schema:exampleOfWork'] : undefined;
    const work = facts?.length === 1 ? facts[0] : undefined;
    return [
      {
        occurrence: member.id,
        subjectId: subject.id,
        title: title.text || m.subject_value_unlabelled({}, { locale }),
        lang: title.lang,
        edition,
        workId: work?.kind === 'item' && work.id ? work.id : undefined,
      },
    ];
  });
}

function GuideEntryLink({ entry, locale }: { entry: GuideEntry; locale: Locale }) {
  return (
    <a
      href={subjectHref({ id: entry.subjectId, label: entry.title }, locale).href}
      lang={entry.lang}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
    >
      {entry.title}
      <span className="sr-only"> — {m.books_catalogue_new_tab({}, { locale })}</span>
    </a>
  );
}

export function GuideBranches({ members, scope }: { members: readonly CollectionMember[]; scope: string }) {
  const locale = getLocale();
  const entries = guideEntries(members, locale);
  if (!entries.length) return null;
  // A reorder keeps this draft. Replaced occurrences or disclosed edition evidence retire it.
  const source = entries.map((entry) => JSON.stringify([entry.occurrence, entry.subjectId, entry.workId])).sort();
  return <GuidePreview key={JSON.stringify([scope, locale, source])} entries={entries} locale={locale} />;
}

function GuidePreview({ entries, locale }: { entries: readonly GuideEntry[]; locale: Locale }) {
  const id = useId();
  const copy = guideBranchesCopy[locale];
  const [selectedOccurrence, setSelectedOccurrence] = useState('');
  const [roles, setRoles] = useState(() => new Map<string, GuideRole>());
  const selected = entries.find((entry) => entry.occurrence === selectedOccurrence) ?? entries[0];
  if (!selected) return null;

  const required = entries.filter((entry) => roles.get(entry.occurrence) === 'required');
  const optional = entries.filter((entry) => roles.get(entry.occurrence) === 'optional');
  const orderLabel = new Intl.NumberFormat(locale);

  function setRole(occurrence: string, value: string) {
    setRoles((current) => {
      const next = new Map(current);
      if (value === 'required' || value === 'optional') next.set(occurrence, value);
      else next.delete(occurrence);
      return next;
    });
  }

  return (
    <details className="min-w-0 border-t border-border pt-4" data-reading-guide-preview>
      <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {copy.heading}
      </summary>
      <div className="min-w-0 space-y-4 pt-3">
        <p className="text-sm text-muted-foreground">{copy.help}</p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-entry`}>{copy.entry}</FieldLabel>
            <NativeSelect
              id={`${id}-entry`}
              className="w-full min-w-0"
              value={selected.occurrence}
              onChange={(event) => setSelectedOccurrence(event.currentTarget.value)}
            >
              {entries.map((entry, index) => (
                <NativeSelectOption key={entry.occurrence} value={entry.occurrence} lang={entry.lang}>
                  {orderLabel.format(index + 1)}. {entry.title}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field className="min-w-0 gap-2">
            <FieldLabel htmlFor={`${id}-role`}>{copy.role}</FieldLabel>
            <NativeSelect
              id={`${id}-role`}
              className="w-full min-w-0"
              value={roles.get(selected.occurrence) ?? ''}
              onChange={(event) => setRole(selected.occurrence, event.currentTarget.value)}
            >
              <NativeSelectOption value="">{m.library_progress_episodes_unmarked({}, { locale })}</NativeSelectOption>
              <NativeSelectOption value="required">{copy.required}</NativeSelectOption>
              <NativeSelectOption value="optional">{copy.optional}</NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
        {!required.length && !optional.length ? <p className="text-sm text-muted-foreground">{copy.empty}</p> : null}
        {required.length ? (
          <section aria-labelledby={`${id}-required`} className="space-y-2">
            <h5 id={`${id}-required`} className="font-medium">
              {copy.required}
            </h5>
            <ol className="list-decimal space-y-1 ps-5">
              {required.map((entry) => (
                <li key={entry.occurrence}>
                  <GuideEntryLink entry={entry} locale={locale} />
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {optional.length ? (
          <section aria-labelledby={`${id}-optional`} className="space-y-2">
            <h5 id={`${id}-optional`} className="font-medium">
              {copy.optional}
            </h5>
            <ul className="list-disc space-y-1 ps-5">
              {optional.map((entry) => {
                const alternateTo = entry.workId
                  ? required.find((item) => item.workId === entry.workId && item.subjectId !== entry.subjectId)
                  : undefined;
                return (
                  <li key={entry.occurrence}>
                    <GuideEntryLink entry={entry} locale={locale} />
                    {alternateTo ? (
                      <p className="space-x-2 text-sm text-muted-foreground">
                        <span>{copy.sameWorkRequired}</span>
                        <GuideEntryLink entry={alternateTo} locale={locale} />
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {entries.some((entry) => entry.edition && !entry.workId) ? (
          <p className="text-sm text-muted-foreground">{copy.missingWork}</p>
        ) : null}
      </div>
    </details>
  );
}
