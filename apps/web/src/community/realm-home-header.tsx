import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { createContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { coverSource } from '../media/summary';
import { ImageSources } from '../shell/cover-credit';
import { AboutPost } from '../about-post';
import { realmReference } from './realm-place';
import { realmRulesAnchor } from './realm-destination';
import type { RealmHome } from './realm-page-model';
import {
  CommunityAvatar,
  CommunityBanner,
  CommunityMemberCount,
  CommunityRules,
  ImageCredit,
} from './community-presentation-parts';

/** The guest sign-in dialog names the same destination as the header it opens from. */
export const RealmHomeReference = createContext<{ id: string; label: string } | null>(null);

function RealmHeading({
  id,
  current,
  name,
  renderName,
}: {
  id: string;
  current: boolean;
  name: string;
  renderName: ((name: string) => ReactNode) | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const [clipped, setClipped] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const linked = !!renderName;

  useLayoutEffect(() => {
    const title = heading.current;
    if (!title || linked || expanded) return;
    const measure = () => {
      // Keep the keyboard target when a resize brings the whole name into view.
      setClipped(title.scrollHeight > title.clientHeight || title.ownerDocument.activeElement === control.current);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(title);
    return () => observer?.disconnect();
  }, [name, linked, expanded]);

  return (
    <div className="flex min-w-0 max-w-full items-start gap-1">
      <h1
        id={id}
        ref={heading}
        aria-current={current ? 'page' : undefined}
        className={`min-w-0 text-xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-3xl ${!linked && !expanded ? 'line-clamp-2' : ''}`}
      >
        {renderName ? renderName(name) : name}
      </h1>
      {!linked && (clipped || expanded) && (
        <Button
          ref={control}
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-expanded={expanded}
          aria-controls={id}
          aria-label={expanded ? m.disclosure_show_less() : m.disclosure_show_more()}
          onClick={() => setExpanded(!expanded)}
          onBlur={() => {
            const title = heading.current;
            if (title && !expanded) setClipped(title.scrollHeight > title.clientHeight);
          }}
        >
          <ChevronDown aria-hidden className={expanded ? 'rotate-180' : undefined} />
        </Button>
      )}
    </div>
  );
}

/** Present the Realm identity with the actions for its current visit. */
export function RealmHomeHeader({
  realm,
  presence,
  participation,
  renderName,
  current = false,
  about,
  management,
  showDetails = true,
  showRules = true,
}: {
  realm: RealmHome;
  presence?: ReactNode;
  participation?: ReactNode;
  current?: boolean;
  renderName?: ((name: string) => ReactNode) | undefined;
  about?: ReactNode;
  management?: ReactNode;
  showDetails?: boolean;
  showRules?: boolean;
}) {
  const presentationId = useId();
  const headingId = `${presentationId}-realm-heading`;
  if (realm.presentation?.state === 'hidden') return null;
  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const avatar = community?.avatar.state === 'available' ? community.avatar.value : null;
  const banner = community?.banner.state === 'available' ? community.banner.value : null;
  const name = community?.name ?? realm.title;
  const reference = realmReference(realm.id, realm.address);
  const description = community ? community.description : realm.summary;
  return (
    <section
      className="@container/realm min-w-0 space-y-4 text-start text-foreground [overflow-wrap:anywhere]"
      aria-labelledby={headingId}
      data-slot="realm-home-presentation"
    >
      {showDetails && banner ? (
        <div className="overflow-hidden rounded-xl">
          <CommunityBanner banner={banner} realmId={realm.id} />
        </div>
      ) : null}
      <div className="group/identity relative flex min-w-0 flex-col items-start gap-x-6 gap-y-2 border-b border-border pb-3 sm:pb-4 @3xl/realm:flex-row @3xl/realm:has-[[data-membership-feedback]]:flex-wrap @3xl/realm:has-[[data-slot=content-action-trigger]]:pe-12">
        <div className="flex min-w-0 max-w-full items-start gap-3 sm:gap-4 @max-3xl/realm:group-has-[[data-slot=content-action-trigger]]/identity:pe-12 @3xl/realm:flex-[1_0_55%]">
          <div className="shrink-0 [&_[data-slot=avatar]]:mt-0 [&_[data-slot=avatar]]:size-14 [&_[data-slot=avatar]]:border-0 sm:[&_[data-slot=avatar]]:size-16">
            <CommunityAvatar avatar={avatar} name={name} realmId={realm.id} />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <RealmHeading
                key={renderName ? 'linked' : realm.id}
                id={headingId}
                current={current}
                name={name}
                renderName={renderName}
              />
              <bdi
                id={`${presentationId}-reference`}
                dir="ltr"
                className="min-w-0 text-sm font-medium text-muted-foreground"
              >
                {reference}
              </bdi>
            </div>
            {current && !showDetails && description?.trim() ? (
              <p dir="auto" className="mt-1 line-clamp-2 max-w-prose text-sm leading-5 text-muted-foreground">
                {description}
              </p>
            ) : null}
            <div className="flex min-w-0 flex-wrap items-center gap-x-3">
              <CommunityMemberCount members={community?.members} />
              {presence}
              {about}
              {management}
            </div>
          </div>
        </div>
        {participation ? (
          <div
            data-slot="realm-home-participation"
            role="group"
            aria-labelledby={headingId}
            aria-describedby={`${presentationId}-reference`}
            className="ms-auto min-w-0 max-w-full @3xl/realm:has-[[data-membership-feedback]]:basis-full [&_button]:max-w-full [&_button]:whitespace-normal [&_a]:max-w-full [&_a]:whitespace-normal"
          >
            <RealmHomeReference value={{ id: realm.id, label: `${name} · ${reference}` }}>
              {participation}
            </RealmHomeReference>
          </div>
        ) : null}
      </div>
      {showDetails && description ? (
        <p className="max-w-prose leading-relaxed whitespace-pre-wrap text-muted-foreground">{description}</p>
      ) : null}
      {showDetails && showRules ? <RealmHomeDetails realm={realm} /> : null}
    </section>
  );
}

export function RealmHomeDetails({ realm, about = false }: { realm: RealmHome; about?: boolean }) {
  const localHeadingId = useId();
  if (realm.presentation?.state === 'hidden') return null;
  const RulesHeading = about ? 'h3' : 'h2';
  const rulesHeadingId = about ? realmRulesAnchor : localHeadingId;
  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const banner = community?.banner.state === 'available' ? community.banner.value : null;
  const description = community ? community.description : realm.summary;
  return (
    <div className="grid min-w-0 gap-5">
      {about && banner ? (
        <div className="overflow-hidden rounded-xl">
          <CommunityBanner banner={banner} realmId={realm.id} />
        </div>
      ) : null}
      {about && description ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {about && <AboutPost owner={{ kind: 'realm', id: realm.id }} />}
      <section
        className="min-w-0 space-y-3 [&_a]:h-auto [&_a]:max-w-full [&_a]:whitespace-normal"
        aria-labelledby={rulesHeadingId}
      >
        <RulesHeading
          id={rulesHeadingId}
          tabIndex={about ? -1 : undefined}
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
  const avatar =
    community.avatar.state === 'available' && coverSource(community.avatar.value) ? community.avatar.value : null;
  const banner =
    community.banner.state === 'available' && coverSource(community.banner.value) ? community.banner.value : null;
  if (!avatar && !banner) return null;
  return (
    <ImageSources locale={getLocale()}>
      {avatar ? <ImageCredit image={avatar} slot="avatar" /> : null}
      {banner ? <ImageCredit image={banner} slot="banner" /> : null}
    </ImageSources>
  );
}
