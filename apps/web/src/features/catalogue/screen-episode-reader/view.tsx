import { useState, type MouseEvent, type ReactNode } from 'react';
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
import { wholeScreenNumber } from '../screen-episode-membership';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from './read';
import {
  screenEpisodeContinuationHref,
  screenEpisodeEntryElementId,
  screenEpisodeRestartHref,
  screenEpisodeSelection,
  screenEpisodeSubjectHref,
  type ScreenEpisodeOrigin,
} from './navigation';
import type { ScreenEpisodeVisit } from './visit/owner';

const actionClass = 'ui-control justify-start text-start';

const rangeSize = 5;

/** Only label ranges that the current page explicitly numbers, in the supplied order. */
function consecutiveEpisodes(entries: ScreenEpisodeEntry[], readerSpoilerLevel: number) {
  return (
    entries.length > 6 &&
    entries.every(
      (entry, index) =>
        entry.type === 'schema:Episode' &&
        !!entry.statement &&
        spoilerLevel(entry.statement as unknown as Stmt) <= readerSpoilerLevel &&
        !!entry.position &&
        wholeScreenNumber.test(entry.position) &&
        (!index || Number(entry.position) === Number(entries[index - 1]!.position) + 1),
    )
  );
}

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
  const grouped =
    parentType === 'schema:TVSeason' &&
    read?.ok &&
    read.state === 'ready' &&
    consecutiveEpisodes(entries, readerSpoilerLevel);
  const ranges = grouped ? entries.filter((_, index) => index % rangeSize === 0) : [];
  // Reopen the requested part of the list. Evidence stays an independent choice.
  const initial = {
    visitKey,
    returnedSelection,
    first: Math.floor(Math.max(returnedIndex, 0) / rangeSize) * rangeSize,
    selected: undefined as string | undefined,
    evidence: false,
  };
  const [selection, setSelection] = useState(initial);
  if (selection.visitKey !== visitKey || selection.returnedSelection !== returnedSelection) setSelection(initial);
  const shown = grouped ? entries.slice(selection.first, selection.first + rangeSize) : entries;
  const restart =
    visit?.startHref ??
    (new URLSearchParams(origin.searchStr).has('screenCursor') || selectionMissing
      ? screenEpisodeRestartHref(origin)
      : undefined);
  const startHref = restart !== visit?.previousHref ? restart : undefined;
  const hrefs = { subjectHref, visitReturn };
  const nextHref =
    read?.ok && read.next && visit?.canContinue !== false
      ? screenEpisodeContinuationHref(origin, read.next)
      : undefined;

  function windowLink(href: string, kind: 'continue' | 'previous' | 'start', label: string) {
    return (
      <span
        onClickCapture={(event) => visit?.onNavigate(kind, href, event as unknown as MouseEvent<HTMLAnchorElement>)}
      >
        <Link href={href} className={cn(buttonVariants({ variant: 'outline' }), actionClass)}>
          {label}
        </Link>
      </span>
    );
  }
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
              onClick={() => setSelection({ ...selection, selected: undefined, evidence: !selection.evidence })}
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
        <p role="status">{nextHref ? m.public_read_sparse({}, o) : m.subject_relation_empty_page({}, o)}</p>
      ) : null}
      {grouped || visit?.previousHref || nextHref || startHref ? (
        <nav aria-label={title} className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          {visit?.previousHref
            ? windowLink(visit.previousHref, 'previous', m.screen_episode_reader_previous({}, o))
            : null}
          {ranges.map((entry, index) => {
            const first = index * rangeSize;
            const end = entries[Math.min(first + rangeSize, entries.length) - 1]!.position;
            return (
              <Button
                key={entry.membershipId}
                variant={selection.first === first ? 'default' : 'outline'}
                type="button"
                aria-pressed={selection.first === first}
                className="ui-control px-2 tabular-nums"
                onClick={() => setSelection({ ...selection, first, selected: undefined })}
              >
                <bdi>{entry.position === end ? end : `${entry.position}–${end}`}</bdi>
              </Button>
            );
          })}
          {nextHref ? windowLink(nextHref, 'continue', m.screen_episode_reader_continue({}, o)) : null}
          {startHref ? (
            <span data-screen-episode-recovery tabIndex={-1}>
              {windowLink(startHref, 'start', m.screen_episode_reader_start({}, o))}
            </span>
          ) : null}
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
                    : 'divide-y divide-border/70',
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
                  const href = screenEpisodeSubjectHref(entry, label, locale, origin, hrefs);
                  const elementId = screenEpisodeEntryElementId(entry.membershipId);
                  const expanded = selection.selected === entry.membershipId;
                  const hidden = spoilerLevel(statement as unknown as Stmt) > readerSpoilerLevel;
                  const current = !hidden && returnedSelection === entry.membershipId;
                  const content = (
                    <>
                      <ContentItemFrame
                        as="div"
                        className={cn('flex min-w-0 gap-3', seasonShelf ? 'flex-col items-start' : 'items-center py-3')}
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
                        <div className="flex min-w-0 max-w-full flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                          <div className="min-w-0 flex-1 basis-36 space-y-1">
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
                                className="block text-base font-medium leading-snug wrap-anywhere underline-offset-4 before:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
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
                              className="ui-control-sm relative z-10 text-sm text-primary"
                              aria-expanded={expanded}
                              {...(expanded
                                ? { 'aria-controls': `screen-episode-evidence-${entry.membershipId}` }
                                : {})}
                              onClick={() =>
                                setSelection({
                                  ...selection,
                                  selected: expanded ? undefined : entry.membershipId,
                                })
                              }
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
                        'min-w-0 scroll-mt-32 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        seasonShelf
                          ? 'aria-current:[&_a]:underline aria-current:[&_a]:decoration-2'
                          : 'aria-current:border-s-2 aria-current:border-primary aria-current:ps-3',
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
                            if (!open && expanded) setSelection({ ...selection, selected: undefined });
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
            {read?.ok && read.next && visit?.stopped === 'limit' ? (
              <p role="status">{m.screen_episode_reader_limit({}, o)}</p>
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
