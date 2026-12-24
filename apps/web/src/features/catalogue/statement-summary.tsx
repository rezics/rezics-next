import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { pickText } from '@rezics/composition';
import { StatementReferenceGroups } from './statement-reference-groups';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { PartValue, statementPartLabel } from './statement-reading';
import type { SnakInput, StatementFieldsRead, StatementInput } from './statement-editor-contract';

export function StatementSummary({
  statement,
  read,
  locale,
  notice,
  primary,
  labelled = false,
}: {
  statement: Omit<StatementInput, 'rank'> & { rank?: StatementInput['rank'] | 'deprecated' };
  read: StatementFieldsRead;
  locale: string;
  notice?: ReactNode;
  /** A comparison can supply a named value when the field is already labelled. */
  primary?: ReactNode;
  labelled?: boolean;
}) {
  const o = { locale: locale as never };
  const property = statementPartLabel(statement, read.release, locale);
  const technical = [
    ...(labelled ? [statement] : []),
    ...(statement.qualifiers ?? []),
    ...statement.references.flatMap((group) => group.parts),
  ];
  return (
    <div className="min-w-0 space-y-3 text-sm">
      {labelled ? (
        <div className="text-base font-medium">
          <PartValue part={statement} read={read} locale={locale} />
        </div>
      ) : (
        primary
      )}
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
              <PartValue part={statement} read={read} locale={locale} />
            </dd>
          </div>
        )}
        {(statement.qualifiers ?? []).map((part: SnakInput, index: number) => {
          const label = statementPartLabel(part, read.release, locale);
          return (
            <div key={index}>
              <dt lang={label.language ?? undefined} className="text-muted-foreground">
                {m.correction_qualifiers({}, o)} {index + 1}: {label.text}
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
      {(primary || labelled) && technical.length > 0 && (
        <NativeDisclosure
          className="text-xs text-muted-foreground"
          label={m.catalogue_creation_technical_details({}, o)}
        >
          <ul className="space-y-1 py-2">
            {labelled && statement.rank === 'normal' && <li>{m.candidate_rank_normal({}, o)}</li>}
            {technical.map((part, index) => (
              <li key={index}>
                {statementPartLabel(part, read.release, locale).text} · <code>{part.property.id}</code>
              </li>
            ))}
          </ul>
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
