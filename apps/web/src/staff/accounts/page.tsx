import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowRight, RefreshCw, Search } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { verificationPageTimeout, withVerificationDeadline } from '../../account-verification/deadline';
import { reviewHref, verificationHref } from '../../account-verification/links';
import { accountStatus } from '../../accounts/lifecycle-controls/status';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { accountHref } from '../../subject/subject-href';
import { staffHref } from '../address';
import { useStaffDuty } from '../workspace';
import { readStaffAccount } from './actions';
import { accountSelector } from '../../accounts/identity-lookup';
import type { AccountDetail, AccountResult } from './data';

const views = {
  posts: m.subject_posts,
  discussion: m.subject_discussion,
  reviews: m.subject_reviews,
  collections: m.subject_collections,
  realms: m.public_account_realms,
};
const links =
  'flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium [&_a]:min-h-11 [&_a]:inline-flex [&_a]:items-center [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4';

function AccountSummary({ account }: { account: AccountDetail }) {
  const audit = useStaffDuty('audit');
  const permissions = useStaffDuty('permissions');
  const verification = useStaffDuty('verification');
  const { handle, id } = account;
  const name = account.deleted
    ? m.access_deleted_account()
    : account.displayName || (handle ? `@${handle}` : m.lifecycle_unnamed_account());
  const path = `/platform/accounts/${id}`;
  return (
    <section aria-labelledby="staff-account-name" className="grid min-w-0 gap-5 border-t pt-5 wrap-anywhere">
      <header>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="staff-account-name" className="text-xl font-semibold">
            {name}
          </h2>
          {handle && account.displayName && <span className="text-muted-foreground">@{handle}</span>}
          {!account.deleted && (
            <Badge variant="secondary">
              {account.kind === 'organization'
                ? m.settings_verification_organization()
                : account.automated
                  ? m.public_account_automated()
                  : m.settings_verification_person()}
            </Badge>
          )}
        </div>
        {account.verifiedAs && <p className="text-sm">{m.public_account_verified({ name: account.verifiedAs })}</p>}
      </header>
      <dl className="grid gap-2 text-sm">
        <div className="flex flex-wrap gap-x-3">
          <dt className="text-muted-foreground">{m.lifecycle_account_id()}</dt>
          <dd className="select-all break-all font-mono">{id}</dd>
        </div>
        {account.currentState && (
          <div className="flex flex-wrap gap-x-3">
            <dt className="text-muted-foreground">{m.rwaccountstop_current()}</dt>
            <dd className="font-medium">{accountStatus(account.currentState)}</dd>
          </div>
        )}
      </dl>
      {account.incomplete && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.staff_accounts_incomplete()}
        </p>
      )}
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {(account.currentState || account.erasure || account.verification || permissions || audit) && (
          <nav className="border-t pt-3" aria-label={m.staff_accounts_actions()}>
            <h3 className="flex min-h-10 items-center font-semibold">{m.staff_accounts_actions()}</h3>
            <div className={links}>
              {account.currentState && <StaffLink href={path}>{m.lifecycle_title()}</StaffLink>}
              {account.erasure && <StaffLink href={`${path}/erasure`}>{m.erasure_title()}</StaffLink>}
              {account.verification && <a href={verificationHref(id)}>{m.av_status_title()}</a>}
              {permissions && (
                <StaffLink href={staffHref({ view: 'permissions', q: id })}>{m.staff_permissions_manage()}</StaffLink>
              )}
              {audit && (
                <StaffLink href={staffHref({ view: 'audit', targetId: id })}>{m.staff_accounts_view_audit()}</StaffLink>
              )}
            </div>
          </nav>
        )}
        {handle && (
          <nav className="border-t pt-3" aria-label={m.staff_accounts_public()}>
            <h3 className="font-semibold">
              <a
                className="ui-control inline-flex items-center gap-2 hover:underline"
                href={accountHref(getLocale(), handle)}
              >
                {m.staff_accounts_public()} <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
              </a>
            </h3>
            <div className={links}>
              {account.views.map((view) => (
                <a key={view} href={accountHref(getLocale(), handle, view)}>
                  {views[view]()}
                </a>
              ))}
            </div>
          </nav>
        )}
      </div>
      {!account.verification && verification && (
        <div className={`${links} border-t pt-2`}>
          <a href={reviewHref()}>
            {m.av_review_title()} <ArrowRight aria-hidden className="ms-2 size-4 rtl:rotate-180" />
          </a>
        </div>
      )}
    </section>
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
        const read = await withVerificationDeadline(
          (signal) => readStaffAccount({ data: { query: initialQuery, viewerId }, signal }),
          controller.signal,
          verificationPageTimeout,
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
  const invalid = !!input.trim() && !accountSelector(input);
  return (
    <div
      className="grid min-w-0 max-w-4xl gap-5"
      onClickCapture={(event) => {
        if (!(event.target instanceof Element && event.target.closest('a'))) return;
        if (source.snapshot() !== revision || result?.status !== 'ready' || (result.validUntil ?? 0) <= Date.now()) {
          event.preventDefault();
          setResult({ status: 'expired' });
        }
      }}
    >
      <form
        role="search"
        aria-label={m.staff_accounts_query()}
        onSubmit={(event) => {
          event.preventDefault();
          const query = input.trim();
          if (!query || invalid) return;
          if (initialQuery === query) {
            setInput(query);
            setResult(null);
            setAttempt((value) => value + 1);
          } else {
            void router.navigate({
              to: '/platform/staff',
              search: { view: 'accounts', q: query },
            });
          }
        }}
      >
        <Field>
          <FieldLabel htmlFor="staff-account-query">{m.staff_accounts_query()}</FieldLabel>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Input
              id="staff-account-query"
              className="min-w-36 flex-1"
              spellCheck={false}
              autoCapitalize="none"
              type="search"
              value={input}
              autoComplete="off"
              maxLength={65}
              aria-invalid={invalid}
              onChange={(event) => {
                setResult(null);
                setInput(event.target.value);
              }}
            />
            <Button className="ui-control" type="submit" disabled={!input.trim() || invalid || (searching && !result)}>
              {searching && result ? <RefreshCw aria-hidden /> : <Search aria-hidden />}
              {searching && result ? m.staff_accounts_refresh() : m.search_submit()}
            </Button>
          </div>
          {invalid && (
            <p role="alert" className="text-sm text-destructive">
              {m.staff_accounts_invalid()} {m.staff_accounts_name_hint()}
            </p>
          )}
        </Field>
      </form>
      {searching &&
        (result?.status === 'ready' ? (
          <AccountSummary account={result.account} />
        ) : (
          <p role="status" className="text-muted-foreground">
            {!result
              ? m.staff_accounts_loading()
              : result.status === 'expired'
                ? m.staff_accounts_expired()
                : result.status === 'missing'
                  ? `${m.staff_accounts_missing()} ${m.staff_accounts_name_hint()}`
                  : m.public_account_unavailable()}
          </p>
        ))}
    </div>
  );
}
