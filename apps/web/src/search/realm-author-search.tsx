import { RealmPicker, type RealmChoice } from '../community/realm-picker';
import { useCriteriaQuery } from './header-search/criteria-query';
import { Link, useRouter } from '@tanstack/react-router';
import { captureSearchResultReturn, settleSearchResultReturn } from './search-window/result-return';
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { GetChoiceField } from './get-choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Search } from 'lucide-react';
import { PageHeading } from '../shell/page-heading';
import { UnavailableProductLink, useLocalProductPath } from '../shell/path-link';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { readerSessionSource } from '../reader/lifetime';
import type { BrowserSession } from '../session/browser-state';
import { searchSessionOwner } from './search-session-owner';
import { parseRealmAuthor, realmAuthorHref, realmIdPattern, type RealmAuthorFields } from './realm-author';
import { useAdmittedPageTrail } from './use-admitted-page-trail';
import { RealmAuthorResults } from './realm-author-results';
import { readRealmAuthor } from './realm-author-server';

export function RealmAuthorSearchEntry({ locale, realmId }: { locale: string; realmId?: string }) {
  const activeLocale = locales.find((value) => value === locale) ?? 'en';
  const localAuthorSearch = useLocalProductPath('/search/realm-author');
  const title = m.search_realm_author_title({}, { locale: activeLocale });
  if (realmId && !localAuthorSearch) return <UnavailableProductLink>{title}</UnavailableProductLink>;
  return (
    <a
      className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-2"
      href={realmAuthorHref(locale, realmId ? { realm: realmId } : {})}
    >
      {title}
      <ArrowRight className="size-4" aria-hidden="true" />
    </a>
  );
}

