import { useQuery } from '@tanstack/react-query';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { MenuEntry } from '@rezics/ui/menu';
import { BookOpen, Check, Columns2, Minus } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { ResourceMoreActions } from '../../../report/content-actions';
import type { EditionSelection } from '../edition-filters';
import { PlainLink } from '../../pages/shared';
import { subjectPageQuery } from '../../pages/subject-queries';
import { editionClue } from '../../pages/work-description';
import { workDescription } from '../../pages/work-shelf';
import { LiteraryAssertionView } from './assertion';
import { EditionCommands } from './edition-choice';
import type { useEditionFilterVisit } from './edition-filter-visit';
import { editionSearchIdentity, type EditionIdentityScope } from './edition-identity';
import { EditionReadingOptions } from './edition-reading';
import type { EditionListing } from './edition-results';
import { literaryAddress, literaryDestination } from './navigation';

type Action = 'compare' | 'sources';

/** A Search result is a candidate. Only an explicit action pays for current membership evidence. */
function ConfirmMembership({
  scope,
  locale,
  action,
  add,
  dismiss,
  rootLabel,
}: {
  scope: EditionIdentityScope;
  locale: Locale;
  action: Action;
  add(membership: string): void;
  dismiss(): void;
  rootLabel: string;
}) {
  const request = subjectPageQuery(scope.row.id, locale, 'overview', scope.realm, scope.viewer);
  const instance = useId();
  const read = useQuery({
    ...request,
    queryKey: ['edition-action', instance, ...request.queryKey],
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    throwOnError: false,
  });
  const match =
    read.isSuccess && !read.isFetching && read.data.kind === 'page'
      ? editionSearchIdentity(read.data.page, scope.row.id, { ...scope, locale })
      : undefined;
  const sent = useRef(false);
  const verify = useContext(EditionCommands)?.verify;
  useEffect(() => {
    if (action !== 'compare' || sent.current) return;
    if (match?.sameWork) {
      sent.current = true;
      add(match.membership);
    } else if (!read.isPending && !read.isFetching) {
      verify?.((current) =>
        current?.pending && current.id === scope.row.id ? { ...current, pending: false } : current,
      );
    }
  }, [action, match, add, read.isPending, read.isFetching, verify, scope.row.id]);
  const o = { locale };
  if (read.isPending || read.isFetching)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {m.candidate_loading({}, o)}
      </p>
    );
  if (!match?.sameWork)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="status">{m.literary_edition_verify_failed({}, o)}</p>
        <Button
          type="button"
          variant="outline"
          className="ui-control-sm"
          onClick={() => {
            if (action === 'compare') verify?.({ id: scope.row.id, pending: true });
            void read.refetch();
          }}
        >
          {m.subject_section_retry({}, o)}
        </Button>
        {action === 'compare' && (
          <Button type="button" variant="ghost" className="ui-control-sm" onClick={dismiss}>
            {m.subject_choice_close({}, o)}
          </Button>
        )}
      </div>
    );
  if (action === 'compare') return null;
  return (
    <LiteraryAssertionView
      assertion={{ statement: match.link, related: match.body.related }}
      definitions={match.definitions}
      locale={locale}
      link={PlainLink}
      inspection={{ holder: match.body.summary?.label?.value, candidate: rootLabel }}
      showValue={false}
      showReferences
    />
  );
}

