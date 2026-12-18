import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../../paraglide/messages.js';
import { FactRow, FactValue } from '../../../pages/fact-rows';
import type { WorkReadingLink } from '../../work-reading-port';
import { WorkPublication } from '../../../pages/work-publication';
import { spoilerLevel } from '../../../pages/shared';
import type { GameReaderField, GameReaderReady } from '../model';
import { GameFactValue } from './evidence';

export type GameDestinations = {
  editions?: string | undefined;
  credits?: string | undefined;
  relations?: string | undefined;
  details?: string | undefined;
  gallery?: string | undefined;
  requirements?: string | undefined;
};

export const GameLeadContext = createContext<PreviewProps | null>(null);

type PreviewProps = {
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  link: WorkReadingLink;
  destinations?: GameDestinations | undefined;
};

function previewFields({ page, spoiler }: PreviewProps, properties: string[]) {
  const fields = new Map(page.groups.flatMap(({ fields }) => fields.map((field) => [field.property, field])));
  return properties.flatMap((property) => {
    const field = fields.get(property);
    if (!field) return [];
    const statements = field.statements.filter((statement) => spoilerLevel(statement) <= spoiler);
    return statements.length ? [{ ...field, statements }] : [];
  });
}

function PreviewValues({
  field,
  page,
  locale,
  link,
  href,
  limit = 3,
}: PreviewProps & { field: GameReaderField; href?: string | undefined; limit?: number }) {
  const extra = field.statements.length - limit;
  return (
    <ul className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 [&_a]:min-h-6 [&_a]:p-0" role="list">
      {field.statements.slice(0, href ? limit : undefined).map((statement) => (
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
      {extra > 0 && href && (
        <li>
          <a href={href} className="font-medium text-muted-foreground underline-offset-4 hover:underline">
            +{new Intl.NumberFormat(locale).format(extra)}
            <span className="sr-only"> {field.label.text}</span>
          </a>
        </li>
      )}
    </ul>
  );
}

export function GameLeadFacts() {
  const props = useContext(GameLeadContext);
  if (!props) return null;
  const [field] = previewFields(props, [
    props.page.public.subject.type === 'wd:Q689445' ? 'schema:author' : 'wdt:P178',
  ]);
  if (!field) return null;
  return (
    <div data-slot="game-lead-facts" data-property={field.property} className="min-w-0 text-base font-medium">
      <PreviewValues {...props} field={field} href={props.destinations?.credits} />
    </div>
  );
}

export function GamePublication() {
  const props = useContext(GameLeadContext);
  if (!props) return null;
  const [platforms] = previewFields(props, ['schema:gamePlatform']);
  const [date] = previewFields(props, ['schema:datePublished']);
  const { grain } = props.page;
  return (
    <WorkPublication
      parts={
        <div className="flex flex-wrap items-center gap-x-3">
          {grain.text && <span lang={grain.lang ?? undefined}>{grain.text}</span>}
          {platforms && <PreviewValues {...props} field={platforms} href={props.destinations?.editions} />}
        </div>
      }
      dateLabel={m.work_overview_first_released({}, { locale: props.locale as never })}
      published={date && <PreviewValues {...props} field={date} href={props.destinations?.details} />}
    />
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
