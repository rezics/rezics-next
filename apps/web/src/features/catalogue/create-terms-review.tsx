import { ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, type ReactNode } from 'react';
import { isLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import type { InitialSubject, TermDraft } from './create-subject';

export type EditCreateTerm = (language: string, field: keyof TermDraft) => (() => void) | undefined;

/** The multilingual identity in a prepared catalogue contribution. */
export function CreateTermsReview({
  terms,
  heading,
  locale,
  editTerm,
}: {
  terms: Pick<InitialSubject, 'labels' | 'descriptions' | 'aliases'>;
  heading: string;
  locale: string;
  editTerm?: EditCreateTerm;
}) {
  const id = useId();
  const options = { locale: isLocale(locale) ? locale : 'en' };
  const languages = new Set([
    ...Object.keys(terms.labels),
    ...Object.keys(terms.descriptions ?? {}),
    ...Object.keys(terms.aliases ?? {}),
  ]);
  const open = m.facts_review_open_field({}, options);
  const languageLabel = m.catalogue_create_language({}, options);
  const labels = {
    language: languageLabel,
    label: m.catalogue_create_label({}, options),
    description: m.catalogue_create_description({}, options),
    aliases: m.catalogue_create_aliases({}, options),
  };

  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3">
      <ContentItemHeading id={id} level={3} className="text-sm font-semibold">
        {heading}
      </ContentItemHeading>
      <ul className="min-w-0 space-y-3">
        {[...languages].map((language, index) => {
          const languageId = `${id}-language-${index}`;
          const label = terms.labels[language];
          const description = terms.descriptions?.[language];
          const aliases: readonly string[] | undefined = terms.aliases?.[language];
          const values: Record<keyof TermDraft, ReactNode> = {
            language: <bdi className="font-mono">{language}</bdi>,
            label: label && <bdi lang={language}>{label}</bdi>,
            description: description && <bdi lang={language}>{description}</bdi>,
            aliases: !!aliases?.length && (
              <ul lang={language} className="list-disc space-y-1 ps-5">
                {aliases.map((alias, position) => (
                  <li key={position} dir="auto">
                    {alias}
                  </li>
                ))}
              </ul>
            ),
          };
          return (
            <li key={language} className="min-w-0 rounded-xl bg-muted/30 p-3 sm:px-4">
              <dl className="space-y-3 [overflow-wrap:anywhere]">
                {(['language', 'label', 'description', 'aliases'] as const).map((field) => {
                  if (!values[field]) return null;
                  const edit = editTerm?.(language, field);
                  return (
                    <div key={field} className="min-w-0 space-y-1 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
                      <dt className="text-sm text-muted-foreground">{labels[field]}</dt>
                      <dd id={field === 'language' ? languageId : undefined} className="min-w-0 text-sm sm:col-start-1">
                        {values[field]}
                      </dd>
                      {editTerm && (
                        <dd className="min-w-0 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:self-center">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-auto min-h-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere] sm:max-w-48"
                            disabled={!edit}
                            onClick={edit}
                            aria-describedby={languageId}
                          >
                            {open} · {labels[field]}
                          </Button>
                        </dd>
                      )}
                    </div>
                  );
                })}
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
