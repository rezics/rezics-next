import { ArrowRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { realmAuthorHref, type RealmAuthorFields, type RealmAuthorResult } from './realm-author';

export function RealmAuthorResults({
  locale,
  fields,
  result,
}: {
  locale: Locale;
  fields: RealmAuthorFields;
  result: RealmAuthorResult;
}) {
  const options = { locale };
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
        {result.state === 'restart' && (
          <a
            className="mt-2 inline-flex min-h-11 items-center text-primary underline"
            href={realmAuthorHref(locale, { realm: fields.realm, author: fields.author, kind: fields.kind })}
          >
            {m.discovery_restart_action({}, options)}
          </a>
        )}
      </div>
    );
  }
  return (
    <section aria-label={m.search_results({}, options)} className="space-y-4">
      <h2 className="break-words text-xl font-semibold">
        {m.search_realm_author_results({ handle: result.handle, realm: result.realmTitle }, options)}
      </h2>
      {result.entries.length ? (
        <ul className="divide-y border-y">
          {result.entries.map((entry) => (
            <li key={entry.id}>
              <a
                href={entry.href}
                className="group grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 focus-visible:outline-2"
              >
                <span className="min-w-0 break-words text-lg font-semibold group-hover:underline">
                  {entry.title || m.threads_untitled({}, options)}
                </span>
                <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
                {entry.excerpt && (
                  <span className="col-span-2 line-clamp-2 break-words text-sm text-muted-foreground">
                    {entry.excerpt}
                  </span>
                )}
                <time dateTime={entry.at} className="col-span-2 text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(entry.at))}
                </time>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">
          {result.next ? m.search_realm_author_page_empty({}, options) : m.search_no_results({}, options)}
        </p>
      )}
      {result.next && (
        <a
          className="inline-flex min-h-11 items-center gap-2 text-primary underline"
          href={realmAuthorHref(locale, {
            ...fields,
            realm: result.realmId,
            author: result.handle,
            cursor: result.next,
          })}
        >
          {m.public_account_next({}, options)}
          <ArrowRight className="size-4" aria-hidden="true" />
        </a>
      )}
    </section>
  );
}
