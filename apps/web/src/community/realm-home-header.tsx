import { useId, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ImageSources } from '../shell/cover-credit';
import { realmRulesAnchor } from './realm-destination';
import type { RealmHome } from './realm-page-model';
import {
  CommunityAvatar,
  CommunityBanner,
  CommunityMemberCount,
  CommunityRules,
  ImageCredit,
} from './community-presentation-parts';

/** Present the Realm identity with the actions for its current visit. */
export function RealmHomeHeader({
  realm,
  participation,
  renderName,
  current = false,
  about,
  management,
  showDetails = true,
}: {
  realm: RealmHome;
  participation?: ReactNode;
  current?: boolean;
  renderName?: ((name: string) => ReactNode) | undefined;
  about?: ReactNode;
  management?: ReactNode;
  showDetails?: boolean;
}) {
  const presentationId = useId();
  const headingId = `${presentationId}-realm-heading`;
  if (realm.presentation?.state === 'hidden') return null;
  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const avatar = community?.avatar.state === 'available' ? community.avatar.value : null;
  const banner = community?.banner.state === 'available' ? community.banner.value : null;
  const name = community?.name ?? realm.title;
  const description = community ? community.description : realm.summary;
  return (
    <section
      className="min-w-0 space-y-4 text-start text-foreground [overflow-wrap:anywhere]"
      aria-labelledby={headingId}
      data-slot="realm-home-presentation"
    >
      {showDetails && banner ? (
        <div className="overflow-hidden rounded-xl">
          <CommunityBanner banner={banner} realmId={realm.id} />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border pb-3 sm:pb-4">
        <div className="flex min-w-0 flex-[1_1_22rem] items-start gap-3 sm:gap-4">
          <div className="shrink-0 [&_[data-slot=avatar]]:mt-0 [&_[data-slot=avatar]]:size-14 [&_[data-slot=avatar]]:border-0 sm:[&_[data-slot=avatar]]:size-16">
            <CommunityAvatar avatar={avatar} name={name} realmId={realm.id} />
          </div>
          <div className="min-w-0">
            <h1
              id={headingId}
              aria-current={current ? 'page' : undefined}
              className="text-xl leading-tight font-semibold tracking-tight sm:text-3xl"
            >
              {renderName ? renderName(name) : name}
            </h1>
            <div className="flex min-w-0 flex-wrap items-center gap-x-4">
              <CommunityMemberCount members={community?.members} />
              {about}
              {management}
            </div>
          </div>
        </div>
        {participation ? (
          <div
            data-slot="realm-home-participation"
            className="min-w-0 max-w-full [&_button]:max-w-full [&_button]:whitespace-normal [&_a]:max-w-full [&_a]:whitespace-normal"
          >
            {participation}
          </div>
        ) : null}
      </div>
      {showDetails && description ? (
        <p className="max-w-prose leading-relaxed whitespace-pre-wrap text-muted-foreground">{description}</p>
      ) : null}
      {showDetails ? <RealmHomeDetails realm={realm} headingLevel="h2" /> : null}
    </section>
  );
}

export function RealmHomeDetails({
  realm,
  summary = false,
  showBanner = false,
  rulesTarget = false,
  headingLevel: RulesHeading = 'h3',
}: {
  realm: RealmHome;
  summary?: boolean;
  showBanner?: boolean;
  rulesTarget?: boolean;
  headingLevel?: 'h2' | 'h3';
}) {
  const localHeadingId = useId();
  const rulesHeadingId = rulesTarget ? realmRulesAnchor : localHeadingId;
  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const banner = community?.banner.state === 'available' ? community.banner.value : null;
  const description = community ? community.description : realm.summary;
  return (
    <div className="grid min-w-0 gap-5">
      {showBanner && banner ? (
        <div className="overflow-hidden rounded-xl">
          <CommunityBanner banner={banner} realmId={realm.id} />
        </div>
      ) : null}
      {summary && description ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      <section
        className="min-w-0 space-y-3 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
        aria-labelledby={rulesHeadingId}
      >
        <RulesHeading
          id={rulesHeadingId}
          tabIndex={rulesTarget ? -1 : undefined}
          className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-base font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.board_community_rules()}
        </RulesHeading>
        <CommunityRules rules={community?.rules} />
      </section>
    </div>
  );
}

export function RealmImageSources({ realm }: { realm: RealmHome }) {
  if (realm.presentation?.state !== 'available') return null;
  const community = realm.presentation.value;
  const avatar = community.avatar.state === 'available' ? community.avatar.value : null;
  const banner = community.banner.state === 'available' ? community.banner.value : null;
  if (!avatar?.credit && !banner?.credit) return null;
  return (
    <ImageSources locale={getLocale()}>
      {avatar?.credit ? <ImageCredit image={avatar} slot="avatar" /> : null}
      {banner?.credit ? <ImageCredit image={banner} slot="banner" /> : null}
    </ImageSources>
  );
}
