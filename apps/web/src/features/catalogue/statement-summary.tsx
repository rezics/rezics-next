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
}: {
  statement: Omit<StatementInput, 'rank'> & { rank?: StatementInput['rank'] | 'deprecated' };
  read: StatementFieldsRead;
  locale: string;
  notice?: ReactNode;
}) {
  const o = { locale: locale as never };
  const property = statementPartLabel(statement, read.release, locale);
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <dl className="min-w-0 space-y-2">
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
        {(statement.qualifiers ?? []).map((part: SnakInput, index: number) => {
          const label = statementPartLabel(part, read.release, locale);
          return (
            <div key={index}>
              <dt lang={label.language ?? undefined} className="text-muted-foreground">
                {m.correction_qualifiers({}, o)} {index + 1}: {label.text}
              </dt>
              <dd>
                {label.text !== part.property.id && (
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
        locale={locale}
        label={(id) => pickText(read.release.properties[id]?.labels ?? {}, locale)}
        value={(part) => <PartValue part={part} read={read} locale={locale} />}
      />
      <p>
        {statement.rank === 'preferred'
          ? m.candidate_rank_preferred({}, o)
          : statement.rank === 'deprecated'
            ? m.changes_rank_deprecated({}, o)
            : m.candidate_rank_normal({}, o)}
      </p>
    </div>
  );
}
