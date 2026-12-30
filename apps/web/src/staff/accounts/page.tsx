import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { InterventionIdentity } from '../../accounts/intervention-identity';
import { Button } from '@rezics/ui/shadcn/button';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  ChevronRight,
  History,
  RefreshCw,
  Shield,
  Trash2,
  UserRoundCog,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { reviewPageTimeout, withReviewDeadline } from '../../settings/managed-read-deadline';
import { verificationHref } from '../../account-verification/links';
import { accountStatus } from '../../accounts/lifecycle-controls/status';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { accountHref } from '../../subject/subject-href';
import { staffHref } from '../address';
import { useStaffDuty } from '../workspace';
import { TrashPanel } from '../../settings/trash';
import { useSettingsSessionOwner } from '../../settings/settings-session-owner';
import { readStaffAccount } from './actions';
import { accountSelector } from '../../accounts/identity-lookup';
import { routedId } from '../../accounts/reference';
import type { AccountDetail, AccountResult } from './data';

const views = {
  posts: m.subject_posts,
  discussion: m.subject_discussion,
  reviews: m.subject_reviews,
  collections: m.subject_collections,
  realms: m.public_account_realms,
};
const checks = {
  access: m.lifecycle_title,
  erasure: m.erasure_title,
  verification: m.av_status_title,
  profile: m.staff_accounts_public,
};
const row =
  'flex min-h-12 items-center gap-3 border-b py-2.5 text-sm font-medium hover:bg-accent/60 focus-visible:bg-accent/60 [&>svg:last-child]:ms-auto [&>svg:last-child]:rtl:rotate-180 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground';

