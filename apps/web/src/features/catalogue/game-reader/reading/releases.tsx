import {
  useId,
  useState,
  type ComponentProps,
  type ComponentType,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
} from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../../subject/load-subject';
import { useSparseNavigation } from '../../../../search/use-sparse-navigation';
import { gameOrigin, gameVisit, gameReturnAt } from './navigation';
import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { spoilerLevel } from '../../../pages/shared';
import { SpoilerBlur } from '../../../pages/values';
import type { WorkReadingLink } from '../../work-reading-port';
import type { GameReaderReady } from '../model';
import { useEditionFilters, type EditionSelection as FilterSelection } from '../../edition-filters';
import { useReleaseRowFocus, type useNativeReleaseVisit } from '../../native-release-visit';
import { releaseEntryHref } from '../../release-fidelity/navigation';
import { releaseComparison } from './comparison';
import { ReleaseNavigation } from './release-navigation';
import { ReleaseFeedCard } from './release-card';
import { contextHref } from '../../../pages/context-navigation';
import { action } from './controls';
import { EditionInspection, type EditionSelection } from './edition';
import { GameDestination, type GameDestinations } from './presentation';
import type { useEditionWindow } from './window';

type EditionWindow = ReturnType<typeof useEditionWindow>;
type EditionProps = {
  page: GameReaderReady;
  visit: ReturnType<typeof useNativeReleaseVisit>;
  destinations?: GameDestinations | undefined;
  visitHref?: string | undefined;
  cursor?: string | undefined;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
  current: () => boolean;
  link: ComponentType<ComponentProps<'a'>>;
  navigate: MouseEventHandler<HTMLAnchorElement>;
};

function useReleaseFilters(props: EditionProps, paginated: boolean) {
  const { page, locale, spoiler } = props;
  const items = page.editions.map((row) => ({
    row,
    id: row.subject,
    statement: row.statement,
    label: { text: row.summary?.label?.value ?? '' },
    gated:
      !row.assertion ||
      spoilerLevel(row.assertion) > spoiler ||
      !row.summary ||
      row.summary.id !== row.subject ||
      !page.editionTypes.includes(row.summary.type),
  }));
  const filters = useEditionFilters(
    {
      work: page.public.subject.id,
      software: true,
      paginated,
      arrival: props.visit.arrival?.cursor === props.cursor ? props.visit.arrival : undefined,
      rows: page.editions,
      cards: page.caughtUp && page.workReleaseCards,
      items,
    },
    locale,
    spoiler,
  );
  return {
    ...filters,
    visible: items.filter(filters.matches).map((item) => ({
      row: item.row,
      label: filters.release(item).name,
    })),
  };
}

