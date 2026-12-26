import { ArtworkStatementPreview } from '../../subject/artwork-editor';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { pickText } from '@rezics/composition';
import { StatementReferenceGroups } from './statement-reference-groups';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { PartValue, statementPartLabel } from './statement-reading';
import type { SnakInput, StatementFieldsRead, StatementInput } from './statement-editor-contract';

type ReviewedStatement = Omit<StatementInput, 'rank'> & { rank?: StatementInput['rank'] | 'deprecated' };

export function StatementSummary({
  statement,
  read,
  locale,
  notice,
  primary,
  qualifierLabel,
  groupedDetails,
  labelled = false,
}: {
  statement: ReviewedStatement;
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
  const property = statementPartLabel(statement, read.release, locale);
  const value =
    statement.property.id === 'schema:image' ? (
      <ArtworkStatementPreview statement={statement} locale={locale} />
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
            <dd>
              {property.text !== statement.property.id && (
                <code className="block break-all text-xs text-muted-foreground">{statement.property.id}</code>
              )}
              {value}
            </dd>
          </div>
        )}
        {(statement.qualifiers ?? []).map((part: SnakInput, index: number) => {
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
                {!primary && !labelled && label.text !== part.property.id && (
                  <code className="block break-all text-xs text-muted-foreground">{part.property.id}</code>
                )}
                <PartValue part={part} read={read} locale={locale} />
              </dd>
            </div>
          );
        })}
      </dl>
      {notice}
      <StatementReferenceGroups
        references={statement.references}
        showPropertyIds={!primary && !labelled}
        locale={locale}
        label={(id) => pickText(read.release.properties[id]?.labels ?? {}, locale)}
        value={(part) => <PartValue part={part} read={read} locale={locale} />}
      />
      {!groupedDetails &&
        (labelled ||
          (primary &&
            (!!statement.qualifiers?.length || statement.references.some((group) => group.parts.length > 0)))) && (
          <NativeDisclosure
            className="text-xs text-muted-foreground"
            label={m.catalogue_creation_technical_details({}, o)}
          >
            <StatementTechnicalDetails
              statement={statement}
              labelled={labelled}
              release={read.release}
              locale={locale}
            />
          </NativeDisclosure>
        )}
      {((!primary && !labelled) || (statement.rank && statement.rank !== 'normal')) && (
        <p>
          {statement.rank === 'preferred'
            ? m.candidate_rank_preferred({}, o)
            : statement.rank === 'deprecated'
              ? m.changes_rank_deprecated({}, o)
              : m.candidate_rank_normal({}, o)}
        </p>
      )}
    </div>
  );
}

export function StatementTechnicalDetails({
  statement,
  release,
  locale,
  labelled = true,
}: {
  statement: ReviewedStatement;
  release: StatementFieldsRead['release'];
  locale: string;
  labelled?: boolean;
}) {
  const o = { locale: locale as never };
  const technical = [
    ...(labelled ? [statement] : []),
    ...(statement.qualifiers ?? []),
    ...statement.references.flatMap((group) => group.parts),
  ];
  return (
    <ul className="space-y-1 py-2">
      {labelled && statement.rank === 'normal' && <li>{m.candidate_rank_normal({}, o)}</li>}
      {technical.map((part, index) => (
        <li key={index}>
          {statementPartLabel(part, release, locale).text} · <code>{part.property.id}</code>
        </li>
      ))}
    </ul>
  );
}
