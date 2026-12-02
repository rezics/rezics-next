import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../../paraglide/messages.js';
import type { WorkReadingLink } from '../../work-reading-port';
import { spoilerLevel } from '../../../pages/shared';
import type { GameReaderField, GameReaderReady } from '../model';
import { GameFactValue } from './evidence';

export type GameDestinations = {
  editions?: string | undefined;
  credits?: string | undefined;
  relations?: string | undefined;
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
}: {
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  link: WorkReadingLink;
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
    <dl className={gameFactListClass} data-slot="game-lead-facts">
      {preview.map((field) => (
        <GameFactRow key={field.property} field={field} locale={locale}>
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
    </dl>
  );
}

export const gameFactListClass = 'min-w-0 divide-y divide-border rounded-lg border border-border';

export function GameFactRow({
  field,
  locale,
  children,
}: {
  field: GameReaderField;
  locale: string;
  children: ReactNode;
}) {
  return (
    <div
      data-property={field.property}
      className="grid min-w-0 gap-1 px-3 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-x-4 sm:px-4"
    >
      <dt className="text-sm font-medium text-muted-foreground" lang={field.label.lang ?? undefined}>
        {field.label.text || m.subject_value_unlabelled({}, { locale: locale as never })}
      </dt>
      <dd className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export const gameDisclosureClass =
  'min-w-0 cursor-pointer list-none text-sm font-medium text-primary underline-offset-4 hover:underline marker:content-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring [&::-webkit-details-marker]:hidden';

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
