import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { CalendarDays, ChevronRight, Gamepad2 } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../../paraglide/messages.js';
import { FactRow, FactRows, FactValue } from '../../../pages/fact-rows';
import type { WorkReadingLink } from '../../work-reading-port';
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

export const GameLeadContext = createContext<ReactNode>(null);

/** Only the live work detail can supply facts to the shared subject header. */
export function GameLeadFacts() {
  return useContext(GameLeadContext);
}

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

export function GameByline(props: PreviewProps) {
  const visualNovel = props.page.public.subject.type === 'wd:Q689445';
  const fields = previewFields(props, [
    visualNovel ? 'schema:author' : 'wdt:P178',
    'schema:datePublished',
    'schema:gamePlatform',
  ]);
  if (!fields.length) return null;
  return (
    <dl data-slot="game-lead-facts" className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {fields.map((field) => {
        const creator = field.property === 'wdt:P178' || field.property === 'schema:author';
        const Icon = field.date ? CalendarDays : Gamepad2;
        return (
          <div
            key={field.property}
            data-property={field.property}
            className={cn('flex min-w-0 items-center gap-2', creator && 'w-full text-base font-medium')}
          >
            <dt className={creator ? 'sr-only' : 'shrink-0 text-muted-foreground'}>
              {!creator && <Icon className="size-4" aria-hidden="true" />}
              <span className="sr-only" lang={field.label.lang ?? undefined}>
                {field.label.text}
              </span>
            </dt>
            <dd className="min-w-0">
              <PreviewValues
                {...props}
                field={field}
                limit={creator ? 2 : 3}
                href={creator ? props.destinations?.credits : props.destinations?.details}
              />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** The overview only previews values. Each exact assertion and its qualifiers stay in the full facts. */
export function GameCapabilities(props: PreviewProps) {
  const fields = previewFields(props, [
    'schema:publisher',
    'schema:numberOfPlayers',
    'wdt:P408',
    'schema:inLanguage',
    'schema:creativeWorkStatus',
  ]);
  if (!fields.length) return null;
  return (
    <FactRows data-slot="game-capabilities">
      {fields.map((field) => (
        <GameFactRow
          key={field.property}
          property={field.property}
          label={field.label.text || m.subject_value_unlabelled({}, { locale: props.locale as never })}
          labelLang={field.label.lang ?? undefined}
          className="grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-x-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [&_dt]:font-normal [&_dt]:text-muted-foreground [&_dt]:first-letter:uppercase"
        >
          <PreviewValues
            {...props}
            field={field}
            href={field.property === 'schema:publisher' ? props.destinations?.credits : props.destinations?.details}
          />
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
