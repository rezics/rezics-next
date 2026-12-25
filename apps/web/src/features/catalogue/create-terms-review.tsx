import { ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { Pencil } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { isLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import type { InitialSubject, TermDraft } from './create-subject';

export type EditCreateTerm = (language: string, field: keyof TermDraft) => (() => void) | undefined;

export function CreateReviewEdit({
  label,
  descriptionId,
  edit,
}: {
  label: string;
  descriptionId?: string;
  edit: (() => void) | undefined;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 text-muted-foreground hover:text-foreground"
      aria-label={label}
      aria-describedby={descriptionId}
      title={label}
      disabled={!edit}
      onClick={edit}
    >
      <Pencil aria-hidden className="size-4" />
    </Button>
  );
}

/** The multilingual identity in a prepared catalogue contribution. */
export function CreateTermsReview({
  terms,
  titleLabel,
  heading,
  locale,
  editTerm,
}: {
  terms: Pick<InitialSubject, 'labels' | 'descriptions' | 'aliases'>;
  heading: string;
  titleLabel?: string;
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
    label: titleLabel ?? m.catalogue_create_label({}, options),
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
            <li key={language} className="@container min-w-0 rounded-xl bg-muted/30 py-1 ps-3 pe-1">
              <dl className="divide-y divide-border/60 [overflow-wrap:anywhere]">
                {(['language', 'label', 'description', 'aliases'] as const).map((field) => {
                  if (!values[field]) return null;
                  const edit = editTerm?.(language, field);
                  return (
                    <div
                      key={field}
                      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-1 @lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] @lg:gap-x-4"
                    >
                      <dt className="text-sm text-muted-foreground">{labels[field]}</dt>
                      <dd
                        id={field === 'language' ? languageId : undefined}
                        className="col-start-1 min-w-0 text-sm @lg:col-start-2"
                      >
                        {values[field]}
                      </dd>
                      {editTerm && (
                        <dd className="col-start-2 row-span-2 row-start-1 self-start @lg:col-start-3 @lg:row-span-1">
                          <CreateReviewEdit
                            label={`${open} · ${labels[field]}`}
                            descriptionId={languageId}
                            edit={edit}
                          />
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