function AccountActions({ account }: { account: AccountDetail }) {
  const audit = useStaffDuty('audit');
  const permissions = useStaffDuty('permissions');
  const { handle, id } = account;
  const path = `/platform/accounts/${id}`;
  return (
    <div className="col-span-full grid min-w-0 gap-4">
      {(account.currentState || account.erasure || account.verification || permissions || audit) && (
        <nav className="grid min-w-0 border-t" aria-label={m.staff_accounts_actions()}>
          {account.currentState && (
            <StaffLink href={path} className={row}>
              <UserRoundCog aria-hidden />
              {m.lifecycle_title()}
              <span
                className={
                  account.currentState === 'suspended' ? 'font-semibold text-destructive' : 'text-muted-foreground'
                }
              >
                {accountStatus(account.currentState)}
              </span>
              <ChevronRight aria-hidden />
            </StaffLink>
          )}
          {account.erasure && (
            <StaffLink className={row} href={`${path}/erasure`}>
              <Trash2 aria-hidden />
              {m.erasure_title()}
              <ChevronRight aria-hidden />
            </StaffLink>
          )}
          {account.verification && (
            <a className={row} href={verificationHref(id)}>
              <BadgeCheck aria-hidden />
              {m.av_status_title()}
              <ChevronRight aria-hidden />
            </a>
          )}
          {permissions && (
            <StaffLink className={row} href={staffHref({ view: 'permissions', q: id })}>
              <Shield aria-hidden />
              {m.staff_permissions_manage()}
              <ChevronRight aria-hidden />
            </StaffLink>
          )}
          {audit && (
            <StaffLink className={row} href={staffHref({ view: 'audit', targetId: id })}>
              <History aria-hidden />
              {m.staff_accounts_view_audit()}
              <ChevronRight aria-hidden />
            </StaffLink>
          )}
        </nav>
      )}
      {handle && (
        <nav className="min-w-0" aria-label={m.staff_accounts_public()}>
          <h3 className="font-semibold">
            <a className="ui-control inline-flex items-center gap-2" href={accountHref(getLocale(), handle)}>
              {m.staff_accounts_public()} <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
            </a>
          </h3>
          <div className="flex min-w-0 flex-wrap gap-x-5 text-sm text-primary [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
            {account.views.map((view) => (
              <a key={view} href={accountHref(getLocale(), handle, view)}>
                {views[view]()}
              </a>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

export function StaffAccountsPage({ initialQuery = '' }: { initialQuery?: string | undefined }) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  return (
    <AccountSearch
      key={JSON.stringify([source.id, revision, initialQuery])}
      source={source}
      revision={revision}
      initialQuery={initialQuery}
    />
  );
}

function AccountSearch({
  source,
  revision,
  initialQuery,
}: {
  source: ReturnType<typeof privateReaderSessionSource>;
  revision: number;
  initialQuery: string;
}) {
  const router = useRouter();
  const [input, setInput] = useState(initialQuery);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<(AccountResult & { validUntil?: number }) | { status: 'expired' } | null>(null);
  const session = source.read();
  const viewerId = session?.state === 'signed-in' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const recoveryOwner = useSettingsSessionOwner(csrf, viewerId);
  const exact = routedId(initialQuery.toLowerCase());
  const searching = !!initialQuery && !!accountSelector(initialQuery) && input === initialQuery;
  useLoadingFeedback(searching && !result);
  useEffect(() => {
    if (!searching || !viewerId || source.snapshot() !== revision) return;
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!current()) return;
        const read = await withReviewDeadline(
          (signal) => readStaffAccount({ data: { query: initialQuery, viewerId }, signal }),
          controller.signal,
          reviewPageTimeout,
        );
        if (!current()) return;
        if (
          !read ||
          read.query !== initialQuery ||
          !samePrivateReader(read.origin, { subject: viewerId, csrfFingerprint }) ||
          read.validUntil <= Date.now()
        ) {
          setResult({ status: 'unavailable' });
          return;
        }
        setResult({ ...read.result, validUntil: read.validUntil });
        expiry = setTimeout(() => {
          if (current()) setResult({ status: 'expired' });
        }, read.validUntil - Date.now());
      } catch {
        if (current()) setResult({ status: 'unavailable' });
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(expiry);
    };
  }, [attempt, csrf, initialQuery, revision, searching, source, viewerId]);
  useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        isCurrent: () => source.snapshot() === revision,
        list: {
          label: m.staff_accounts_query(),
          scopeLabel: m.staff_nav_account(),
          placeholder: m.staff_nav_lookup(),
          query: exact ? '' : initialQuery,
          draftKey: initialQuery,
          maxLength: 65,
          spellCheck: false,
          onDraftChange(draft: string) {
            const address = exact && !draft ? initialQuery : draft;
            setInput(address);
            if (address !== initialQuery) setResult(null);
          },
          onSubmit(query: string) {
            if (query && !accountSelector(query)) return;
            if (query === initialQuery) {
              setInput(query);
              setResult(null);
              setAttempt((value) => value + 1);
            } else {
              void router.navigate({
                to: '/platform/staff',
                search: { view: 'accounts', ...(query ? { q: query } : {}) },
              });
            }
          },
        },
      }),
      [exact, initialQuery, source, revision, router],
    ),
  );
  const invalid = !!input.trim() && !accountSelector(input);
  const account = searching && result?.status === 'ready' ? result.account : undefined;
  const page = useRef<HTMLElement>(null);
  const owner = JSON.stringify([source.id, revision, viewerId, account?.id]);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || !result) return;
    restoreHistoryReturnFocus(router, 'staff-accounts', root, owner, (key) =>
      Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) => link.href === key),
    );
  }, [result, owner, router]);

  if (!searching)
    return (
      <p role={invalid ? 'alert' : 'status'} className="text-sm text-muted-foreground">
        {invalid ? m.staff_accounts_invalid() : m.staff_nav_accounts_detail()} {m.staff_accounts_name_hint()}
      </p>
    );
  const problem = account?.unavailable.length
    ? m.staff_accounts_incomplete({
        checks: new Intl.ListFormat(getLocale()).format(account.unavailable.map((key) => checks[key]())),
      })
    : null;
  return (
    <section
      ref={page}
      aria-labelledby={account ? 'staff-account-name' : undefined}
      className="grid min-w-0 max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-4 wrap-anywhere"
      onClickCapture={(event) => {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        if (!link) return;
        if (source.snapshot() !== revision || result?.status !== 'ready' || (result.validUntil ?? 0) <= Date.now()) {
          event.preventDefault();
          setResult({ status: 'expired' });
          return;
        }
        rememberHistoryReturnFocus(router, 'staff-accounts', event, owner, { link, key: link.href });
      }}
    >
      {account && (
        <div className={problem ? 'col-span-full' : 'min-w-0'}>
          <InterventionIdentity account={account} headingId="staff-account-name" viewerId={viewerId} />
        </div>
      )}
      {(!account || problem) && (
        <p role="status" className="flex items-start gap-2 self-center text-sm">
          {problem && <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
          {problem ??
            (!result
              ? m.staff_accounts_loading()
              : result.status === 'expired'
                ? m.staff_accounts_expired()
                : result.status === 'missing'
                  ? `${m.staff_accounts_missing()} ${m.staff_accounts_name_hint()}`
                  : m.public_account_unavailable())}
        </p>
      )}
      <Button
        type="button"
        variant={account && !problem ? 'ghost' : 'outline'}
        size={account && !problem ? 'icon' : 'default'}
        className="ui-control self-start"
        disabled={!result}
        focusableWhenDisabled
        title={m.staff_accounts_refresh()}
        aria-label={m.staff_accounts_refresh()}
        onClick={() => {
          setResult(null);
          setAttempt((value) => value + 1);
        }}
      >
        <RefreshCw aria-hidden />
        {(!account || problem) && m.staff_accounts_refresh()}
      </Button>
      {account && <AccountActions account={account} />}
      {account?.recover && recoveryOwner?.isCurrent() && (
        <div className="col-span-full">
          <TrashPanel key={account.id} owner={recoveryOwner} retainedFor={account.id} />
        </div>
      )}
    </section>
  );
}
