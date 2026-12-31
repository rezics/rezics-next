import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { UserRound } from 'lucide-react';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { ResourceMoreActions } from '../report/content-actions';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { accountLookupHref, subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import type { AccountDiscoverySummary } from './discovery';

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
  const href = accountLookupHref(locale, account.handle);
  const verified = account.verifiedAgent;
  const biography = account.context?.biography;
  const description =
    biography?.state === 'available' && biography.text ? biography.text + (biography.truncated ? '…' : '') : undefined;
  const avatarName = account.displayName || account.handle;
  const visual = (
    <FeedCardVisual shape="square" className="overflow-hidden rounded-full">
      {account.avatar ? (
        <Cover
          subject={{ id: account.id, title, types: [] }}
          cover={account.avatar}
          ratio="1:1"
          size="fill"
          src={coverSrc}
          decorative
        />
      ) : (
        <AccountAvatar size="default" accountId={account.id} organization={account.accountKind === 'organization'}>
          {avatarName ? initials(avatarName) : <UserRound aria-hidden className="size-6" />}
        </AccountAvatar>
      )}
    </FeedCardVisual>
  );
  return (
    <FeedCard
      as="div"
      data-discovery-account={account.id}
      title={title}
      {...(href !== undefined ? { href } : {})}
      visual={visual}
      menu={
        href && (
          <ResourceMoreActions
            target={{ kind: 'account', id: account.id }}
            canonicalHref={href}
            contentTitle={title}
            shareTitle={title}
          />
        )
      }
      byline={
        account.handle && account.displayName && account.displayName !== `@${account.handle}` ? (
          <bdi className="break-words">@{account.handle}</bdi>
        ) : null
      }
      linkPreview={{
        title,
        subtitle: account.handle ? `@${account.handle}` : kind,
        description,
        visual,
      }}
      preview={
        description ? (
          <p className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{description}</p>
        ) : undefined
      }
      metadata={
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{kind}</span>
          {account.automated ? <span>{m.discovery_account_automated({}, options)}</span> : null}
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
