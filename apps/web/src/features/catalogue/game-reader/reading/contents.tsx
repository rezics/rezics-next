import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover } from '@rezics/ui/cover';
import { Plus, ChevronDown } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { coverSrc } from '../../../../media/cover-src';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref } from '../../../../subject/subject-href';
import { countFromLinks } from '../../../count';
import { WorkConnections } from '../../../pages/subject-page-application';
import { useSubjectCommunityReading } from '../../../pages/subject-community-lifetime';
import { OverviewHeading, OverviewSectionCount } from '../../../pages/overview-section';
import { SpoilerBlur } from '../../../pages/values';
import { candidateContext } from '../../candidate-context';
import { catalogueEntries } from '../../catalogue-entry';
import { childCreateHref } from '../../child-create';
import type { GameItemAddress, GameSlot } from '../../game-content-visit';
import { loadGameContent } from '../actions';
import {
  gameMembershipAdmitted,
  gameMemberships,
  includedProperty,
  type ContentAddress,
  type GameDefinitions,
  type GameContentItem,
  type Membership,
} from '../contents';
import type { GameReaderReady } from '../model';
import { GameExternalLinks } from './external';
import { GameAddonCursor, gameOrigin, gameReturnAt, gameVisit, useGameReturnFocus } from './navigation';

type Props = {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  spoiler: number;
  release?: GameDefinitions | undefined;
  visitHref?: string | undefined;
};
type Pages = (string | undefined)[];
type Group = {
  id: string;
  context: string;
  origin: string;
  group: ContentAddress['group'];
  locale: string;
  realm?: string | undefined;
  spoiler: number;
  release: GameDefinitions;
  preview?: string | undefined;
  returning?: (GameSlot & { included?: GameSlot }) | undefined;
  owner?: GameItemAddress;
  addonPages?: [Pages, (pages: Pages) => void] | undefined;
};
const names = {
  edition: 'game-content-editions',
  bundle: 'game-content-bundles',
  addon: 'game-additional-content',
  included: 'game-included',
};
const linkClass =
  'ui-touch-target inline-flex items-center gap-2 rounded-sm text-destination underline-offset-4 hover:underline focus-visible:underline';

function Creation({ group, id, locale }: { group: Membership; id: string; locale: string }) {
  const o = { locale: locale as never };
  const url =
    group === 'addon'
      ? catalogueEntries.addon({ locale, work: id }).href
      : childCreateHref({ locale, parent: id, ...gameMemberships[group] });
  const label =
    group === 'addon'
      ? m.game_create_addon({}, o)
      : group === 'edition'
        ? m.game_create_edition({}, o)
        : m.game_create_bundle({}, o);
  return (
    <a href={url} className={linkClass + ' text-sm'}>
      <Plus className="size-4" aria-hidden />
      {label}
    </a>
  );
}

function ContentRow({
  row,
  scope,
  address,
  restore,
}: {
  row: GameContentItem;
  scope: Group;
  address: GameItemAddress;
  restore: boolean;
}) {
  const { locale, realm, origin, group, spoiler, release } = scope;
  const o = { locale: locale as never };
  const nested = restore && row.spoiler <= spoiler ? scope.returning?.included : undefined;
  const [open, setOpen] = useState(!!nested);
  const ref = useGameReturnFocus(restore && !nested && row.spoiler <= spoiler);
  const { summary } = row;
  if (!summary?.label) return <li className="py-3 text-sm text-muted-foreground">{m.work_parts_unresolved({}, o)}</li>;
  const { id, label, cover } = summary;
  const href = gameVisit(subjectHref({ id, label: label.value }, locale).href, origin, locale, realm, address);
  const includes =
    (group === 'edition' || group === 'bundle') && release.types[summary.type]?.properties.includes(includedProperty);
  const body = (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <a
          ref={ref}
          href={href}
          lang={label.language}
          className={linkClass + ' min-h-11 min-w-0 py-1 font-medium wrap-anywhere'}
        >
          {cover && !cover.withheld && (
            <Cover
              inline
              subject={{ id, title: label.value, types: [] }}
              cover={cover}
              size="md"
              maxBlockSize={40}
              src={coverSrc}
              ratio={cover.width / cover.height > 2 ? '15:7' : cover.width < cover.height ? '5:7' : '16:9'}
              decorative
            />
          )}
          {label.value}
        </a>
        {includes && (
          <Button
            variant="ghost"
            type="button"
            className="min-h-11 px-1 text-sm"
            aria-expanded={open}
            aria-label={m.game_included({}, o) + ' · ' + label.value}
            onClick={() => setOpen(!open)}
          >
            {m.game_included({}, o)}
            <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} />
          </Button>
        )}
      </div>
      {open && includes && (
        <div className="ms-2 mb-2 border-s-2 border-border ps-4 text-sm">
          <ContentGroup {...scope} id={id} group="included" owner={address} preview={undefined} returning={nested} />
        </div>
      )}
    </div>
  );
  return (
    <li className="min-w-0 py-1">
      {row.spoiler > spoiler ? (
        <SpoilerBlur
          defer
          resetKey={spoiler}
          label={m.subject_spoiler_show({}, o)}
          hideLabel={m.subject_spoiler_hide({}, o)}
        >
          {body}
        </SpoilerBlur>
      ) : (
        body
      )}
    </li>
  );
}

