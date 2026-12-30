import { useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../../media/cover-src';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { ContentItemFrame, ContentItemTitleLink } from '@rezics/ui/content-item';
import { OverviewSection } from '../../pages/overview-section';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { fieldLabel, PlainLink, type PageLink, type Snak, type Stmt, spoilerLevel } from '../../pages/shared';
import { ValueExplanationEntry } from '../value-explanation-entry';
import { m } from '../../../paraglide/messages.js';
import { useScreenReadingApplication } from '../screen-reading-application';
import { wholeScreenNumber } from '../screen-episode-membership.ts';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from './read';
import { consecutiveEpisodes, episodeRangeSize } from './ranges';
import { EpisodeRangeCarousel } from './range-carousel';
import {
  SCREEN_EPISODE_CURSOR,
  screenEpisodeContinuationHref,
  screenEpisodeEntryElementId,
  screenEpisodeRestartHref,
  screenEpisodeSelection,
  screenEpisodeSubjectHref,
  type ScreenEpisodeOrigin,
} from './navigation';
import type { ScreenEpisodeVisit } from './visit/owner';

const actionClass = 'ui-control justify-start text-start';

function options(locale: string) {
  return { locale: locale as never };
}

function EvidencePart({
  entry,
  part,
  release,
  locale,
  link,
}: {
  entry: ScreenEpisodeEntry;
  part: Snak;
  release?: Release | undefined;
  locale: string;
  link: PageLink;
}) {
  const { PageValue } = useScreenReadingApplication();
  const property = release?.properties[part.property.id];
  const label = property ? pickText(property.labels, locale) : undefined;
  const target =
    part.property.data_type === 'wikibase-item' && part.value.type === 'value' ? part.value.content : undefined;
  const unavailable =
    typeof target === 'string' && (!entry.related || !Object.hasOwn(entry.related, target) || !entry.related[target]);
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <p lang={label?.lang ?? undefined} className="text-sm text-muted-foreground">
        {label?.text || m.subject_value_unlabelled({}, options(locale))}
      </p>
      {unavailable ? (
        <span>{m.subject_relation_unavailable({}, options(locale))}</span>
      ) : (
        <PageValue snak={part} related={entry.related ?? {}} locale={locale} link={link} />
      )}
    </div>
  );
}

function MembershipEvidence({
  entry,
  label,
  release,
  locale,
  link,
}: {
  entry: ScreenEpisodeEntry;
  label: string;
  release?: Release | undefined;
  locale: string;
  link: PageLink;
}) {
  const statement = entry.statement;
  if (!statement) return null;
  const allowed = new Set(release?.properties[statement.property.id]?.qualifiers ?? []);
  const qualifiers = statement.qualifiers.filter((part) => allowed.has(part.property.id));
  const o = options(locale);
  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3" id={`screen-episode-evidence-${entry.membershipId}`}>
      <h4 className="font-medium wrap-anywhere">
        {entry.type === 'schema:TVSeason'
          ? m.screen_episode_reader_season_evidence({}, o)
          : m.screen_episode_reader_evidence({}, o)}
        {entry.position && (
          <>
            {' · '}
            <bdi className="tabular-nums">{entry.position}</bdi>
          </>
        )}
        {entry.label && (
          <>
            {' · '}
            <bdi lang={entry.language}>{entry.label}</bdi>
          </>
        )}
      </h4>
      {qualifiers.map((part, index) => (
        <EvidencePart
          key={`qualifier-${part.property.id}-${index}`}
          entry={entry}
          part={part}
          release={release}
          locale={locale}
          link={link}
        />
      ))}
      {statement.references.map((reference, referenceIndex) => (
        <section key={`reference-${referenceIndex}`} className="space-y-2 border-t border-border pt-3">
          <h5 className="text-sm font-medium">{m.subject_source({}, o)}</h5>
          {reference.parts.map((part, partIndex) => (
            <EvidencePart
              key={`reference-${referenceIndex}-${part.property.id}-${partIndex}`}
              entry={entry}
              part={part}
              release={release}
              locale={locale}
              link={link}
            />
          ))}
        </section>
      ))}
      <ValueExplanationEntry
        id={entry.holderId}
        title={label}
        statement={entry.membershipId}
        property={statement.property.id}
        context={entry.context}
        locale={locale}
      />
    </div>
  );
}

