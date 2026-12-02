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
  gallery?: string | undefined;
  requirements?: string | undefined;
};

export const GameLeadContext = createContext<ReactNode>(null);

/** Use inside the existing subject header when it is mounted as the Game reader's lead. */
export function GameLeadFacts() {
  return useContext(GameLeadContext);
}

const leadProperties = ['wdt:P178', 'schema:publisher', 'schema:datePublished'];

export function GameLeadFactRows({
  page,
  locale,
  spoiler,
  link,
  destinations,
  properties = leadProperties,
  slot = 'game-lead-facts',
}: {
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  link: WorkReadingLink;
  destinations?: GameDestinations | undefined;
  properties?: readonly string[];
  slot?: string;
}) {
  const fields = new Map(page.groups.flatMap(({ fields }) => fields.map((field) => [field.property, field])));
  const preview = properties.flatMap((property) => {
    const field = fields.get(property);
    if (!field) return [];
    const statements = field.statements.filter((statement) => spoilerLevel(statement) <= spoiler);
    return statements.length ? [{ ...field, statements }] : [];
  });
  if (!preview.length) return null;
  return (
    <FactRows data-slot={slot}>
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
          className="grid-cols-[max-content_minmax(0,1fr)] gap-x-3 py-1.5 sm:grid-cols-[minmax(6.25rem,2fr)_minmax(0,3fr)]"
        >
          <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 [&_a]:min-h-6 [&_a]:p-0" role="list">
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

export function GameFactRow({
  label,
  labelLang,
  property,
  href,
  className,
  children,
}: {
  label: string;
  labelLang?: string | undefined;
  property?: string;
  href?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <FactRow data-property={property} label={label} labelLang={labelLang} href={href} className={className}>
      <FactValue className="space-y-3">{children}</FactValue>
    </FactRow>
  );
}

export function GameDestination({ className, children, ...props }: ComponentProps<'a'>) {
  return (
    <a
      {...props}
      className={cn(
        'flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-sm py-2 text-sm font-semibold text-primary underline-offset-4 hover:bg-muted/40 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
    >
      {children}
      <ChevronRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
    </a>
  );
}