/** Only the active page is mounted. An expanded edition reads its own inclusions independently. */
function ContentGroup(props: Group) {
  const { id, context, group, locale, realm, release, preview, returning, owner } = props;
  const o = { locale: locale as never };
  const instance = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const localPages = useState<Pages>([returning?.cursor]);
  const [history, setHistory] = props.addonPages ?? localPages;
  function turnPage(pages: Pages) {
    setHistory(pages);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }
  const cursor = history.at(-1);
  const query = useQuery({
    queryKey: ['game-content', instance, id, context, locale, group, cursor],
    queryFn: ({ signal }) => loadGameContent({ data: { id, context, group, ...(cursor ? { cursor } : {}) }, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const page = query.data?.ok ? query.data : undefined;
  const next = page?.next;
  const section = names[group];
  useEffect(() => {
    if (group === 'included' || !page || window.location.hash !== '#' + section) return;
    const node = heading.current;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'start' });
  }, [!!page, group, section]);
  const editable = group !== 'included' && context === candidateContext && !realm && !preview;
  const empty = group !== 'included' && page && !page.rows.length && !next && !cursor && page.caughtUp;
  if (empty && !editable) return null;
  const title =
    group === 'addon'
      ? m.game_additional_content({}, o)
      : group === 'included'
        ? m.game_included({}, o)
        : pickText(release.properties[gameMemberships[group].property]?.relation?.inverseLabels ?? {}, locale).text;
  const rows = page?.rows.slice(0, preview ? 3 : undefined);
  const paged = !preview && (cursor || next) && page?.count?.exact && page.caughtUp;
  return (
    <section
      className="min-w-0 scroll-mt-32"
      id={group === 'included' ? undefined : section}
      aria-label={title}
      aria-busy={query.isFetching}
    >
      {group !== 'included' && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
          <h3
            className="flex min-h-11 min-w-0 scroll-mt-32 flex-wrap items-center gap-x-2 gap-y-1 font-semibold"
            tabIndex={-1}
            ref={heading}
          >
            {preview ? (
              <a href={preview + '#' + section} className={linkClass}>
                {title}
              </a>
            ) : (
              title
            )}
            {page &&
              (paged && page.count ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {m.game_page_count({ shown: page.rows.length, total: page.count.value }, o)}
                </span>
              ) : (
                <OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={locale} />
              ))}
          </h3>
          {editable && <Creation group={group} id={id} locale={locale} />}
        </div>
      )}
      {query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.subject_relation_loading({}, o)}
        </p>
      ) : !page ? (
        <div role="alert" className="space-y-2">
          <p>{m.subject_relation_unavailable({}, o)}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            {m.catalogue_create_retry({}, o)}
          </Button>
        </div>
      ) : (
        <>
          {rows?.length ? (
            <ul className="min-w-0 divide-y divide-border/70" aria-label={title}>
              {rows.map((row) => {
                const holder = row.summary?.id ?? id;
                const slot = { holder, statement: row.statement, ...(cursor ? { cursor } : {}) };
                const address = group === 'included' ? { ...owner!, included: slot } : { group, ...slot };
                return (
                  <ContentRow
                    key={holder + row.statement}
                    address={address}
                    scope={props}
                    row={row}
                    restore={
                      returning?.holder === holder &&
                      returning.statement === row.statement &&
                      returning.cursor === cursor
                    }
                  />
                );
              })}
            </ul>
          ) : !empty ? (
            <p className="pb-2 text-sm text-muted-foreground">{m.subject_relation_empty_page({}, o)}</p>
          ) : null}
          {!page.caughtUp && <p role="status">{m.subject_connections_truncated({}, o)}</p>}
        </>
      )}
      {!preview && (cursor || next) && (
        <div className="flex flex-wrap gap-2 py-2">
          {history.length > 1 ? (
            <Button variant="outline" onClick={() => turnPage(history.slice(0, -1))}>
              {m.album_tracks_previous({}, o)}
            </Button>
          ) : cursor ? (
            <Button variant="outline" onClick={() => turnPage([undefined])}>
              {m.work_parts_restart({}, o)}
            </Button>
          ) : null}
          {next && (
            <Button variant="outline" onClick={() => turnPage([...history, next].slice(-9))}>
              {m.work_parts_more({}, o)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function GameContent({
  page,
  locale,
  realm,
  spoiler,
  release,
  visitHref,
  preview,
  href,
  children,
}: Props & { children?: ReactNode; preview?: boolean; href?: string | undefined }) {
  const { subject } = page.public;
  const label = pickText(subject.labels, locale).text;
  const { id, context, type } = subject;
  const origin = gameOrigin({ id, label, context }, locale, realm, visitHref, !preview);
  const returning = gameReturnAt(visitHref);
  const addonPages = useState<Pages>([
    returning?.group === 'arc' || returning?.group === 'addon' ? returning.cursor : undefined,
  ]);
  return (
    <div data-slot="game-content" className="min-w-0 space-y-4">
      {preview && (
        <OverviewHeading
          headingId="game-contents"
          title={m.subject_contents({}, { locale: locale as never })}
          href={href}
        />
      )}
      {release && (
        <WorkConnections
          id={id}
          type={type}
          label={label}
          locale={locale}
          context={context}
          realm={realm}
          release={release}
          digest={page.digest}
          spoiler={spoiler}
          only="rezics:gamePart"
          currentHref={visitHref}
        />
      )}
      <GameAddonCursor value={addonPages[0].at(-1)}>{children}</GameAddonCursor>
      {release &&
        (['edition', 'bundle', 'addon'] as const).map((group) =>
          gameMembershipAdmitted(release, group, type) ? (
            <ContentGroup
              key={group}
              {...{ group, id, context, locale, realm, release, spoiler, origin }}
              preview={preview ? href : undefined}
              addonPages={group === 'addon' ? addonPages : undefined}
              returning={returning?.group === group ? returning : undefined}
            />
          ) : null,
        )}
    </div>
  );
}

export function GameContents({
  source,
  reader,
  children,
  ...props
}: Props & { source: object; reader: string | null; children: ReactNode }) {
  const { page, locale, realm, spoiler } = props;
  const { subject, related } = page.public;
  const reading = useSubjectCommunityReading({
    source,
    reader,
    spoiler,
    descriptor: JSON.stringify([
      subject.id,
      subject.context,
      subject.release,
      subject.revision,
      page.digest,
      realm,
      locale,
    ]),
  });
  if (!reading.available || !page.admitted || page.public.account) return children;
  return (
    <div key={reading.key} className="group/game-contents min-w-0 max-w-3xl space-y-6">
      <GameExternalLinks
        subject={subject}
        locale={locale}
        fields={page.destinationFields ?? []}
        current={reading.isCurrent}
        contents={{ spoiler, related }}
      >
        <GameContent {...props}>{children}</GameContent>
      </GameExternalLinks>
    </div>
  );
}
