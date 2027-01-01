import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../../shell/history-return-focus';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { GameLibraryLinks } from './acquire';
import { gameExternalReading } from '../external';
import { ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../../paraglide/messages.js';
import type { Locale } from '../../../../paraglide/runtime.js';
import { OverviewTitle } from '../../../pages/overview-section';
import { FactRow, FactValue } from '../../../pages/fact-rows';
import type { WorkReadingLink } from '../../work-reading-port';
import { WorkPublication } from '../../../pages/work-publication-line';
import { spoilerLevel } from '../../../pages/shared';
import type { GameReaderField, GameReaderReady } from '../model';
import { GameFactValue } from './evidence';
import { candidateContext } from '../../candidate-context';
import { comparisonHref } from '../../subject-comparison/address';
import { storyTaskNames } from '../../subject-comparison/story-names';

export type GameDestinations = {
  contents?: string | undefined;
  characters?: string | undefined;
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

export function previewFields({ page, spoiler }: PreviewProps, properties: string[]) {
  const fields = new Map(page.groups.flatMap(({ fields }) => fields.map((field) => [field.property, field])));
  return properties.flatMap((property) => {
    const field = fields.get(property);
    if (!field) return [];
    const statements = field.statements.filter((statement) => spoilerLevel(statement) <= spoiler);
    return statements.length ? [{ ...field, statements }] : [];
  });
}

export function PreviewValues({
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

/** Use the admitted release window to distinguish a catalogue directory from a playable option. */
export function GameDirectoryLinks() {
  const props = useContext(GameLeadContext);
  if (!props) return null;
  const { editions, characters, contents } = props.destinations ?? {};
  const { page, locale, spoiler } = props;
  const relevant = page.editions.some(
    (row) =>
      row.assertion &&
      row.summary &&
      row.summary.id === row.subject &&
      page.editionTypes.includes(row.summary.type) &&
      spoilerLevel(row.assertion) <= spoiler,
  );
  const destination = gameExternalReading(page.public.subject, page.destinationFields ?? []).links.length > 0;
  const release =
    editions && (relevant || page.next || page.editionFailure || !page.editionsAdmitted) ? editions : undefined;
  const access = !!(release || destination);
  if (!characters && !access) return null;
  return (
    <>
      <WorkLinks
        editions={release}
        compare={release && contents ? contents.split('#')[0] + '#game-compare' : undefined}
        characters={characters}
        locale={locale}
        grain={page.grain}
        access={destination && contents ? contents.split('#')[0] + '#game-access' : undefined}
      />
      {access && <GameLibraryLinks subject={page.public.subject} locale={locale} />}
    </>
  );
}

function WorkLinks({
  access,
  compare,
  editions,
  characters,
  locale,
  grain,
}: {
  editions?: string | undefined;
  characters?: string | undefined;
  locale: string;
  grain: GameReaderReady['grain'];
  access?: string | undefined;
  compare?: string | undefined;
}) {
  const router = useRouter({ warn: false });
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!router) return;
    // A cached lead can give way to the refreshed work during the same commit.
    const frame = requestAnimationFrame(() => {
      if (group.current) restoreHistoryReturnFocus(router, 'game-directories', group.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [router]);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const href = event.currentTarget.getAttribute('href');
    if (!router || !href || !rememberHistoryReturnFocus(router, 'game-directories', event)) return;
    event.preventDefault();
    void router.navigate({ href });
  };
  const o = { locale: locale as never };
  return (
    <div
      ref={group}
      data-slot="game-directory-links"
      className="mt-2 flex min-w-0 flex-wrap items-center gap-x-4 sm:gap-x-6"
    >
      {grain.text && (
        <bdi lang={grain.lang ?? undefined} className="text-sm text-muted-foreground">
          {grain.text}
        </bdi>
      )}
      {editions && (
        <a
          href={editions}
          data-history-return-key={editions}
          onClick={open}
          className={cn(buttonVariants(), 'ui-touch-target h-auto min-h-11 whitespace-normal')}
        >
          {m.game_choose_release({}, o)}
        </a>
      )}
      {access && (
        <GameDestination href={access} data-history-return-key={access} onClick={open} className="gap-1">
          {m.game_access_title({}, o)}
        </GameDestination>
      )}
      {compare && (
        <GameDestination href={compare} data-history-return-key={compare} onClick={open} className="gap-1">
          {m.game_product_compare({}, o)}
        </GameDestination>
      )}
      {characters && (
        <GameDestination href={characters} data-history-return-key={characters} onClick={open} className="gap-1">
          {m.subject_characters({}, o)}
        </GameDestination>
      )}
    </div>
  );
}

export function GamePublication() {
  const props = useContext(GameLeadContext);
  if (!props) return null;
  const [platforms] = previewFields(props, ['schema:gamePlatform']);
  const [date] = previewFields(props, ['schema:datePublished']);
  const { grain } = props.page;
  const showGrain = grain.text && !props.destinations?.characters && !props.destinations?.editions;
  return (
    <WorkPublication
      parts={
        showGrain || platforms ? (
          <div className="flex flex-wrap items-center gap-x-3">
            {showGrain && <span lang={grain.lang ?? undefined}>{grain.text}</span>}
            {platforms && <PreviewValues {...props} field={platforms} href={props.destinations?.editions} />}
          </div>
        ) : (
          []
        )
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

/** Repeat selected, useful facts here so readers can judge fit while browsing the work. */
export function GameSidebar(props: PreviewProps) {
  const { destinations, locale } = props;
  const o = { locale: locale as never };
  const fields = previewFields(props, [
    'schema:numberOfPlayers',
    'schema:gamePlatform',
    'schema:inLanguage',
    'schema:contentRating',
    'wdt:P2899',
    'wdt:P408',
    'wdt:P178',
    'schema:publisher',
    'schema:datePublished',
  ]).filter((field) => field.label.text);
  const links = [
    [
      props.page.public.subject.context === candidateContext &&
        comparisonHref(locale, { story: 'routes', left: props.page.public.subject.id }),
      storyTaskNames[locale as Locale].routes,
    ],
    [destinations?.requirements, m.subject_requirements({}, o)],
    [destinations?.credits, m.subject_credits({}, o)],
  ] as const;
  if (!fields.length && !destinations?.details && !links.some(([href]) => href)) return null;
  return (
    <aside data-slot="game-sidebar" aria-label={m.subject_details({}, o)} className="min-w-0 space-y-3">
      <h2 className="text-xl font-semibold">
        <OverviewTitle title={m.subject_details({}, o)} href={destinations?.details} />
      </h2>
      <dl className="divide-y divide-border/70 text-sm">
        {fields.map((field) => (
          <div key={field.property} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] gap-3 py-2.5">
            <dt className="pt-0.5 text-muted-foreground" lang={field.label.lang ?? undefined}>
              {field.label.text}
            </dt>
            <dd className="min-w-0">
              <PreviewValues
                {...props}
                field={field}
                limit={field.property === 'schema:inLanguage' ? 5 : 3}
                href={destinations?.details}
              />
            </dd>
          </div>
        ))}
      </dl>
      <div className="divide-y divide-border/70 border-y border-border/70 empty:hidden">
        {links.map(
          ([href, label]) =>
            href && (
              <GameDestination key={href} href={href}>
                {label}
              </GameDestination>
            ),
        )}
      </div>
    </aside>
  );
}