export function ScreenEpisodeList({
  locale,
  read,
  release,
  loading = false,
  retry,
  visit,
  origin,
  parentType,
  contribution,
  compact = false,
  contentsHref,
  readerSpoilerLevel = 0,
  suitability = 'blur',
  visitKey = '',
  link: Link = PlainLink,
}: {
  locale: string;
  read?: ScreenEpisodeRead;
  release?: Release;
  loading?: boolean;
  retry?: () => void;
  visit?: ScreenEpisodeVisit;
  origin: ScreenEpisodeOrigin;
  parentType?: string;
  contribution?: ReactNode;
  compact?: boolean;
  contentsHref?: string | undefined;
  readerSpoilerLevel?: number;
  suitability?: 'blur' | 'show';
  visitKey?: string;
  link?: PageLink;
}) {
  const { SpoilerBlur, subjectHref, visitReturn } = useScreenReadingApplication();
  const o = options(locale);
  const title =
    parentType === 'schema:TVSeason'
      ? m.screen_episode_reader_episodes_title({}, o)
      : m.screen_episode_reader_title({}, o);
  const entries = read?.ok ? read.entries.filter((entry) => entry.statement) : [];
  const seasonShelf = entries.length > 0 && entries.every((entry) => entry.type === 'schema:TVSeason');
  const failed = read && !read.ok ? read : undefined;
  const returnedSelection = visit?.restoredMembership ?? screenEpisodeSelection(origin.searchStr);
  const returnedIndex = entries.findIndex((entry) => entry.membershipId === returnedSelection);
  const selectionMissing = !!returnedSelection && read?.ok && returnedIndex < 0;
  const query = new URLSearchParams(origin.searchStr);
  const hasCursor = query.has(SCREEN_EPISODE_CURSOR);
  const boundary = read?.ok ? read.boundary : undefined;
  const offset = boundary && !boundary.startsHere ? boundary.index : 0;
  const grouped =
    parentType === 'schema:TVSeason' &&
    read?.ok &&
    read.state === 'ready' &&
    entries.length > 0 &&
    (entries.length > episodeRangeSize || !!read.next || hasCursor) &&
    consecutiveEpisodes(entries, readerSpoilerLevel);
  // Reopen the requested part of the list. Evidence stays an independent choice.
  const initial = {
    visitKey,
    returnedSelection,
    first: Math.floor((returnedIndex >= 0 ? returnedIndex : offset) / episodeRangeSize) * episodeRangeSize,
    expanded: new Set<string>(),
    evidence: false,
  };
  const [selection, setSelection] = useState(initial);
  if (selection.visitKey !== visitKey || selection.returnedSelection !== returnedSelection) setSelection(initial);
  function setEvidence(membership: string, open: boolean) {
    setSelection((current) => {
      const expanded = new Set(current.expanded);
      if (open) expanded.add(membership);
      else expanded.delete(membership);
      return { ...current, expanded };
    });
  }
  const shown = grouped ? entries.slice(selection.first, selection.first + episodeRangeSize) : entries;
  let entryOrigin = origin;
  if (boundary) {
    if (selection.first >= boundary.index) query.set(SCREEN_EPISODE_CURSOR, boundary.cursor);
    else if (!boundary.startsHere) query.delete(SCREEN_EPISODE_CURSOR);
    entryOrigin = { ...origin, searchStr: query.toString() };
  }
  const restart = visit?.startHref ?? (hasCursor || selectionMissing ? screenEpisodeRestartHref(origin) : undefined);
  const startHref = restart !== visit?.previousHref ? restart : undefined;
  const hrefs = { subjectHref, visitReturn };
  const nextHref =
    read?.ok && read.next && visit?.canContinue !== false
      ? screenEpisodeContinuationHref(origin, read.next)
      : undefined;

  function windowLink(href: string, kind: 'continue' | 'previous' | 'start') {
    const forward = kind === 'continue';
    const Icon = forward ? ChevronRight : ChevronLeft;
    const label = forward
      ? m.screen_episode_reader_continue({}, o)
      : kind === 'previous'
        ? m.screen_episode_reader_previous({}, o)
        : m.screen_episode_reader_start({}, o);
    return (
      <span
        data-screen-episode-recovery={kind === 'start' || undefined}
        tabIndex={kind === 'start' ? -1 : undefined}
        onClickCapture={(event) => visit?.onNavigate(kind, href, event as unknown as MouseEvent<HTMLAnchorElement>)}
      >
        <Link href={href} className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'ui-touch-target')}>
          <Icon aria-hidden />
          <span className="sr-only">{label}</span>
        </Link>
      </span>
    );
  }
  const previous = visit?.previousHref
    ? windowLink(visit.previousHref, 'previous')
    : startHref && windowLink(startHref, 'start');
  const next = nextHref && windowLink(nextHref, 'continue');
  return (
    <OverviewSection
      id="screen-episode-list"
      headingId="screen-episode-list-title"
      title={title}
      href={contentsHref}
      link={Link}
      action={
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          {contribution}
          {entries.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-control-sm text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
              aria-pressed={selection.evidence}
              onClick={() => setSelection({ ...selection, expanded: new Set(), evidence: !selection.evidence })}
            >
              {m.subject_sources({}, o)}
            </Button>
          )}
        </div>
      }
      tabIndex={-1}
      data-screen-episode-list
      data-screen-parent-type={parentType}
      className="scroll-mt-44 [&>[data-slot=subject-section-heading]]:flex-row [&>[data-slot=subject-section-heading]]:flex-wrap [&>[data-slot=subject-section-heading]]:items-center [&>[data-slot=subject-section-heading]]:justify-between"
    >
      {loading ? <p role="status">{m.candidate_loading({}, o)}</p> : null}
      {selectionMissing ? <p role="status">{m.screen_episode_reader_selection_missing({}, o)}</p> : null}
      {failed ? (
        <div className="min-w-0 space-y-3">
          <p role="alert">
            {failed.reason === 'stale'
              ? m.screen_reader_stale({}, o)
              : failed.reason === 'unsupported'
                ? m.screen_episode_reader_unsupported({}, o)
                : m.screen_reader_unavailable({}, o)}
          </p>
          {failed.reason !== 'stale' && retry ? (
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              data-screen-episode-recovery
              onClick={(event) => {
                visit?.onRetry(event);
                retry();
              }}
            >
              {m.status_retry({}, o)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!loading && !read ? <p role="alert">{m.screen_reader_unavailable({}, o)}</p> : null}
      {read?.ok && read.state === 'empty' ? <p role="status">{m.screen_reader_empty({}, o)}</p> : null}
      {read?.ok && read.state === 'withheld' ? <p role="status">{m.screen_episode_reader_withheld({}, o)}</p> : null}
      {read?.ok && read.state === 'ready' && entries.length === 0 && !loading ? (
        <p role="status">{m.screen_episode_reader_empty_range({}, o)}</p>
      ) : null}
      {grouped ? (
        <EpisodeRangeCarousel
          key={visitKey}
          label={title}
          locale={locale}
          entries={entries}
          first={selection.first}
          previous={offset ? undefined : previous}
          next={next}
          select={(first) => {
            if (first !== selection.first) setSelection({ ...selection, first, expanded: new Set() });
          }}
        />
      ) : previous || next ? (
        <nav aria-label={title} className="flex min-w-0 items-center gap-2">
          {previous}
          {next}
        </nav>
      ) : null}
      <SubjectListPreview
        key={JSON.stringify([visitKey, returnedSelection])}
        locale={locale}
        label={title}
        count={shown.length}
        limit={compact ? 6 : shown.length}
        fullHref={undefined}
        initiallyExpanded={!!returnedSelection || !!startHref}
      >
        {(visible) => (
          <>
            {entries.length > 0 ? (
              <ul
                aria-label={title}
                className={cn(
                  'grid min-w-0',
                  seasonShelf
                    ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] sm:gap-6'
                    : 'space-y-0.5',
                )}
              >
                {shown.slice(0, visible).map((entry) => {
                  const statement = entry.statement;
                  if (!statement) return null;
                  const fallback =
                    entry.type === 'schema:TVSeason'
                      ? m.screen_episode_reader_season({}, o)
                      : m.screen_episode_reader_episode({}, o);
                  const label = entry.label || entry.typeLabel.text || fallback;
                  const href = screenEpisodeSubjectHref(entry, label, locale, entryOrigin, hrefs);
                  const elementId = screenEpisodeEntryElementId(entry.membershipId);
                  const expanded = selection.expanded.has(entry.membershipId);
                  const hidden = spoilerLevel(statement as unknown as Stmt) > readerSpoilerLevel;
                  const current = !hidden && returnedSelection === entry.membershipId;
                  const content = (
                    <>
                      <ContentItemFrame
                        as="div"
                        forceOverlay={current && !seasonShelf}
                        className={cn(
                          'flex min-w-0 gap-3',
                          seasonShelf ? 'flex-col items-start' : 'items-center p-3',
                          current && !seasonShelf && 'before:bg-foreground/[0.06] before:ring-0',
                        )}
                      >
                        {entry.cover || seasonShelf ? (
                          <div
                            className={cn('content-item-controls', seasonShelf ? 'w-full' : 'w-20 shrink-0 sm:w-28')}
                          >
                            <Cover
                              subject={{ id: entry.id, title: label, types: [entry.type] }}
                              cover={entry.cover ?? null}
                              size="fill"
                              ratio={entry.type === 'schema:TVSeason' ? '2:3' : '16:9'}
                              src={coverSrc}
                              suitability={suitability}
                              labels={{
                                reveal: m.subject_cover_reveal({}, o),
                                withheld: m.subject_cover_withheld({}, o),
                                credit: m.subject_cover_credit({}, o),
                                via: m.subject_cover_via({}, o),
                              }}
                              decorative
                            />
                          </div>
                        ) : null}
                        <div className="grid min-w-0 flex-1 gap-1">
                          <div className="min-w-0 space-y-1">
                            {(!seasonShelf || entry.position !== undefined) && (
                              <p className="flex flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground">
                                {entry.position && wholeScreenNumber.test(entry.position) ? (
                                  <bdi className="tabular-nums">
                                    {m.screen_episode_reader_numbered({ kind: fallback, position: entry.position }, o)}
                                  </bdi>
                                ) : (
                                  <>
                                    <span lang={entry.typeLabel.lang ?? undefined}>
                                      {fieldLabel(
                                        { text: entry.typeLabel.text, lang: entry.typeLabel.lang ?? undefined },
                                        locale,
                                      ).text || fallback}
                                    </span>
                                    {entry.position !== undefined && (
                                      <bdi className="tabular-nums wrap-anywhere">{entry.position}</bdi>
                                    )}
                                  </>
                                )}
                              </p>
                            )}
                            <div
                              onClickCapture={(event) =>
                                visit?.onEntryNavigate(
                                  href,
                                  entry.membershipId,
                                  event as unknown as MouseEvent<HTMLAnchorElement>,
                                )
                              }
                            >
                              <ContentItemTitleLink
                                as={Link}
                                href={href}
                                lang={entry.language}
                                className={cn(
                                  'block text-base font-medium leading-snug wrap-anywhere underline-offset-4 before:inset-0 focus-visible:outline-2 focus-visible:outline-ring',
                                  current && !seasonShelf ? 'before:hidden' : 'hover:underline',
                                )}
                              >
                                {label}
                              </ContentItemTitleLink>
                            </div>
                          </div>
                          {selection.evidence && (
                            <Button
                              variant="ghost"
                              size="sm"
                              type="button"
                              className="ui-control-sm relative z-10 w-full justify-start px-0 text-start text-sm text-primary"
                              aria-expanded={expanded}
                              {...(expanded
                                ? { 'aria-controls': `screen-episode-evidence-${entry.membershipId}` }
                                : {})}
                              onClick={() => setEvidence(entry.membershipId, !expanded)}
                            >
                              {expanded
                                ? m.screen_episode_reader_hide_evidence({}, o)
                                : m.screen_episode_reader_inspect({}, o)}
                            </Button>
                          )}
                        </div>
                      </ContentItemFrame>
                      {expanded ? (
                        <MembershipEvidence entry={entry} label={label} release={release} locale={locale} link={Link} />
                      ) : null}
                    </>
                  );
                  return (
                    <li
                      key={`${visitKey}:${entry.membershipId}:${JSON.stringify(statement)}`}
                      {...(elementId ? { id: elementId } : {})}
                      tabIndex={-1}
                      aria-current={current ? 'true' : undefined}
                      data-screen-member-type={entry.type}
                      className={cn(
                        'min-w-0 scroll-mt-32 [overflow-wrap:anywhere]',
                        seasonShelf
                          ? 'aria-current:[&_a]:underline aria-current:[&_a]:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
                          : 'focus:outline-none',
                      )}
                    >
                      {hidden ? (
                        <SpoilerBlur
                          label={m.subject_spoiler_show({}, o)}
                          hideLabel={m.subject_spoiler_hide({}, o)}
                          defer
                          allowRehide
                          resetKey={readerSpoilerLevel}
                          onOpenChange={(open) => {
                            if (!open && expanded) setEvidence(entry.membershipId, false);
                          }}
                        >
                          {content}
                        </SpoilerBlur>
                      ) : (
                        content
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {read?.ok && read.next && visit?.stopped === 'cycle' ? (
              <p role="status">{m.screen_episode_reader_cycle({}, o)}</p>
            ) : null}
          </>
        )}
      </SubjectListPreview>
    </OverviewSection>
  );
}
