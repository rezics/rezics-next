import { CoverCredit } from '../shell/cover-credit';
import { ContentItem } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import type { AccountDiscoverySummary } from './discovery';

/** Only a current native handle can address the supported public account route. */
export function discoveryAccountHref(account: AccountDiscoverySummary, locale: string): string | undefined {
  return account.handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(account.handle)
    ? `/${encodeURIComponent(locale)}/@${encodeURIComponent(account.handle)}`
    : undefined;
}

export function AccountResultRow({
  account,
  kind,
  locale,
  subjectHrefFor,
}: {
  account: AccountDiscoverySummary;
  kind: string;
  locale: string;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const title =
    account.displayName || (account.handle ? `@${account.handle}` : m.discovery_unnamed_account({}, options));
  const href = discoveryAccountHref(account, locale);
  const verified = account.verifiedAgent;
  const biography = account.context?.biography;
  return (
    <ContentItem
      as="div"
      data-discovery-account={account.id}
      title={title}
      {...(href !== undefined ? { href } : {})}
      visual={
        <div className="w-[72px] sm:w-24">
          <Cover
            subject={{ id: account.id, title, types: [] }}
            cover={account.avatar}
            ratio="1:1"
            size="fill"
            src={coverSrc}
            decorative
          />
        </div>
      }
      preview={
        biography?.state === 'available' && biography.text ? (
          <p className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {biography.text}
            {biography.truncated ? '…' : null}
          </p>
        ) : undefined
      }
      metadata={
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{kind}</span>
          {account.handle && account.displayName && account.displayName !== `@${account.handle}` ? (
            <bdi className="break-words">@{account.handle}</bdi>
          ) : null}
          {account.automated ? <span>{m.discovery_account_automated({}, options)}</span> : null}
          <CoverCredit cover={account.avatar} locale={locale} />
          {verified && (
            <a
              className="text-primary underline underline-offset-4"
              href={
                subjectHrefFor?.({ id: verified.id, label: verified.label }) ??
                subjectHref({ id: verified.id, label: verified.label }, locale).href
              }
            >
              {m.discovery_verified_as({ name: verified.label }, options)}
            </a>
          )}
        </div>
      }
    />
  );
}
