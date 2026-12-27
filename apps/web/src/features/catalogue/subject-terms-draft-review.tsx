import type { MouseEvent } from 'react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import type { TermEdit, TermField } from './subject-terms';

export type DraftDestination = { field: TermField; aliasIndex?: number };

const actionClassName = 'ui-control min-w-0 justify-start text-start';

export function TermsDraftReview({
  id,
  edits,
  language,
  locale,
  busy,
  locked,
  fieldLabel,
  tagLabel,
  onReach,
}: {
  id: string;
  edits: readonly { tag: string; field: TermField; edit: TermEdit }[];
  language: string;
  locale: string;
  busy: boolean;
  locked: boolean;
  fieldLabel: (field: TermField) => string;
  tagLabel: (tag: string) => string;
  onReach: (event: MouseEvent<HTMLButtonElement>, tag: string, destination: DraftDestination) => void;
}) {
  const options = { locale: isLocale(locale) ? locale : getLocale() };
  const value = (tag: string, text: string) =>
    text.trim() ? (
      <bdi lang={tag} className="min-w-0 whitespace-pre-wrap wrap-anywhere">
        {text}
      </bdi>
    ) : (
      <em className="text-muted-foreground">{m.rwaliasentry_blank({}, options)}</em>
    );
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <ContentItemHeading
        id={id}
        tabIndex={-1}
        className="scroll-mt-24 font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-ring"
      >
        {m.catalogue_terms_unsaved_languages({}, options)}
      </ContentItemHeading>
      {edits.length ? (
        <ul className="min-w-0 divide-y divide-border text-sm">
          {edits.map(({ tag, field, edit }) => (
            <li
              key={`${tag}/${field}`}
              className="grid min-w-0 items-start gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4"
            >
              <Button
                className={`${actionClassName} max-w-full justify-self-start whitespace-normal wrap-anywhere`}
                type="button"
                variant={language === tag ? 'secondary' : 'outline'}
                disabled={busy}
                aria-pressed={language === tag}
                onClick={(event) => onReach(event, tag, { field })}
              >
                {tagLabel(tag)}: {fieldLabel(field)}
              </Button>
              {edit.mode === 'remove' ? (
                <p className="py-1.5 text-muted-foreground">{m.rwaliasentry_removal({}, options)}</p>
              ) : field === 'aliases' ? (
                <ol className="flex min-w-0 flex-wrap gap-1">
                  {edit.value.split('\n').map((alias, aliasIndex) => (
                    <li key={aliasIndex} className="min-w-0 max-w-full">
                      <Button
                        size="sm"
                        className="ui-control-sm min-w-0 justify-start flex-wrap gap-x-2 px-2 text-start"
                        type="button"
                        variant="ghost"
                        disabled={locked}
                        onClick={(event) => onReach(event, tag, { field, aliasIndex })}
                      >
                        <span className="text-muted-foreground tabular-nums">
                          <span className="sr-only">{tagLabel(tag)} </span>
                          {m.rwaliasentry_line({ line: String(aliasIndex + 1) }, options)}
                        </span>
                        {value(tag, alias)}
                      </Button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="min-w-0 py-1.5">{value(tag, edit.value)}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{m.catalogue_terms_no_edits({}, options)}</p>
      )}
    </section>
  );
}