/** The exact assertion owns inspection. Replacement and spoiler hiding both discard the selected row. */
function ReleaseRows({
  rows,
  history,
  visit,
  selection,
  target,
  page,
  locale,
  realm,
  spoiler,
  current,
  link: ReaderLink,
  navigate,
  cursor,
  destinations,
  visitHref,
}: EditionProps & {
  rows: ReturnType<typeof useReleaseFilters>['visible'];
  history: EditionWindow['history'];
  selection: FilterSelection | undefined;
  target: ReturnType<typeof useReleaseRowFocus<HTMLAnchorElement>>;
}) {
  const o = { locale: locale as never };
  const { subject } = page.public;
  const origin = gameOrigin(
    { id: subject.id, context: subject.context, label: pickText(subject.labels, locale).text },
    locale,
    realm,
    visitHref,
  );
  const returning = visit.arrival ? { group: 'release', ...visit.arrival } : gameReturnAt(visitHref);
  const slot =
    returning?.group === 'release' && returning.cursor === cursor
      ? rows.find(({ row }) => row.subject === returning.holder && row.statement === returning.statement)?.row
      : undefined;
  const ref = slot?.assertion && spoilerLevel(slot.assertion) <= spoiler ? target : undefined;
  const inspectionId = useId();
  const [selected, setSelected] = useState<EditionSelection>();
  return (
    <ul className="min-w-0 divide-y divide-border border-y border-border empty:hidden">
      {rows.map(({ row, label }) => {
        const address = {
          group: 'release' as const,
          holder: row.subject,
          statement: row.statement,
          ...(cursor ? { cursor } : {}),
        };
        const destinationHref = (href: string) => gameVisit(href, origin, locale, realm, address);
        const summary = row.summary;
        const title = summary?.label;
        const statement = row.assertion;
        const card =
          page.workReleaseCards?.state === 'available'
            ? page.workReleaseCards.cards.find(
                (candidate) => candidate.subject === row.subject && candidate.membership.id === row.statement,
              )
            : undefined;
        const destination =
          summary &&
          title?.value.trim() &&
          statement &&
          summary.id === row.subject &&
          page.editionTypes.includes(summary.type)
            ? subjectHref({ id: summary.id, label: title.value }, locale)
            : undefined;
        const follow: MouseEventHandler<HTMLAnchorElement> = (event) => {
          navigate(event);
          if (destination && statement && spoilerLevel(statement) <= spoiler)
            visit.open(event, { ...address, history }, selection);
        };
        const Link: WorkReadingLink = (props) => (
          <ReaderLink {...props} href={destinationHref(props.href)} onClick={follow} />
        );
        const inspection = selected?.page === page && selected.row === row ? selected : undefined;
        const safe = destination && statement && spoilerLevel(statement) <= spoiler;
        const detailHref =
          destination &&
          title &&
          releaseEntryHref({ id: row.subject, label: title.value, locale, context: subject.context });
        const detail = detailHref && (
          <Link
            className="ui-touch-target inline-flex min-h-8 min-w-0 max-w-full items-center rounded-md px-2 text-sm font-medium text-primary wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            href={detailHref}
          >
            {m.game_reader_release_detail({}, o)}
          </Link>
        );
        const comparison =
          card &&
          releaseComparison({
            current,
            card,
            page,
            locale,
            link: Link,
            spoiler,
            detail: safe && detail,
          });
        const actions = (
          <>
            {comparison?.details}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={!!inspection}
              aria-controls={inspection ? inspectionId : undefined}
              className="ui-control-sm h-auto max-w-full justify-start gap-1 rounded-md px-1.5 py-1 text-start text-[13px] whitespace-normal sm:text-sm"
              onClick={(event) => {
                if (!current()) return;
                setSelected(
                  inspection
                    ? undefined
                    : {
                        page,
                        row,
                        opener: event.currentTarget,
                        keyboard: event.detail === 0,
                      },
                );
              }}
            >
              <Info aria-hidden />
              {m.game_reader_inspect({}, o)}
            </Button>
            {destination && destinations?.requirements && (
              <GameDestination
                className="ui-touch-target min-h-8 gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium text-foreground sm:text-sm"
                href={destinationHref(subjectUrlForView(destination, 'requirements'))}
                onClick={follow}
              >
                {m.subject_requirements({}, o)}
              </GameDestination>
            )}
          </>
        );
        const body = (
          <>
            {safe && destination && detailHref && title && summary ? (
              <ReleaseFeedCard
                summary={summary}
                title={title.value}
                titleLang={title.language}
                linkLabel={label}
                locale={locale}
                headingLevel={3}
                href={destinationHref(destination.href)}
                canonicalHref={contextHref(destination.href, realm)}
                visit={{
                  contextual: !!realm || subject.context !== PAGE_GLOBAL_CONTEXT,
                  current,
                  primary: { ref: row === slot ? ref : undefined, onClick: follow },
                  inspect: () => visit.inspect(destinationHref(detailHref), { ...address, history }, selection),
                }}
                byline={comparison?.preview}
                actions={actions}
              />
            ) : (
              <div className="min-w-0 space-y-2 py-2">
                {destination && title ? (
                  <h3 className="min-w-0">
                    <GameDestination href={destinationHref(destination.href)} lang={title.language} onClick={follow}>
                      {title.value}
                    </GameDestination>
                  </h3>
                ) : (
                  <p className="text-sm text-muted-foreground">{m.work_parts_unresolved({}, o)}</p>
                )}
                {comparison?.preview}
                {detail}
                {actions}
              </div>
            )}
            <EditionInspection
              panelId={inspectionId}
              detailHref={detailHref}
              row={row}
              selection={inspection}
              page={page}
              locale={locale}
              current={current}
              link={Link}
              close={() => setSelected(undefined)}
            />
          </>
        );
        return (
          <li
            key={`${row.subject}:${row.statement}`}
            data-slot="game-release-membership"
            className="@container/edition min-w-0 wrap-anywhere [&_summary]:min-h-11 md:pointer-fine:[&_summary]:min-h-8"
          >
            {statement && spoilerLevel(statement) > spoiler ? (
              <SpoilerBlur
                key={statement.id}
                resetKey={spoiler}
                defer
                label={m.thread_reveal_spoiler({}, o)}
                hideLabel={m.subject_spoiler_hide({}, o)}
                canReveal={current}
                onOpenChange={(open) => {
                  if (!open && inspection) setSelected(undefined);
                }}
              >
                {body}
              </SpoilerBlur>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function GameReleases({
  window,
  failureNotice,
  request,
  ...props
}: EditionProps & {
  window: EditionWindow;
  failureNotice: ReactNode;
  request: (
    operation: () => Promise<boolean>,
  ) => (event: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>) => void;
}) {
  const { page, locale } = props;
  const { busy, failure } = window;
  const next = !failure && !window.repeated && page.editionsAdmitted ? page.next : null;
  const [open, setOpen] = useState(false);
  const fragment = gameReturnAt(props.visitHref);
  const saved = props.visit.arrival ?? (fragment?.group === 'release' ? fragment : undefined);
  const exact = saved && saved.cursor === window.requested.cursor;
  const { pending, cycle } = useSparseNavigation({
    cursor: window.requested.cursor ?? null,
    next: open && !busy && !exact && page.caughtUp && !page.editions.length ? next : null,
    prior: window.history,
    replace: (cursor) => void window.fill(cursor),
  });
  const restart = window.repeated || cycle;
  const target = useReleaseRowFocus();
  const filters = useReleaseFilters(
    { ...props, cursor: window.requested.cursor },
    !!page.next || !!window.requested.cursor,
  );
  const o = { locale: locale as never };
  return (
    <section className="min-w-0">
      <details
        onToggle={(event) => setOpen(event.currentTarget.open)}
        data-slot="game-release-destination"
        className="group/editions min-w-0 border-y border-border"
      >
        <NativeDisclosureSummary className="flex min-h-11 scroll-mt-32 items-center justify-between gap-3 py-3 text-sm font-medium wrap-anywhere">
          {m.subject_releases({}, o)}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/editions:rotate-180" />
        </NativeDisclosureSummary>
        <section
          key={window.revision}
          aria-label={m.subject_releases({}, o)}
          className="min-w-0 space-y-4 border-t border-border py-4"
          data-slot="game-editions"
        >
          {busy || pending ? (
            <p role="status">{m.candidate_loading({}, o)}</p>
          ) : failure ? (
            failureNotice
          ) : !page.editionsAdmitted ? (
            <p role="status">{m.game_reader_editions_unsupported({}, o)}</p>
          ) : (
            <>
              {page.editions.length > 0 && page.workReleaseCards?.state !== 'available' ? (
                <div role="status" className="space-y-3 rounded-md bg-muted/30 p-3">
                  <p>{m.game_reader_compare_unavailable({}, o)}</p>
                  <button
                    type="button"
                    className={cn(buttonVariants({ variant: 'outline' }), action)}
                    disabled={busy}
                    onClick={request(window.retry)}
                  >
                    {m.album_tracks_retry({}, o)}
                  </button>
                </div>
              ) : null}
              {page.caughtUp && !page.editions.length ? <p>{m.game_reader_editions_empty({}, o)}</p> : null}
              {filters.controls}
              {filters.visible.length > 0 && (
                <ReleaseRows
                  key={filters.selectionKey}
                  {...props}
                  cursor={window.requested.cursor}
                  target={target}
                  selection={filters.selection}
                  rows={filters.visible}
                  history={window.history}
                />
              )}
              {restart ? (
                <p role="status">{m.game_reader_window_restart({}, o)}</p>
              ) : !page.caughtUp ? (
                <p role="status">{m.work_parts_pending({}, o)}</p>
              ) : !page.next && page.editions.length > 0 ? (
                <p className="text-sm text-muted-foreground">{m.game_reader_window_complete({}, o)}</p>
              ) : null}
            </>
          )}
          {!failure && !pending && (
            <ReleaseNavigation
              locale={locale}
              window={window}
              next={!restart ? (next ?? undefined) : undefined}
              request={request}
            />
          )}
          {failure?.reason !== 'restart' && (failure || restart || !window.requested.cursor) && (
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), action, 'text-muted-foreground')}
              disabled={busy}
              onClick={request(window.start)}
            >
              {window.requested.cursor ? m.game_reader_start({}, o) : m.game_reader_refresh({}, o)}
            </button>
          )}
          <details data-slot="game-reading-details" className="min-w-0 border-t border-border pt-3">
            <NativeDisclosureSummary className="py-2 text-sm font-medium text-primary">
              {m.subject_details({}, o)}
            </NativeDisclosureSummary>
            <p className="text-sm text-muted-foreground">{m.game_reader_scope({}, o)}</p>
            <div className="min-w-0 space-y-2 pt-3" data-slot="game-window-address">
              <p>
                {busy
                  ? m.game_reader_requested({}, o)
                  : failure
                    ? m.game_reader_failed_address({}, o)
                    : m.game_reader_current_address({}, o)}
              </p>
              <p className="text-sm">
                <code className="whitespace-pre-wrap wrap-anywhere">
                  {window.requested.cursor ?? m.game_reader_first_window({}, o)}
                </code>
              </p>
            </div>
          </details>
        </section>
      </details>
    </section>
  );
}
