import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { cn } from '@rezics/ui/utils';
import { BadgeCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { avatarSrc, coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { PlainLink, type PageLink } from '../../features/pages/shared';

export type ProfileCardProps = {
  id: string | null;
  name: string;
  href: string;
  link?: PageLink;
  subtitle?: string | undefined;
  status?: ReactNode;
  verifiedAs?: string | undefined;
  organization?: boolean;
  bio?: string | null | undefined;
  bioLang?: string | undefined;
  avatar?:
    | CoverSummary
    | { media: string; variants: readonly CoverSummary['variants'][number][]; withheld?: 'suitability' }
    | null
    | undefined;
  banner?: CoverSummary | null | undefined;
  stats?: ReactNode;
  action?: ReactNode;
};

export function ProfileCard({
  id,
  name,
  href,
  link: Link = PlainLink,
  subtitle,
  status,
  verifiedAs,
  organization,
  bio,
  bioLang,
  avatar,
  banner,
  stats,
  action,
}: ProfileCardProps) {
  const [failed, setFailed] = useState<string>();
  const image = banner && !banner.withheld && banner.variants.length && banner.media !== failed ? banner : null;
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const portrait =
    avatar &&
    'statement' in avatar &&
    avatar.statement &&
    !avatar.withheld &&
    avatar.variants.length &&
    avatar.media !== failedAvatar
      ? avatar
      : null;
  const subject = { id: id ?? href, title: name, types: [] };
  return (
    <div data-slot="profile-card" className="bg-popover text-start text-sm text-popover-foreground wrap-anywhere">
      {image && (
        <div onErrorCapture={() => setFailed(image.media)}>
          <Cover
            subject={subject}
            cover={image}
            size="fill"
            ratio="3:1"
            frameClassName="rounded-none ring-0"
            src={coverSrc}
            decorative
            priority
          />
        </div>
      )}
      <div className="px-4 pb-4 pt-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div
            className={cn(
              'relative [&_[data-slot=avatar]]:size-16 [&_[data-slot=avatar]]:ring-4 [&_[data-slot=avatar]]:ring-popover',
              image && '-mt-11',
            )}
          >
            {portrait ? (
              <div
                className={cn(
                  'size-16 overflow-hidden ring-4 ring-popover',
                  organization ? 'rounded-lg' : 'rounded-full',
                )}
                onErrorCapture={() => setFailedAvatar(portrait.media)}
              >
                <Cover
                  subject={subject}
                  cover={portrait}
                  ratio="1:1"
                  size="fill"
                  frameClassName="rounded-none ring-0"
                  src={coverSrc}
                  decorative
                />
              </div>
            ) : (
              <AccountAvatar
                accountId={id}
                size="xl"
                organization={!!organization}
                src={avatar?.withheld || avatar?.media === failedAvatar ? undefined : avatarSrc(avatar)}
              >
                {initials(name)}
              </AccountAvatar>
            )}
          </div>
          <div className="min-w-0 max-w-full empty:hidden">{action}</div>
        </div>
        <div className="mt-3">
          <Link
            href={href}
            className="text-base leading-tight font-bold underline-offset-4 hover:underline focus-visible:underline"
          >
            <bdi>{name}</bdi>
          </Link>
          {verifiedAs && (
            <BadgeCheck
              className="ms-1 inline-block size-4 text-primary"
              role="img"
              aria-label={m.public_account_verified({ name: verifiedAs })}
            />
          )}
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 text-muted-foreground empty:hidden">
            {subtitle && subtitle !== name && <bdi>{subtitle}</bdi>}
            {status}
          </div>
        </div>
        {bio?.trim() && (
          <p
            data-slot="profile-bio"
            dir="auto"
            lang={bioLang}
            className="mt-2.5 line-clamp-3 leading-5 whitespace-pre-line"
          >
            {bio.trim()}
          </p>
        )}
        {stats && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground tabular-nums empty:hidden">
            {stats}
          </div>
        )}
      </div>
    </div>
  );
}
