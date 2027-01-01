import type { LibraryProfile } from '@rezics/definitions';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { AvatarGroup } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useContext, useEffect, useRef, useState, type MouseEvent } from 'react';
import { FollowTargetControl } from '../../library/follow-target-control';
import { avatarSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { useWorkspaceAdmission } from '../../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { accountLookupHref } from '../../subject/subject-href';
import { readAudiencePage, readWorkAudience, type AudiencePerson } from './work-audience-action';
import { audienceLabel, isPlayingGroup, type AudienceGroup } from './work-audience-label';

type Props = { subjectId: string; title: string; locale: string; profile: LibraryProfile };
type AudienceWindow = {
  role: AudienceGroup['role'];
  following: boolean;
  cursor?: string | undefined;
  trail: PageTrail;
};
type Person = Pick<AudiencePerson, 'accountId' | 'handle' | 'displayName' | 'label'> & Partial<AudiencePerson>;
const operations = ['follow.list', 'account.collections', 'library_record.followed'] as const;
const first = (role: AudienceWindow['role'], following = false): AudienceWindow => ({
  role,
  following,
  trail: startTrail(undefined),
});

// Only the opener and selection survive a profile visit. Back reads the window again for the same reader.
const returns = new WeakMap<AnyRouter, { page: AudienceWindow; accountId: string }>();

function useAudienceReader({ subjectId, locale }: Props) {
  const { store, value } = useWorkspaceAdmission(operations);
  const [follows, collections, followedRecords] = value.allowed;
  const viewer = follows && collections ? value.subject : null;
  const data = { subjectId, locale, viewer };
  const key = ['work-audience', value.subject, subjectId, locale, value.observation?.id, ...value.dispatch];
  const settings = { gcTime: 0, retry: false, enabled: typeof window !== 'undefined' };
  function headers() {
    const current = store.headers(viewer);
    if (store.read() !== value || (viewer && !current)) throw new Error('Audience reader changed');
    return current ?? {};
  }
  function options(page?: AudienceWindow) {
    return {
      ...settings,
      queryKey: [...key, page?.role, page?.following, page?.cursor],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const result = await readAudiencePage({
          data: {
            ...data,
            ...(page ? { role: page.role, following: page.following } : {}),
            ...(page?.cursor ? { cursor: page.cursor } : {}),
          },
          headers: headers(),
          signal,
        });
        signal.throwIfAborted();
        if (store.read() !== value) throw new Error('Audience reader changed');
        return result.groups;
      },
    };
  }
  return {
    viewer,
    guest: !value.subject,
    identity: JSON.stringify(key),
    options,
    canReadFollowedRecords: !!viewer && !!followedRecords,
    other: {
      ...settings,
      queryKey: [...key, 'other'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        if (!viewer || !followedRecords) return [];
        const rows = await readWorkAudience({ data: { subjectId, locale, viewer }, headers: headers(), signal });
        signal.throwIfAborted();
        return store.read() === value ? rows : [];
      },
    },
  };
}
type Reader = ReturnType<typeof useAudienceReader>;

function Portrait({ person }: { person: Person }) {
  return (
    <AccountAvatar accountId={person.accountId} src={avatarSrc(person.avatar)}>
      {initials(person.displayName || person.handle)}
    </AccountAvatar>
  );
}

export function WorkAudienceStatus(props: Props) {
  return useContext(QueryClientContext) ? <WorkAudience {...props} /> : null;
}

function WorkAudience(props: Props) {
  const reader = useAudienceReader(props);
  const summary = useQuery(reader.options());
  if (!summary.isSuccess || !summary.data.length) return null;
  return <AudienceStrip key={reader.identity} {...props} reader={reader} groups={summary.data} />;
}