export function EditionRow({
  item,
  rootLabel,
  rootTitles,
  selection,
  visit,
  identity,
  locale,
  next,
  register,
  evidence,
  current,
}: {
  item: EditionListing;
  rootLabel: string;
  rootTitles: readonly string[];
  locale: Locale;
  identity: EditionIdentityScope;
  visit: ReturnType<typeof useEditionFilterVisit>;
  selection?: EditionSelection | undefined;
  next: (() => void) | undefined;
  register(check: (() => void) | null): void;
  evidence?: ReactNode;
  current(): boolean;
}) {
  const { row, titleId, rowReturn, notes, ordinal, duplicate } = item;
  const { realm, context, reader } = identity;
  const o = { locale };
  const [sources, showSources] = useState<boolean>();
  const menu = useRef<HTMLButtonElement>(null);
  const commands = useContext(EditionCommands);
  const verify = commands?.verify;
  const checking = commands?.verification?.id === row.id;
  const action = sources ? 'sources' : checking ? 'compare' : undefined;
  useEffect(() => {
    if (!checking) return;
    return () => verify?.((current) => (current?.id === row.id ? undefined : current));
  }, [checking, row.id, verify]);
  const picked = visit.picks.some((item) => item.id === row.id);
  const opener = { id: row.id, type: row.type, statement: row.statement?.id ?? null };
  const infoId = titleId + '-edition';
  const label = row.label.text || m.subject_value_unlabelled({}, o);
  const short = editionClue(rootTitles, label, row.description);
  const name = short ?? label;
  const description = !short && (duplicate || rootTitles.includes(label)) && workDescription(row.description, label);
  const href = literaryDestination(row.id, label, locale, rowReturn, realm, context);
  const canonicalHref = literaryAddress({ id: row.id, label, locale, view: 'overview', realm, context }).split('#')[0]!;
  const add = (membership: string) => {
    if (current())
      commands?.add({ id: row.id, type: row.type, membership, returnTo: rowReturn }, menu.current, row.cover);
  };
  const toggle = () => {
    if (!current() || !commands) return;
    if (picked) commands.remove(row.id, menu.current);
    else if (row.statement) add(row.statement.id);
    else verify?.({ id: row.id, pending: true });
  };
  const maySelect = !!commands && row.id !== identity.work;
  const entries: MenuEntry[] = [];
  if (maySelect)
    entries.push({
      type: 'item',
      label: picked ? m.literary_edition_remove_choice({}, o) : m.literary_edition_keep({}, o),
      icon: picked ? <Minus /> : <Columns2 />,
      onSelect: toggle,
      disabled: !picked && !!commands?.verification?.pending,
    });
  if (evidence || !row.statement)
    entries.push({
      type: 'item',
      label: m.literary_edition_sources({}, o),
      icon: <BookOpen />,
      onSelect: () => {
        verify?.(undefined);
        showSources(true);
      },
    });
  const confirm = action && !row.statement && (
    <ConfirmMembership
      scope={identity}
      locale={locale}
      action={action}
      rootLabel={rootLabel}
      add={add}
      dismiss={() => verify?.(undefined)}
    />
  );
  const language = short ? row.description?.language : row.label.lang;
  const publishers = item.publishers;
  const identityNotes = notes.slice(0, notes.length - publishers.length);
  const details = description || publishers.length || ordinal;
  const bylineId = titleId + '-byline';
  const facts = [identityNotes.length && bylineId, details && infoId].filter(Boolean).join(' ');
  return (
    <div
      data-slot="edition-row"
      className="min-w-0"
      onClickCapture={(event) => visit.remember(event, rowReturn, selection)}
    >
      <FeedCard
        as="div"
        headingLevel={3}
        title={name}
        {...(language && { titleLang: language })}
        href={href}
        primaryLinkProps={{
          id: titleId,
          title: label,
          'aria-label': short ? (label.endsWith(' — ' + short) ? label : label + ' · ' + short) : undefined,
          'data-edition-return': JSON.stringify(opener),
          'aria-describedby': duplicate && facts ? facts : undefined,
          onClick: (event) => visit.openRow(event, opener, selection),
        }}
        visual={
          <FeedCardVisual>
            <Cover
              subject={{ id: row.id, title: label, types: [row.type] }}
              cover={row.cover?.withheld && reader.suitability !== 'show' ? null : (row.cover ?? null)}
              suitability={reader.suitability}
              size="fill"
              frameClassName="rounded-sm"
              decorative
              src={coverSrc}
            />
          </FeedCardVisual>
        }
        byline={
          identityNotes.length ? (
            <span id={bylineId}>
              <MetaLine items={identityNotes} />
            </span>
          ) : null
        }
        menu={
          <ResourceMoreActions
            target={{ kind: 'subject', id: row.id }}
            contentTitle={duplicate ? [name, ...notes].join(' · ') : name}
            canonicalHref={canonicalHref}
            shareTitle={realm || context ? undefined : name}
            triggerRef={menu}
            sourceIsCurrent={current}
            {...(realm || context ? { favoriteMode: 'none' as const } : {})}
            extraEntries={entries}
          />
        }
        metadata={
          details ? (
            <div id={infoId} className="min-w-0 space-y-1 wrap-anywhere">
              {description}
              {publishers.length > 0 && <MetaLine className="block" items={publishers} />}
              {ordinal && <span>{m.literary_edition_chapters_entry({ number: ordinal }, o)}</span>}
            </div>
          ) : null
        }
        actions={
          <EditionReadingOptions
            ref={register}
            identity={identity}
            locale={locale}
            titleId={titleId}
            infoId={facts}
            returnTo={rowReturn}
            next={next}
            actions={
              maySelect &&
              picked && (
                <span
                  data-edition-selected=""
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-destination"
                >
                  <Check aria-hidden className="size-3.5" />
                  {m.literary_edition_added({}, o)}
                </span>
              )
            }
          />
        }
      />
      {action === 'compare' && confirm}
      {sources !== undefined && (
        <ResponsiveDialog
          open={sources}
          title={m.subject_sources({}, o)}
          description={name}
          closeLabel={m.subject_choice_close({}, o)}
          finalFocus={() => menu.current ?? false}
          onOpenChange={showSources}
        >
          {evidence ?? confirm}
        </ResponsiveDialog>
      )}
    </div>
  );
}
