import { StatementReferenceGroups } from './statement-reference-groups';
import { pickText } from '@rezics/composition';
import { checkDocument } from '@rezics/document';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { DocumentBody } from '../../document-body';
import { m } from '../../paraglide/messages.js';
import { DefinitionMeaning } from './definition-meaning';
import { recipeEvidenceChanges, type RecipeProperty } from './recipe-editor';
import type { InitialSubject } from './create-subject';
import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { PartValue, type StatementFieldsRead } from './statement-editor-view';
import type { SnakInput, StatementInput } from './statement-editor';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { StatementSummary, StatementTechnicalDetails } from './statement-summary';

type ReviewStatement = Omit<StatementInput, 'rank'> & { rank?: StatementInput['rank'] | 'deprecated' };

const wrap =
  'ui-control relative z-10 inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type RecipeReviewRow = {
  id: string;
  statement: StatementInput;
  definition: RecipeProperty;
  original?: boolean | undefined;
  source?: ReviewStatement | undefined;
};

// Authored evidence and comparison entries stay local; ordinary assertions use StatementSummary.
function RecipeEvidencePart({ part, read, locale }: { part: SnakInput; read: StatementFieldsRead; locale: string }) {
  const label = pickText(read.release.properties[part.property.id]?.labels ?? {}, locale);
  return (
    <div className="min-w-0 space-y-1">
      <dt lang={label.lang ?? undefined} className="text-muted-foreground">
        {label.text || part.property.id}
      </dt>
      <dd className="min-w-0 space-y-1">
        <PartValue part={part} read={read} locale={locale} />
      </dd>
    </div>
  );
}

function RecipeReferenceGroup({
  group,
  read,
  locale,
}: {
  group: StatementInput['references'][number];
  read: StatementFieldsRead;
  locale: string;
}) {
  return group.parts.length ? (
    <dl className="min-w-0 space-y-2">
      {group.parts.map((part, index) => (
        <RecipeEvidencePart key={index} part={part} read={read} locale={locale} />
      ))}
    </dl>
  ) : (
    <p className="text-muted-foreground">{m.facts_reuse_empty({}, { locale: locale as never })}</p>
  );
}

function RecipeAuthoredPreview({ statement, locale }: { statement: ReviewStatement; locale: string }) {
  const o = { locale: locale as never };
  const content = statement.value.type === 'value' ? statement.value.content : undefined;
  const authored =
    content && typeof content === 'object' && !Array.isArray(content)
      ? (content as { language?: string; licence?: string; document?: unknown; digest?: string })
      : undefined;
  const document = authored?.document;
  const stored = typeof document === 'string' && typeof authored?.digest === 'string';
  if (!authored) return <p className="text-sm text-muted-foreground">{m.correction_error_required({}, o)}</p>;
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <dl className="min-w-0 space-y-3 text-sm">
        <div className="min-w-0 space-y-1">
          <dt className="text-muted-foreground">{m.catalogue_create_language({}, o)}</dt>
          <dd className="min-w-0">
            {typeof authored.language === 'string' && authored.language
              ? authored.language
              : m.correction_error_required({}, o)}
          </dd>
        </div>
        {(!stored || authored.licence) && (
          <div className="min-w-0 space-y-1">
            <dt className="text-muted-foreground">{m.subject_source_licence({}, o)}</dt>
            <dd className="min-w-0">
              {typeof authored.licence === 'string' && authored.licence
                ? authored.licence
                : m.correction_error_required({}, o)}
            </dd>
          </div>
        )}
      </dl>
      {stored ? (
        <p className="text-muted-foreground">{m.candidate_value_unavailable({}, o)}</p>
      ) : checkDocument(document) ? (
        <DocumentBody document={document} locale={locale} />
      ) : (
        <p role="status" className="text-sm">
          {m.correction_error_invalid_format({}, o)} {m.recipe_method_help({}, o)}
        </p>
      )}
    </div>
  );
}