export function RealmAuthorSearchPage({
  locale,
  parsed,
  session,
}: {
  locale: Locale;
  parsed: ReturnType<typeof parseRealmAuthor>;
  session: BrowserSession;
}) {
  const { fields, valid } = parsed;
  const self = fields.scope === 'self';
  const source = readerSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const signedIn = session.state === 'signed-in' && !!session.subject && source.read()?.subject === session.subject;
  const owner = !self || signedIn ? searchSessionOwner(session) : null;
  const active = valid && (self || !!fields.author) && !!fields.realm;
  const [departure, setDeparture] = useState({ hidden: false, visit: 0 });
  useLayoutEffect(() => {
    if (!self) return;
    const hide = () => setDeparture(({ visit }) => ({ hidden: true, visit: visit + 1 }));
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) setDeparture(({ visit }) => ({ hidden: false, visit: visit + 1 }));
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, [self]);
  const rows = useQuery({
    queryKey: ['realm-author', locale, owner, revision, fields, departure.visit],
    enabled: active && owner !== null && !departure.hidden,
    queryFn: ({ signal }) => readRealmAuthor({ data: { ...fields, locale, owner: owner! }, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const options = { locale };
  const router = useRouter({ warn: false });
  const results = useRef<HTMLDivElement>(null);
  const reader = JSON.stringify([owner, revision]);
  const page = rows.data?.state === 'ready' ? rows.data : undefined;
  const trail = useAdmittedPageTrail(
    JSON.stringify([
      reader,
      departure.visit,
      locale,
      page?.realmId,
      self ? 'self' : page?.handle,
      fields.kind,
      fields.order,
    ]),
    fields.cursor,
    page?.next ?? null,
    !owner || !active || departure.hidden
      ? 'reset'
      : rows.isFetching
        ? 'pending'
        : page && !rows.isError
          ? 'ready'
          : 'reset',
    'realm-author',
  );
  useLayoutEffect(() => {
    if (router && owner && active)
      settleSearchResultReturn(router, reader, fields.cursor ?? null, locale, !rows.isFetching, results.current);
  }, [router, owner, reader, fields.cursor, locale, active, rows.isFetching]);
  const showError =
    active && (session.state === 'unavailable' || (owner && (rows.isError || rows.data?.state === 'unavailable')));
  if (departure.hidden) return null;
  const personalRealm =
    self && owner && !rows.isError && !rows.isFetching && rows.data?.state === 'ready' ? rows.data : null;
  return (
    <div
      className={
        self ? 'mx-auto w-full max-w-3xl space-y-3 pb-6' : 'mx-auto w-full max-w-4xl space-y-4 px-4 py-4 sm:px-8'
      }
    >
      {self ? (
        <>
          {personalRealm ? (
            <Link
              to="/realms/$id"
              params={{ id: personalRealm.realmId }}
              className="inline-flex min-h-11 items-center gap-2 text-sm hover:underline"
            >
              <ArrowRight className="size-4 shrink-0 rotate-180" aria-hidden="true" />
              <bdi className="wrap-anywhere">{personalRealm.realmTitle}</bdi>
            </Link>
          ) : (
            <Link to="/realms" className="inline-flex min-h-11 items-center gap-2 text-sm hover:underline">
              <ArrowRight className="size-4 rotate-180" aria-hidden="true" />
              {m.realms_heading({}, options)}
            </Link>
          )}
          <PageHeading>{m.my_realms_contributions({}, options)}</PageHeading>
        </>
      ) : (
        <RealmAuthorForm
          key={JSON.stringify([owner, locale, fields.realm, fields.author, fields.kind])}
          viewer={signedIn ? session.subject : null}
          fields={fields}
          locale={locale}
          title={rows.data?.state === 'ready' ? rows.data.realmTitle : undefined}
        />
      )}
      {!valid ? (
        <p role="alert">
          {self ? m.search_realm_author_missing({}, options) : m.search_realm_author_invalid({}, options)}
        </p>
      ) : self && session.state === 'signed-out' ? (
        <a
          className="inline-flex min-h-11 items-center underline"
          href={websiteSignInHref(
            realmAuthorHref(locale, {
              scope: 'self',
              realm: fields.realm,
              kind: fields.kind,
              ...(fields.order ? { order: fields.order } : {}),
            }),
          )}
        >
          {m.account_sign_in({}, options)}
        </a>
      ) : showError ? (
        <div role="status">
          <p>
            {self
              ? m.my_realms_contributions_unavailable({}, options)
              : m.search_reader_results_unavailable({}, options)}
          </p>
          {owner && (
            <Button type="button" variant="link" className="ui-touch-target px-0" onClick={() => void rows.refetch()}>
              {m.public_account_retry({}, options)}
            </Button>
          )}
        </div>
      ) : (
        active &&
        (owner && rows.data && (!self || !rows.isFetching) ? (
          <div
            ref={results}
            tabIndex={-1}
            onClick={(event) => {
              if (
                !router ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-author-result]');
              if (!link || link.origin !== window.location.origin || rows.isFetching) return;
              captureSearchResultReturn(router, reader, fields.cursor ?? null, locale, link);
              event.preventDefault();
              void router.navigate({ href: link.pathname + link.search + link.hash });
            }}
          >
            <RealmAuthorResults trail={trail} locale={locale} fields={fields} result={rows.data} />
          </div>
        ) : (
          <p role="status">{m.candidate_loading({}, options)}</p>
        ))
      )}
    </div>
  );
}

function RealmAuthorForm({
  viewer,
  fields,
  locale,
  title,
}: {
  viewer: string | null;
  fields: RealmAuthorFields;
  locale: Locale;
  title: string | undefined;
}) {
  const options = { locale };
  const kindId = useId();
  const committed = fields.author && '@' + fields.author;
  const [author, setAuthor] = useState(committed);
  const { form, inHeader } = useCriteriaQuery({
    label: m.draft_preview_account({}, options),
    scopeLabel: m.realm_question_author({}, options),
    query: committed,
    maxLength: 65,
    onChange: setAuthor,
  });
  const [choice, setChoice] = useState<RealmChoice | null>();
  const [editing, setEditing] = useState(false);
  const selected =
    choice === undefined
      ? fields.realm
        ? {
            realmId: fields.realm,
            viewer,
            title: title || (realmIdPattern.test(fields.realm) ? '' : fields.realm),
            address: null,
          }
        : null
      : choice;
  return (
    <>
      <PageHeading>{m.search_realm_author_title({}, options)}</PageHeading>
      <form
        ref={form}
        onSubmit={(event) => {
          if (editing || !selected) event.preventDefault();
        }}
        action={realmAuthorHref(locale)}
        method="get"
        className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
      >
        {fields.order && <input type="hidden" name="order" value={fields.order} />}
        <div className="col-span-full min-w-0">
          <input type="hidden" name="realm" value={selected?.realmId ?? ''} />
          <RealmPicker
            label={m.realm_resource_label({}, options)}
            viewer={viewer}
            value={selected}
            onValueChange={setChoice}
            onEditingChange={setEditing}
          />
        </div>
        {inHeader ? (
          <input type="hidden" name="author" value={author} />
        ) : (
          <label className="col-span-2 min-w-0 text-sm font-medium sm:col-span-1">
            {m.draft_preview_account({}, options)}
            <Input
              className="ui-touch-target mt-1 block"
              required
              name="author"
              maxLength={65}
              value={author}
              onChange={(event) => setAuthor(event.currentTarget.value)}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
        )}
        <div className="min-w-0 text-sm font-medium">
          <label htmlFor={kindId}>{m.search_result_kind({}, options)}</label>
          <GetChoiceField
            id={kindId}
            className="mt-1 ui-touch-target"
            name="kind"
            defaultValue={fields.kind}
            items={[
              { value: 'discussion', label: m.board_directory_discussion({}, options) },
              { value: 'review', label: m.board_directory_reviews({}, options) },
              { value: 'reply', label: m.search_realm_author_replies({}, options) },
            ]}
          />
        </div>
        <Button type="submit" className="ui-touch-target self-end" disabled={editing || !selected}>
          <Search className="size-4" aria-hidden="true" />
          {m.search_submit({}, options)}
        </Button>
      </form>
    </>
  );
}
