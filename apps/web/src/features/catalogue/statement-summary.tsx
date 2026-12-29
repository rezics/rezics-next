import { ArtworkStatementPreview, cropCaptionIncludes } from '../../subject/artwork-editor';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { pickText } from '@rezics/composition';
import { watchDestinations } from './watch-evidence';
import { StatementReferenceGroups } from './statement-reference-groups';
import type { ReactNode } from 'react';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { PartValue, statementPartLabel, useStatementReading } from './statement-reading';
import type { SnakInput, StatementFieldsRead, StatementInput } from './statement-editor-contract';

type ReviewedStatement = Omit<StatementInput, 'rank'> & { id?: string; rank?: StatementInput['rank'] | 'deprecated' };

export function StatementSummary({
  statement,
  source,
  read,
  locale,
  notice,
  primary,
  qualifierLabel,
  groupedDetails,
  labelled = false,
}: {
  statement: ReviewedStatement;
  source?: string | null | undefined;
  read: StatementFieldsRead;
  locale: string;
  notice?: ReactNode;
  /** A comparison can supply a named value when the field is already labelled. */
  primary?: ReactNode;
  labelled?: boolean;
  /** Grouped reviews include StatementTechnicalDetails once per assertion in their own disclosure. */
  groupedDetails?: boolean;
  qualifierLabel?: (property: string) => string | undefined;
}) {
  const o = { locale: locale as never };
  const watches = statement.property.id === 'rezics:watchUrl' ? watchDestinations([statement]) : undefined;
  const property = statementPartLabel(statement, read.release, locale);
  const reading = useStatementReading();
  const value =
    statement.property.id === 'schema:image' ? (
      <ArtworkStatementPreview statement={statement} source={source} locale={locale} />
    ) : (
      <PartValue part={statement} read={read} locale={locale} />
    );
  return (
    <div className={groupedDetails ? 'min-w-0 space-y-1 text-sm' : 'min-w-0 space-y-3 text-sm'}>
      {labelled ? <div className="text-base font-medium">{value}</div> : primary}
      <dl className="min-w-0 space-y-2 empty:hidden">
        {!primary && !labelled && (
          <div>
            <dt lang={property.language ?? undefined} className="text-muted-foreground">
              {property.text}
            </dt>
            <dd>{value}</dd>
          </div>
        )}
        {(statement.qualifiers ?? []).map((part: SnakInput, index: number) => {
          if ((labelled || !primary) && cropCaptionIncludes(statement, part.property.id)) return null;
          const label = statementPartLabel(part, read.release, locale);
          const display = qualifierLabel?.(part.property.id);
          return (
            <div key={index} className={display ? 'flex flex-wrap gap-x-2' : undefined}>
              <dt lang={display ? locale : (label.language ?? undefined)} className="text-muted-foreground">
                {display ?? (
                  <>
                    {m.correction_qualifiers({}, o)} {index + 1}: {label.text}
                  </>
                )}
              </dt>
              <dd>
                <PartValue part={part} read={read} locale={locale} watches={watches} />
              </dd>
            </div>
          );
        })}
      </dl>
      {notice}
      <StatementReferenceGroups
        references={statement.references}
        showPropertyIds={false}
        locale={locale}
        label={(id) => pickText(read.release.properties[id]?.labels ?? {}, locale)}
        value={(part) => <PartValue part={part} read={read} locale={locale} watches={watches} />}
      />
      {!groupedDetails && (
        <NativeDisclosure
          className="text-xs text-muted-foreground"
          label={m.catalogue_creation_technical_details({}, o)}
        >
          <StatementTechnicalDetails
            statement={statement}
            release={read.release}
            locale={locale}
            detail={(part) => {
              const id = part.value.type === 'value' ? part.value.content : null;
              if (
                read.release.properties[part.property.id]?.datatype !== 'wikibase-item' ||
                typeof id !== 'string' ||
                !(Object.hasOwn(read.public.related, id) || reading.hasChosenTarget?.(id))
              )
                return;
              const label = m.specialist_identity_subject_id({}, o);
              return (
                <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
                  {label}
                  <ResourceIdentifier full label={label} value={id} locale={locale} />
                </span>
              );
            }}
          />
        </NativeDisclosure>
      )}
      {statement.rank && statement.rank !== 'normal' && (
        <p>{statement.rank === 'preferred' ? m.candidate_rank_preferred({}, o) : m.changes_rank_deprecated({}, o)}</p>
      )}
    </div>
  );
}

export function StatementTechnicalDetails({
  detail,
  statement,
  release,
  locale,
}: {
  statement: ReviewedStatement;
  detail?: (part: SnakInput) => ReactNode;
  release: StatementFieldsRead['release'];
  locale: string;
}) {
  const o = { locale: locale as never };
  const technical = [
    statement,
    ...(statement.qualifiers ?? []),
    ...statement.references.flatMap((group) => group.parts),
  ];
  return (
    <ul className="space-y-1 py-2">
      {statement.rank === 'normal' && (
        <li>
          {m.candidate_rank({}, o)} · {m.candidate_rank_normal({}, o)}
        </li>
      )}
      {technical.map((part, index) => {
        const label = statementPartLabel(part, release, locale);
        return (
          <li key={index} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {label.text !== part.property.id && <span lang={label.language ?? undefined}>{label.text}</span>}
            <ResourceIdentifier full value={part.property.id} label={label.text} locale={locale} />
            {detail?.(part)}
          </li>
        );
      })}
    </ul>
  );
}
