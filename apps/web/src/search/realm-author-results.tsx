import { AuthorOrder, ContributionLink } from '../accounts/public-profile/contribution-windows/author-navigation';
import { realmDiscussionsHref } from '../community/realm-community/discussion-address';
import { useRouter } from '@tanstack/react-router';
import type { PageTrail } from './visited-pages';
import { VisitedPageNavigation } from './visited-page-navigation';
import { ArrowRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { realmAuthorHref, type RealmAuthorFields, type RealmAuthorResult } from './realm-author';
import { PublicResultWindow } from './public-result-window';

export function RealmAuthorResults({
  locale,
  fields,
  result,
  trail,
}: {
  locale: Locale;
  fields: RealmAuthorFields;
  result: RealmAuthorResult;
  trail?: PageTrail;
}) {
  const router = useRouter({ warn: false });
  const options = { locale };
  const self = fields.scope === 'self';
  const base = {
    realm: result.state === 'ready' ? result.realmId : fields.realm,
    ...(fields.scope ? { scope: fields.scope } : { author: result.state === 'ready' ? result.handle : fields.author }),
    kind: fields.kind,
  };
  const first = { ...base, ...(fields.order ? { order: fields.order } : {}) };
  const restart = (
    <ContributionLink
      className="inline-flex min-h-11 items-center text-primary underline"
      href={realmAuthorHref(locale, first)}
    >
      {self ? m.board_directory_restart({}, options) : m.discovery_restart_action({}, options)}
    </ContributionLink>
  );
  if (result.state !== 'ready') {
    const copy =
      result.state === 'missing-author'
        ? m.access_lookup_failed({}, options)
        : result.state === 'missing-realm'
          ? m.search_realm_author_missing({}, options)
          : result.state === 'restart'
            ? m.realm_bans_cursor_invalid({}, options)
            : m.search_reader_results_unavailable({}, options);
    return (
      <div role="status">
        <p>{copy}</p>
        {result.state === 'restart' && restart}
      </div>
    );
  }
  return (
    <section aria-label={self ? result.realmTitle : m.search_results({}, options)} className="space-y-3">
      {self ? (
        <>
          <p className="text-sm text-muted-foreground">{m.my_realms_contributions_hint({}, options)}</p>
          <nav aria-label={m.search_result_kind({}, options)} className="flex flex-wrap gap-x-5 border-b text-sm">
            {(
              [
                ['discussion', m.board_directory_discussion({}, options)],
                ['review', m.board_directory_reviews({}, options)],
                ['reply', m.search_realm_author_replies({}, options)],
              ] as const
            ).map(([kind, label]) => (
              <ContributionLink
                key={kind}
                href={realmAuthorHref(locale, { ...first, kind })}
                aria-current={kind === fields.kind ? 'page' : undefined}
                className="inline-flex min-h-11 items-center border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-current aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
              >
                {label}
              </ContributionLink>
            ))}
          </nav>
        </>
      ) : (
        <h2 className="break-words text-xl font-semibold">
          {m.search_realm_author_results({ handle: result.handle, realm: result.realmTitle }, options)}
        </h2>
      )}
      <AuthorOrder
        locale={locale}
        oldest={fields.order === 'oldest'}
        destination={(oldest) => realmAuthorHref(locale, { ...base, ...(oldest ? { order: 'oldest' } : {}) })}
      />
      <PublicResultWindow
        locale={locale}
        headingLevel={self ? 2 : 3}
        state={
          result.entries.length
            ? { kind: 'results', rows: <RealmAuthorRows result={result} locale={locale} /> }
            : result.next
              ? { kind: 'sparse' }
              : self
                ? { kind: 'empty', title: m.my_realms_contributions_empty({}, options) }
                : { kind: 'empty' }
        }
        navigation={
          <VisitedPageNavigation
            trail={trail}
            locale={locale}
            section={self ? result.realmTitle : m.search_results({}, options)}
            current={fields.cursor}
            offered={result.next}
            href={(cursor) => realmAuthorHref(locale, { ...first, ...(cursor ? { cursor } : {}) })}
            onMove={({ href }) => {
              if (!router) return false;
              router.history.push(href);
            }}
          />
        }
      />
      {self && (
        <ContributionLink
          href={realmDiscussionsHref(locale, result.realmId)}
          className="inline-flex min-h-11 items-center gap-1 text-sm hover:underline"
        >
          {m.rw_discover_all({}, options)}
          <ArrowRight aria-hidden="true" className="size-4" />
        </ContributionLink>
      )}
    </section>
  );
}

function RealmAuthorRows({
  result,
  locale,
}: {
  result: Extract<RealmAuthorResult, { state: 'ready' }>;
  locale: Locale;
}) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <ul className="divide-y border-y">
      {result.entries.map((entry) => (
        <li key={entry.id}>
          <a
            data-author-result={entry.id}
            href={entry.href}
            className="group grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 focus-visible:outline-2"
          >
            <span className="min-w-0 break-words text-lg font-semibold group-hover:underline">
              {entry.title || m.threads_untitled({}, { locale })}
            </span>
            <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
            {entry.excerpt && (
              <span className="col-span-2 line-clamp-2 break-words text-sm text-muted-foreground">{entry.excerpt}</span>
            )}
            <time dateTime={entry.at} className="col-span-2 text-xs text-muted-foreground">
              {date.format(new Date(entry.at))}
            </time>
          </a>
        </li>
      ))}
    </ul>
  );
}