function RecipeAssertionPreview({
  statement,
  definition,
  read,
  locale,
  original,
}: {
  statement: ReviewStatement;
  definition: RecipeProperty;
  read: StatementFieldsRead;
  locale: string;
  original?: boolean | undefined;
}) {
  const o = { locale: locale as never };
  if (definition.datatype !== 'document')
    return (
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <StatementSummary statement={statement} read={read} locale={locale} />
      </div>
    );
  const label = pickText(definition.labels, locale);
  return (
    <div className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="min-w-0 space-y-1">
        <p lang={label.lang ?? undefined} className="font-medium">
          {label.text || statement.property.id}
        </p>
      </div>
      <RecipeAuthoredPreview statement={statement} locale={locale} />
      {original !== undefined && (
        <p className="min-w-0 font-medium">
          {original ? m.recipe_original({}, o) : m.correction_error_required({}, o)}
        </p>
      )}
      {(statement.qualifiers ?? []).length > 0 && (
        <div className="min-w-0 space-y-2">
          <p className="font-medium">{m.correction_qualifiers({}, o)}</p>
          <ol className="min-w-0 space-y-3">
            {(statement.qualifiers ?? []).map((part, index) => (
              <li key={index} className="min-w-0 space-y-1 border-s-2 border-border ps-3">
                <p className="text-muted-foreground">
                  {m.correction_qualifiers({}, o)} {index + 1}
                </p>
                <dl>
                  <RecipeEvidencePart part={part} read={read} locale={locale} />
                </dl>
              </li>
            ))}
          </ol>
        </div>
      )}
      {statement.references.length > 0 && (
        <div className="min-w-0 space-y-2">
          <p className="font-medium">{m.correction_references({}, o)}</p>
          <StatementReferenceGroups
            showPropertyIds={false}
            references={statement.references}
            locale={locale}
            label={(id) => pickText(read.release.properties[id]?.labels ?? {}, locale)}
            value={(part) => <PartValue part={part} read={read} locale={locale} />}
          />
        </div>
      )}
      <NativeDisclosure label={m.catalogue_creation_technical_details({}, o)} className="text-xs text-muted-foreground">
        <StatementTechnicalDetails statement={statement} release={read.release} locale={locale} />
      </NativeDisclosure>
      {statement.rank && statement.rank !== 'normal' && (
        <p>{statement.rank === 'preferred' ? m.candidate_rank_preferred({}, o) : m.changes_rank_deprecated({}, o)}</p>
      )}
    </div>
  );
}

export function RecipeCreateReview({
  terms,
  rows,
  read,
  locale,
  stale,
  editTerm,
  onJump,
}: {
  terms: Pick<InitialSubject, 'labels' | 'descriptions' | 'aliases'>;
  rows: RecipeReviewRow[];
  read: StatementFieldsRead;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  onJump: (target: string) => void;
}) {
  const o = { locale: locale as never };
  return (
    <section className="min-w-0 space-y-5 [overflow-wrap:anywhere]" aria-label={m.recipe_review_title({}, o)}>
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.recipe_review_title({}, o)}
      </ContentItemHeading>
      <p className="max-w-prose text-sm text-muted-foreground">{m.recipe_review_intro({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.recipe_review_stale({}, o)}
        </p>
      )}
      <CreateTermsReview terms={terms} heading={m.catalogue_create_terms({}, o)} locale={locale} editTerm={editTerm} />
      <div className="min-w-0 divide-y divide-border">
        {rows.map((row) => {
          const label = pickText(row.definition.labels, locale);
          return (
            <ContentItemFrame key={row.id} as="div" className="min-w-0 space-y-3 py-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
                {label.text || row.statement.property.id}
              </ContentItemHeading>
              <p className="max-w-prose text-sm text-muted-foreground">
                <DefinitionMeaning values={row.definition.descriptions} locale={locale} />
              </p>
              <RecipeAssertionPreview
                statement={row.statement}
                definition={row.definition}
                read={read}
                locale={locale}
                original={row.original}
              />
              <Button type="button" variant="outline" className={wrap} onClick={() => onJump(row.id)}>
                {m.facts_review_open_field({}, o)}
              </Button>
            </ContentItemFrame>
          );
        })}
      </div>
    </section>
  );
}

