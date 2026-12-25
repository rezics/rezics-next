import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import type { CoverSummary } from '@rezics/ui/cover';
import { MediaImage } from '@rezics/ui/media-image';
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
  verifiedAs?: string | undefined;
  organization?: boolean;
  bio?: string | null | undefined;
  bioLang?: string | undefined;
  avatar?:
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
  const point = image?.focalPoint;
  return (
    <div data-slot="profile-card" className="bg-popover text-start text-sm text-popover-foreground wrap-anywhere">
      {image && (
        <MediaImage
          media={image.media}
          width={image.width}
          height={image.height}
          placeholder={image.placeholder}
          variants={image.variants}
          src={({ media, format, width }) => coverSrc(media, format, width)}
          sizes="336px"
          alt=""
          priority
          frame={3}
          className="rounded-none [&_img]:[object-position:inherit] [&_picture]:[object-position:inherit]"
          style={{ objectPosition: point ? `${point.x * 100}% ${point.y * 100}%` : 'center' }}
          onImageError={() => setFailed(image.media)}
        />
      )}
      <div className="px-4 pb-4 pt-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div
            className={cn(
              'relative [&_[data-slot=avatar]]:size-16 [&_[data-slot=avatar]]:ring-4 [&_[data-slot=avatar]]:ring-popover',
              image && '-mt-11',
            )}
          >
            <AccountAvatar
              accountId={id}
              size="xl"
              organization={!!organization}
              src={avatar?.withheld ? undefined : avatarSrc(avatar)}
            >
              {initials(name)}
            </AccountAvatar>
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
          {subtitle && subtitle !== name && <bdi className="mt-0.5 block text-muted-foreground">{subtitle}</bdi>}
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