function AudienceStrip({
  title,
  locale,
  profile,
  reader,
  groups,
}: Props & { reader: Reader; groups: AudienceGroup[] }) {
  const router = useRouter({ warn: false });
  const options = { locale: locale as never };
  const strip = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState<AudienceWindow>();
  const returning = useRef<string | null>(null);
  const empty = groups.every((group) => group.count === 0) && !page;
  const preview = useQuery({ ...reader.other, enabled: empty && reader.canReadFollowedRecords });
  const selection = groups.find((group) => group.role === page?.role);
  const heading = selection ? audienceLabel(profile, selection, locale) : '';
  useEffect(() => {
    const root = strip.current;
    if (!root || !router) return;
    const saved = returns.get(router);
    if (!saved || empty) {
      if (
        restoreHistoryReturnFocus(router, 'work-audience', root, reader.identity) &&
        root.contains(document.activeElement)
      )
        root.scrollIntoView({ block: 'center', behavior: 'instant' });
      return;
    }
    const trigger = root.querySelector<HTMLButtonElement>(`button[data-role="${saved.page.role}"]`);
    const restored = restoreHistoryReturnFocus(
      router,
      'work-audience',
      root,
      reader.identity,
      () => trigger ?? undefined,
    );
    if (!restored) return;
    returns.delete(router);
    if (!trigger || trigger !== document.activeElement) return;
    trigger.scrollIntoView({ block: 'center', behavior: 'instant' });
    opener.current = trigger;
    returning.current = saved.accountId;
    setPage(saved.page);
  }, [router, reader.identity, empty, preview.data]);

  function openProfile(event: MouseEvent<HTMLAnchorElement>, person: Person) {
    if (!router || !rememberHistoryReturnFocus(router, 'work-audience', event, reader.identity)) return;
    event.preventDefault();
    if (page) returns.set(router, { page, accountId: person.accountId });
    else returns.delete(router);
    void router.navigate({ href: `/@${encodeURIComponent(person.handle)}` });
  }

  if (empty) {
    if (!reader.viewer || !preview.isSuccess || !preview.data.length) return null;
    const label = m.work_audience_following({}, options);
    return (
      <div data-slot="work-audience-status" lang={locale} className="min-w-0 text-sm">
        <p className="text-muted-foreground">{label}</p>
        <ul ref={strip} aria-label={label} tabIndex={-1} className="grid min-w-0 grid-cols-2 gap-4">
          <Rows rows={preview.data} locale={locale} reader={reader} openProfile={openProfile} />
        </ul>
      </div>
    );
  }

  return (
    <>
      <ul
        ref={strip}
        data-slot="work-audience-status"
        lang={locale}
        aria-label={m.work_audience_public({}, options)}
        className="@container/audience grid min-w-0 grid-cols-2 gap-4 border-y border-border text-sm"
      >
        {groups.map((group) => (
          <li key={group.role} className="min-w-0 only:col-span-2">
            <button
              data-role={group.role}
              type="button"
              aria-haspopup="dialog"
              className="group flex size-full min-h-11 cursor-pointer items-center gap-4 rounded-sm py-5 text-start focus-visible:ring-2 focus-visible:ring-ring @max-[36rem]/audience:flex-col @max-[36rem]/audience:gap-2 @max-[36rem]/audience:py-3 @max-[36rem]/audience:text-center"
              onClick={(event) => {
                opener.current = event.currentTarget;
                returning.current = null;
                setPage(first(group.role));
              }}
            >
              <AvatarGroup
                aria-hidden="true"
                className="shrink-0 -space-x-2.5 @max-[36rem]/audience:h-10 @min-[36rem]/audience:empty:hidden"
              >
                {group.records.slice(0, 3).map((person) => (
                  <Portrait key={person.accountId} person={person} />
                ))}
              </AvatarGroup>
              <span className="min-w-0 wrap-anywhere tabular-nums underline-offset-4 group-hover:underline">
                {audienceLabel(profile, group, locale)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ResponsiveDialog
        open={!!selection}
        title={heading}
        description={
          isPlayingGroup(profile, selection) ? `${title} · ${m.work_audience_playing_scope({}, options)}` : title
        }
        closeLabel={m.library_entry_reading_close({}, options)}
        onOpenChange={(open) => {
          if (!open) setPage(undefined);
        }}
        finalFocus={() => opener.current ?? false}
      >
        {page && selection && (
          <People
            reader={reader}
            profile={profile}
            page={page}
            select={setPage}
            locale={locale}
            heading={heading}
            openProfile={openProfile}
            returning={returning}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function People({
  reader,
  profile,
  page,
  select,
  locale,
  heading,
  openProfile,
  returning,
}: {
  reader: Reader;
  profile: LibraryProfile;
  page: AudienceWindow;
  select: (page: AudienceWindow) => void;
  locale: string;
  heading: string;
  openProfile: (event: MouseEvent<HTMLAnchorElement>, person: Person) => void;
  returning: { current: string | null };
}) {
  const { viewer } = reader;
  const { cursor, role, following, trail } = page;
  const options = { locale: locale as never };
  const query = useQuery(reader.options(page));
  const group = query.data?.find((item) => item.role === role);
  const other = useQuery({ ...reader.other, enabled: following && !cursor });
  const extra =
    following && !cursor && other.isSuccess && !other.isFetching
      ? other.data.filter((row) => {
          const state = profile.entryStateSet?.states.find(({ id }) => id === row.state);
          return row.accountId !== viewer && state?.role !== 'active' && state?.role !== 'planned';
        })
      : undefined;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!returning.current || query.isPending || (following && !cursor && (other.isPending || other.isFetching)))
      return;
    const link = list.current?.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]');
    const opener = Array.from(link ?? []).find((item) => item.dataset.historyReturnKey === returning.current);
    returning.current = null;
    (opener ?? list.current)?.focus();
  }, [query.isPending, following, other.isPending, other.isFetching, cursor, returning]);

  return (
    <div
      ref={list}
      tabIndex={-1}
      className="grid min-w-0 gap-2 pb-2 text-sm"
      onPointerDown={() => {
        returning.current = null;
      }}
      onKeyDown={() => {
        returning.current = null;
      }}
    >
      {viewer && (
        <div className="flex flex-wrap gap-2">
          {[false, true].map((value) => (
            <Button
              key={String(value)}
              type="button"
              variant={value === following ? 'default' : 'outline'}
              aria-pressed={following === value}
              className="ui-control"
              onClick={() => {
                if (following !== value) select(first(role, value));
              }}
            >
              {value ? m.library_following_heading({}, options) : m.library_state_all({}, options)}
            </Button>
          ))}
        </div>
      )}
      {query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {m.work_audience_unavailable({}, options)}
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            {m.subject_section_retry({}, options)}
          </Button>
        </div>
      ) : query.isPending ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : group?.records.length ? (
        <ul aria-label={heading} className="min-w-0 divide-y" aria-busy={query.isFetching}>
          <Rows rows={group.records} locale={locale} reader={reader} openProfile={openProfile} />
        </ul>
      ) : (
        <p className="py-4 text-muted-foreground" role="status">
          {m.work_audience_empty({}, options)}
        </p>
      )}
      <VisitedPageNavigation
        section={heading}
        locale={locale}
        current={cursor}
        trail={trail}
        offered={query.isSuccess ? group?.next : null}
        busy={query.isFetching}
        onSelect={(target, move) => {
          select({ role, following, cursor: target, trail: advanceTrail(trail, cursor, target, move) });
          list.current?.scrollIntoView({ block: 'start' });
          list.current?.focus({ preventScroll: true });
        }}
      />
      {!!extra?.length && (
        <section className="mt-2 border-t pt-4">
          <h3 className="font-semibold">{m.work_audience_other({}, options)}</h3>
          <ul className="divide-y">
            <Rows rows={extra} locale={locale} reader={reader} openProfile={openProfile} />
          </ul>
        </section>
      )}
    </div>
  );
}

function Rows({
  rows,
  locale,
  reader,
  openProfile,
}: {
  rows: readonly Person[];
  locale: string;
  reader: Reader;
  openProfile: (event: MouseEvent<HTMLAnchorElement>, person: Person) => void;
}) {
  return rows.map((person) => {
    const { accountId, handle, displayName, label, targetId } = person;
    const href = accountLookupHref(locale, handle);
    if (!href) return null;
    const name =
      displayName && !rows.some((other) => other.accountId !== accountId && displayName === other.displayName)
        ? displayName
        : `@${handle}`;
    return (
      <li key={accountId} className="flex min-w-0 items-center justify-between gap-3 py-2">
        <a
          href={href}
          data-history-return-key={accountId}
          onClick={(event) => openProfile(event, person)}
          className="group flex min-h-11 min-w-0 items-center gap-3 rounded-sm"
        >
          <Portrait person={person} />
          <span className="min-w-0 wrap-anywhere">
            <bdi className="line-clamp-2 font-medium group-hover:underline">{name}</bdi>
            <span className="text-muted-foreground" lang={label.language}>
              {label.value}
            </span>
          </span>
        </a>
        {targetId && accountId !== reader.viewer && (reader.guest || person.following != null) && (
          <div className="max-w-[48%] shrink-0 [&_button]:min-h-11">
            <FollowTargetControl
              targetId={targetId}
              labelContext={name}
              chooseAudience
              following={person.following ?? null}
            />
          </div>
        )}
      </li>
    );
  });
}
