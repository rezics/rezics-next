import { CatalogueNameFields } from './catalogue-name-fields';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { CreateSubjectLanguageRemove } from './create-subject-language-remove';
import type { TermDraft } from './create-subject';
import { createSubjectGuidance } from './create-subject-guidance';
import type { PublicationCorrection, PublicationTerm } from './publication-editor-guidance';
import { publicationTermControl } from './publication-editor-guidance';

const actionClassName = 'ui-control text-center';

export function PublicationTerms({
  id,
  terms,
  locale,
  disabled,
  errors,
  onChange,
  onAdd,
  onRemove,
}: {
  id: string;
  terms: PublicationTerm[];
  locale: string;
  disabled: boolean;
  errors: PublicationCorrection[];
  onChange: (id: number, field: keyof TermDraft, value: string) => void;
  onAdd: () => void;
  onRemove: (id: number) => boolean;
}) {
  const o = { locale: locale as never };
  const invalid = (target: string) => errors.some((error) => error.target === target);
  const message = (target: string, field: keyof TermDraft, index: number) =>
    errors
      .filter((error) => error.target === target)
      .map(
        (error) =>
          error.instruction ||
          createSubjectGuidance(
            { pointer: '', code: 'invalid_format' },
            field,
            { type: '', rows: terms, index },
            locale,
          ),
      )
      .filter(Boolean)
      .join(' ');
  return (
    <div className="min-w-0 space-y-4">
      {terms.map((term, index) => {
        const rowId = `${id}-${term.id}`;
        return (
          <fieldset key={term.id} id={rowId} className="min-w-0 space-y-3 border-t border-border pt-3">
            <legend className="max-w-full pe-3 text-sm font-semibold">
              {m.catalogue_create_terms({}, o)}
              {terms.length > 1 && <span className="ms-2 tabular-nums text-muted-foreground">{index + 1}</span>}
            </legend>
            <CatalogueNameFields
              term={term}
              locale={locale}
              additional={index > 0}
              bounded
              control={(field) => publicationTermControl(id, field, term.id)}
              feedback={(target, field) => ({ error: invalid(target) ? message(target, field, index) : undefined })}
              onChange={(field, value) => onChange(term.id, field, value)}
            />
            {terms.length > 1 && (
              <CreateSubjectLanguageRemove
                locale={locale}
                populated={!!(term.language || term.label || term.description || term.aliases)}
                rowId={rowId}
                focusId={
                  terms[index + 1] ? publicationTermControl(id, 'language', terms[index + 1]!.id) : `${id}-add-language`
                }
                disabled={disabled}
                onRemove={() => onRemove(term.id)}
              />
            )}
          </fieldset>
        );
      })}
      <Button
        id={`${id}-add-language`}
        className={actionClassName}
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={onAdd}
      >
        {m.catalogue_create_add_language({}, o)}
      </Button>
    </div>
  );
}