export function RecipeCorrectionReview({
  row,
  read,
  locale,
  stale,
  onJump,
}: {
  row: RecipeReviewRow;
  read: StatementFieldsRead;
  locale: string;
  stale: boolean;
  onJump: (target: string, reference?: number) => void;
}) {
  const o = { locale: locale as never };
  const label = pickText(row.definition.labels, locale);
  const current = row.source;
  const groups = recipeEvidenceChanges(current?.references, row.statement.references);
  const changeLabel: Record<(typeof groups)[number]['change'], string> = {
    retained: m.recipe_evidence_retained({}, o),
    added: m.recipe_evidence_added({}, o),
    edited: m.recipe_evidence_edited({}, o),
    removed: m.recipe_evidence_removed({}, o),
  };
  return (
    <section
      className="@container min-w-0 space-y-4 [overflow-wrap:anywhere]"
      aria-label={m.recipe_review_statement({}, o)}
    >
      <ContentItemHeading level={3} className="text-base font-semibold" lang={label.lang ?? undefined}>
        {label.text || row.statement.property.id}
      </ContentItemHeading>
      <p className="max-w-prose text-sm text-muted-foreground">
        <DefinitionMeaning values={row.definition.descriptions} locale={locale} />
      </p>
      <p className="max-w-prose text-sm text-muted-foreground">{m.recipe_review_intro({}, o)}</p>
      {stale && (
        <p role="status" className="text-sm">
          {m.recipe_review_stale({}, o)}
        </p>
      )}
      <div className="grid min-w-0 gap-4 @2xl:grid-cols-2">
        <ContentItemFrame as="div" className="min-w-0 space-y-3">
          <h4 className="text-sm font-semibold text-muted-foreground">{m.recipe_review_current({}, o)}</h4>
          {current ? (
            <RecipeAssertionPreview
              statement={{ ...current, references: [] }}
              definition={row.definition}
              read={read}
              locale={locale}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{m.facts_no_value({}, o)}</p>
          )}
        </ContentItemFrame>
        <ContentItemFrame
          as="div"
          className="min-w-0 space-y-3 border-t border-border pt-4 @2xl:border-s @2xl:border-t-0 @2xl:ps-4 @2xl:pt-0"
        >
          <h4 className="text-sm font-semibold">{m.recipe_review_statement({}, o)}</h4>
          <RecipeAssertionPreview
            statement={{ ...row.statement, references: [] }}
            definition={row.definition}
            read={read}
            locale={locale}
            original={row.original}
          />
        </ContentItemFrame>
      </div>
      <Button type="button" variant="outline" className={wrap} onClick={() => onJump(row.id)}>
        {m.facts_review_open_field({}, o)}
      </Button>
      <ol className="min-w-0 divide-y divide-border text-sm" aria-label={m.correction_references({}, o)}>
        {groups.map((group, index) => (
          <li key={index} className="min-w-0 space-y-2 py-3">
            <p className="font-medium">
              {m.correction_references({}, o)} {index + 1} · {changeLabel[group.change]}
            </p>
            <div className="grid min-w-0 gap-3 @2xl:grid-cols-2">
              {group.change !== 'retained' && group.current && (
                <div className="min-w-0 space-y-2">
                  <p className="font-medium text-muted-foreground">{m.recipe_review_current({}, o)}</p>
                  <RecipeReferenceGroup group={group.current} read={read} locale={locale} />
                </div>
              )}
              {group.next && (
                <div className="min-w-0 space-y-2">
                  {group.change !== 'retained' && <p className="font-medium">{m.recipe_review_statement({}, o)}</p>}
                  <RecipeReferenceGroup group={group.next} read={read} locale={locale} />
                  <Button
                    type="button"
                    variant="link"
                    className={`${wrap} h-auto max-w-full whitespace-normal px-0 text-start wrap-anywhere`}
                    aria-label={`${m.knowledge_reference_edit({}, o)} · ${m.correction_references({}, o)} ${index + 1}`}
                    onClick={() => onJump(row.id, index)}
                  >
                    {m.knowledge_reference_edit({}, o)}
                  </Button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
