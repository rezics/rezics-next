import { useId, useState, type MouseEvent, type MouseEventHandler, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../../subject/load-subject';
import { contextHref } from '../../../pages/context-navigation';
import { spoilerLevel } from '../../../pages/shared';
import { SpoilerBlur } from '../../../pages/values';
import { readGameRequirementEditions } from '../../game-requirements/read';
import type { WorkReadingLink } from '../../work-reading-port';
import type { GameReaderReady } from '../model';
import { WorkReleaseComparison } from './comparison';
import { action } from './controls';
import { EditionInspection, type EditionSelection } from './edition';
import { GameEvidence } from './evidence';
import { GameDestination, type GameDestinations } from './presentation';
import { GameEditionPreview } from './related';
import type { useEditionWindow } from './window';

type EditionWindow = ReturnType<typeof useEditionWindow>;
type EditionProps = {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
  current: () => boolean;
  link: WorkReadingLink;
  navigate: MouseEventHandler<HTMLAnchorElement>;
};

/** The exact assertion owns inspection. Replacement and spoiler hiding both discard the selected row. */
function ReleaseRows({ page, locale, realm, spoiler, current, link: Link, navigate }: EditionProps) {
  const o = { locale: locale as never };
  const inspectionId = useId();
  const [selected, setSelected] = useState<EditionSelection>();
  return (
    <ul className="min-w-0 divide-y divide-border border-y border-border">
      {page.editions.map((row) => {
        const summary = row.summary;
        const title = summary?.label;
        const statement = row.assertion;
        const card =
          page.workReleaseCards?.state === 'available'
            ? page.workReleaseCards.cards.find(
                (candidate) => candidate.subject === row.subject && candidate.membership.id === row.statement,
              )
            : undefined;
        const related = Object.fromEntries(
          Object.entries(row.related ?? {}).map(([key, item]) => [
            key,
            {
              type: item.type,
              labels: item.label ? { [item.label.language]: item.label.value } : {},
            },
          ]),
        );
        const destination =
          summary && title?.value && statement && summary.id === row.subject && page.editionTypes.includes(summary.type)
            ? subjectHref({ id: summary.id, label: title.value }, locale)
            : undefined;
        const inspection = selected?.page === page && selected.row === row ? selected : undefined;
        const body = (
          <>
            {destination && title ? (
              <h3 className="min-w-0">
                <GameDestination
                  className="w-full text-lg leading-snug text-foreground wrap-anywhere"
                  href={contextHref(destination.href, realm)}
                  lang={title.language}
                  target="_blank"
                  rel="noopener"
                  onClick={navigate}
                >
                  <span className="min-w-0">{title.value}</span>
                </GameDestination>
              </h3>
            ) : (
              <p className="text-sm text-muted-foreground">{m.work_parts_unresolved({}, o)}</p>
            )}
            {card ? (
              <WorkReleaseComparison
                current={current}
                card={card}
                page={page}
                locale={locale}
                link={Link}
                spoiler={spoiler}
              />
            ) : null}
            <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
              {destination && (
                <Link
                  className="inline-flex ui-touch-target min-h-9 max-w-full items-center text-sm font-medium text-primary underline-offset-4 wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:pointer-fine:min-h-8"
                  href={subjectUrlForView(destination, 'release')}
                >
                  {m.game_reader_release_detail({}, o)}
                </Link>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-expanded={!!inspection}
                aria-controls={inspection ? inspectionId : undefined}
                className="ui-control-sm justify-start text-start"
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
                {m.game_reader_inspect({}, o)}
              </Button>
            </div>
            {inspection && (
              <EditionInspection
                panelId={inspectionId}
                selection={inspection}
                page={page}
                locale={locale}
                current={current}
                link={Link}
                close={() => setSelected(undefined)}
              />
            )}
            {statement ? (
              <GameEvidence statement={statement} page={page} related={related} locale={locale} link={Link} />
            ) : (
              <p>{m.game_reader_assertion_unavailable({}, o)}</p>
            )}
          </>
        );
        return (
          <li
            key={`${row.subject}:${row.statement}`}
            data-slot="game-release-membership"
            className="@container/edition min-w-0 space-y-2 py-3 wrap-anywhere [&_a]:min-h-11 [&_summary]:min-h-11 md:pointer-fine:[&_a]:min-h-8 md:pointer-fine:[&_summary]:min-h-8"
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
  preview,
  destinations,
  visitHref,
  failureNotice,
  request,
  ...props
}: EditionProps & {
  window: EditionWindow;
  preview: boolean;
  destinations?: GameDestinations | undefined;
  visitHref?: string | undefined;
  failureNotice: ReactNode;
  request: (operation: () => Promise<boolean>) => (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { page, locale, realm } = props;
  const { busy, failure } = window;
  const o = { locale: locale as never };
  const editions = preview && !busy && !failure ? readGameRequirementEditions(page).slice(0, 4) : [];
  return (
    <section data-slot="game-release-options" className="min-w-0 space-y-2">
      {(editions.length > 0 || destinations?.editions) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
          <h2 className="text-xl font-semibold">{m.subject_releases({}, o)}</h2>
          {destinations?.editions && (
            <GameDestination
              href={destinations.editions}
              aria-label={m.subject_view_all({ label: m.subject_editions({}, o) }, o)}
              className="min-h-9 gap-1 font-medium"
            >
              {m.home_see_all({}, o)}
            </GameDestination>
          )}
        </div>
      )}
      <GameEditionPreview
        editions={editions}
        locale={locale}
        realm={realm}
        requirements={destinations?.requirements}
        visitHref={visitHref}
      />
      <details data-slot="game-release-destination" className="group/editions min-w-0 border-y border-border">
        <NativeDisclosureSummary className="flex min-h-11 items-center justify-between gap-3 py-3 text-sm font-medium wrap-anywhere">
          {m.subject_editions({}, o)}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/editions:rotate-180" />
        </NativeDisclosureSummary>
        <section
          key={window.revision}
          aria-label={m.subject_editions({}, o)}
          className="min-w-0 space-y-4 border-t border-border py-4"
          data-slot="game-editions"
        >
          {busy ? (
            <p role="status">{m.candidate_loading({}, o)}</p>
          ) : failure ? (
            failureNotice
          ) : !page.editionsAdmitted ? (
            <p role="status">{m.game_reader_editions_unsupported({}, o)}</p>
          ) : (
            <>
              {page.workReleaseCards?.state !== 'available' ? (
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
              {!page.editions.length ? <p>{m.game_reader_editions_empty({}, o)}</p> : null}
              <ReleaseRows {...props} />
              {!page.caughtUp ? (
                <p role="status">{m.work_parts_pending({}, o)}</p>
              ) : !page.next ? (
                <p className="text-sm text-muted-foreground">{m.game_reader_window_complete({}, o)}</p>
              ) : null}
              {page.next ? (
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={busy}
                  onClick={request(() => window.next(page.next!))}
                >
                  {m.work_parts_more({}, o)}
                </button>
              ) : null}
            </>
          )}
          <nav className="flex flex-wrap gap-3" aria-label={m.subject_editions({}, o)}>
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'outline' }), action)}
              hidden={!window.previous}
              disabled={busy || !window.previous}
              onClick={request(window.back)}
            >
              {m.game_reader_previous({}, o)}
            </button>
            {failure?.reason !== 'restart' && (
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'outline' }), action)}
                disabled={busy}
                onClick={request(window.start)}
              >
                {window.requested.cursor ? m.game_reader_start({}, o) : m.game_reader_refresh({}, o)}
              </button>
            )}
          </nav>
          <details data-slot="game-reading-details" className="min-w-0 border-t border-border pt-3">
            <NativeDisclosureSummary className="py-2 text-sm font-medium text-primary">
              {m.subject_details({}, o)}
            </NativeDisclosureSummary>
            <p className="text-sm text-muted-foreground">{m.game_reader_scope({}, o)}</p>
            <p className="text-sm text-muted-foreground">{m.game_reader_return({}, o)}</p>
            <div className="min-w-0 space-y-2 pt-3" data-slot="game-window-address">
              <p>
                {busy
                  ? m.game_reader_requested({}, o)
                  : failure
                    ? m.game_reader_failed_address({}, o)
                    : m.game_reader_current_address({}, o)}
              </p>
              <p className="text-sm">
                <code>{window.requested.cursor ?? m.game_reader_first_window({}, o)}</code>
              </p>
            </div>
          </details>
        </section>
      </details>
    </section>
  );
}
