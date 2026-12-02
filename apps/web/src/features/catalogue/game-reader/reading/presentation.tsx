import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../../paraglide/messages.js';
import { FactRow, FactRows, FactValue } from '../../../pages/fact-rows';
import type { WorkReadingLink } from '../../work-reading-port';
import { spoilerLevel } from '../../../pages/shared';
import type { GameReaderReady } from '../model';
import { GameFactValue } from './evidence';

export type GameDestinations = {
  editions?: string | undefined;
  credits?: string | undefined;
  relations?: string | undefined;
  details?: string | undefined;
};

export const GameLeadContext = createContext<ReactNode>(null);

/** Use inside the existing subject header when it is mounted as the Game reader's lead. */
export function GameLeadFacts() {
  return useContext(GameLeadContext);
}

const leadProperties = ['schema:datePublished', 'schema:gamePlatform', 'wdt:P178', 'schema:publisher'];

export function GameLeadFactRows({
  page,
  locale,
  spoiler,
  link,
  destinations,
}: {
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  link: WorkReadingLink;
  destinations?: GameDestinations | undefined;
}) {
  const fields = new Map(page.groups.flatMap(({ fields }) => fields.map((field) => [field.property, field])));
  const preview = leadProperties.flatMap((property) => {
    const field = fields.get(property);
    if (!field) return [];
    const statements = field.statements.filter((statement) => spoilerLevel(statement) <= spoiler);
    return statements.length ? [{ ...field, statements }] : [];
  });
  if (!preview.length) return null;
  return (
    <FactRows className={gameFactListClass} data-slot="game-lead-facts">
      {preview.map((field) => (
        <GameFactRow
          key={field.property}
          property={field.property}
          href={
            field.property === 'wdt:P178' || field.property === 'schema:publisher'
              ? destinations?.credits
              : destinations?.details
          }
          label={field.label.text || m.subject_value_unlabelled({}, { locale: locale as never })}
          labelLang={field.label.lang ?? undefined}
        >
          <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1" role="list">
            {field.statements.map((statement) => (
              <li key={statement.id} className="min-w-0">
                <GameFactValue
                  statement={statement}
                  page={page}
                  related={page.public.related}
                  locale={locale}
                  date={field.date}
                  link={link}
                />
              </li>
            ))}
          </ul>
        </GameFactRow>
      ))}
    </FactRows>
  );
}

export const gameFactListClass = 'rounded-lg border border-border px-3 sm:px-4';

export function GameFactRow({
  label,
  labelLang,
  property,
  href,
  children,
}: {
  label: string;
  labelLang?: string | undefined;
  property?: string;
  href?: string | undefined;
  children: ReactNode;
}) {
  return (
    <FactRow data-property={property} label={label} labelLang={labelLang} href={href}>
      <FactValue className="space-y-3">{children}</FactValue>
    </FactRow>
  );
}

export function GameDestination({ className, children, ...props }: ComponentProps<'a'>) {
  return (
    <a
      {...props}
      className={cn(
        'flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-primary underline-offset-4 hover:bg-muted/40 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-4',
        className,
      )}
    >
      {children}
      <ChevronRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
    </a>
  );
}
