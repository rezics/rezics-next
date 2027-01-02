import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { Menu } from '@rezics/ui/menu';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { ArrowDown, ArrowUp, Check, ChevronDown, Download, ExternalLink, Info, Play, Store } from 'lucide-react';
import { useRef, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { useFeatureSlots } from '../../../../shell/feature-slots';
import type { PurchaseChannel } from '../../../../subject/purchase-channel';
import { m } from '../../../../paraglide/messages.js';
import { gameExternalReading } from '../external';
import { gameReleaseType } from '../../work-release-cards';
import { GameStoreContext, SubjectPurchaseSlot } from '../../../pages/subject-slots';
import { subjectPurchaseChannels } from '../../../pages/subject-purchase-channels';
import { useCalendarDay } from '../calendar';
import { readGameAccess, accessOpen } from '../access';
import { ReleaseStage } from './stage';
import { GameLibraryLinks, GameWallet } from './acquire';
import { GamePlayContext, GamePackagesContext } from './lead';
import { ReleasePackages } from './packages';
import { action } from './controls';
import { useReaderFocus } from './focus';
import { jumpWithinGame } from './navigation';
import { usePanelAnchor } from '../../../pages/overview-context';

export type GameExternalLinkProps = {
  subject: SubjectRead['subject'];
  locale: string;
  children?: ReactNode;
  related?: SubjectRead['related'];
};

export function GameExternalLinks({
  subject,
  locale,
  fields,
  current,
  children,
  packages,
  related,
  inLead = false,
  contents,
}: GameExternalLinkProps & {
  fields: readonly string[];
  current: () => boolean;
  inLead?: boolean;
  packages?:
    | { definitions: Pick<Release, 'types' | 'properties'>; realm?: string | undefined; visitHref?: string | undefined }
    | undefined;
  contents?: { spoiler: number; related: SubjectRead['related'] };
}) {
  const access = usePanelAnchor('game-access');
  const today = useCalendarDay();
  const stage = readGameAccess(subject, packages?.definitions, locale);
  const open = accessOpen(stage, today);
  const start = usePanelAnchor('game-contents-start');
  const reading = gameExternalReading(subject, fields);
  const { subjectPurchase } = useFeatureSlots();
  const group = useRef<HTMLDivElement>(null);
  const focus = useReaderFocus(current, () => group.current?.focus());
  const stores: PurchaseChannel[] = [];
  const links = reading.links.filter(({ property, url, sources, path, ordinal }) => {
    // Only a mounted purchase control can group identical store listings with other channels.
    if ((!children && !contents) || !subjectPurchase?.publicRegion || property !== 'rezics:gameStoreUrl') return true;
    stores.push({
      platform: m.game_reader_external_store({}, { locale: locale as never }),
      url: url.href,
      listing: { sources: sources.map((source) => source.href), path, ordinal, navigate: focus.navigate },
    });
    return false;
  });
  if (contents) {
    if (!links.length && !subjectPurchase?.publicRegion) return children;
    const channels = subjectPurchaseChannels(
      subject.statements['rezics:distributedOn'] ?? [],
      contents.related,
      locale,
      contents.spoiler,
    );
    const o = { locale: locale as never };
    const title = m.game_access_title({}, o);
    // The public slot may supply a Buy control, an empty state or just recovery actions.
    const shortcut =
      'ui-touch-target items-center gap-1 text-sm font-medium text-destination hover:underline focus-visible:underline';
    return (
      <>
        <a
          id={start}
          href={'#' + access}
          onClick={jumpWithinGame}
          className={cn(
            shortcut,
            'scroll-mt-32',
            links.length
              ? 'inline-flex'
              : 'hidden group-has-[[data-slot=game-access]_[data-slot=subject-buy]]/game-contents:inline-flex',
          )}
        >
          {title} <ArrowDown className="size-4" aria-hidden />
        </a>
        {children}
        <div
          className="flex min-w-0 flex-wrap items-start gap-3 border-t border-border pt-4 has-[>[data-slot=subject-purchase]:empty:last-child]:hidden"
          data-slot="game-access"
        >
          <div
            className={cn(
              'w-full flex-wrap items-center justify-between gap-x-3',
              links.length
                ? 'flex'
                : 'hidden group-has-[[data-slot=game-access]_[data-slot=subject-buy]]/game-contents:flex',
            )}
          >
            <h3 id={access} tabIndex={-1} className="scroll-mt-32 font-semibold">
              {title}
            </h3>
            <a href={'#' + start} onClick={jumpWithinGame} className={cn(shortcut, 'inline-flex')}>
              <ArrowUp className="size-4" aria-hidden /> {m.subject_contents({}, o)}
            </a>
          </div>
          <GameStoreContext value={{ subjectId: subject.id, stores }}>
            <SubjectPurchaseSlot
              region="public"
              context={{ subjectId: subject.id, subjectType: subject.type, locale, channels }}
            />
          </GameStoreContext>
          {links.length > 0 && (
            <div
              ref={group}
              data-slot="game-external-links"
              tabIndex={-1}
              className="flex min-w-0 max-w-full flex-wrap gap-3 max-sm:w-full"
            >
              {(['rezics:gamePlayUrl', 'schema:downloadUrl', 'rezics:gameStoreUrl'] as const).map((property) => (
                <GameChannel
                  key={property}
                  links={links.filter((link) => link.property === property)}
                  locale={locale}
                  navigate={focus.navigate}
                />
              ))}
            </div>
          )}
        </div>
      </>
    );
  }
  const actions =
    open && (links.length || reading.version) ? (
      <GameActions
        reading={{ ...reading, links }}
        group={group}
        navigate={focus.navigate}
        locale={locale}
        inLead={inLead}
        release={subject.type === gameReleaseType}
        playtest={stage?.state === 'published' && stage.stage === 'playtest'}
      />
    ) : null;
  return (
    <>
      {children && (
        <GameStoreContext value={{ subjectId: subject.id, stores, closed: !open }}>
          <GamePlayContext
            value={
              inLead ? (
                <>
                  <ReleaseStage
                    access={stage}
                    today={today}
                    locale={locale}
                    subject={subject}
                    related={related}
                    definitions={packages?.definitions}
                    realm={packages?.realm}
                  />
                  {actions}
                  {open && !packages?.realm && stage?.state === 'published' && stage.stage === 'full' && (
                    <GameWallet subject={subject} locale={locale} />
                  )}
                  {open && !packages?.realm && <GameLibraryLinks subject={subject} locale={locale} />}
                </>
              ) : null
            }
          >
            <GamePackagesContext
              value={
                open &&
                packages && (
                  <ReleasePackages
                    {...packages}
                    current={current}
                    subject={subject}
                    locale={locale}
                    version={reading.version}
                    versionSources={reading.versionSources}
                  />
                )
              }
            >
              {children}
            </GamePackagesContext>
          </GamePlayContext>
        </GameStoreContext>
      )}
      {!inLead && actions}
    </>
  );
}

function GameActions({
  reading,
  group,
  navigate,
  locale,
  inLead,
  release,
  playtest,
}: {
  inLead: boolean;
  release: boolean;
  playtest: boolean;
  reading: ReturnType<typeof gameExternalReading>;
  group: Ref<HTMLDivElement>;
  navigate: MouseEventHandler<HTMLAnchorElement>;
  locale: string;
}) {
  const o = { locale: locale as never };
  const labels = {
    'rezics:gamePlayUrl': playtest ? m.game_stage_play({}, o) : m.game_reader_external_play({}, o),
    'schema:downloadUrl': m.game_reader_external_download({}, o),
    'rezics:gameStoreUrl': m.game_reader_external_store({}, o),
  };
  const external = {
    target: '_blank',
    rel: 'noopener noreferrer nofollow',
    onClick: navigate,
    onAuxClick: navigate,
  };
  const destination = ({ property, url, path, ordinal }: (typeof reading.links)[number], primary: boolean) => {
    const Icon = property === 'rezics:gamePlayUrl' ? Play : property === 'schema:downloadUrl' ? Download : Store;
    return (
      <a
        {...external}
        className={cn(
          buttonVariants({ variant: primary ? 'default' : 'outline' }),
          action,
          'h-auto min-h-11 min-w-0 max-w-full gap-2 py-2 sm:gap-3',
          inLead &&
            primary &&
            (release ? 'w-full justify-center px-2' : 'min-h-12 px-3 text-[0.9375rem] sm:px-5 sm:text-base'),
        )}
        href={url.href}
      >
        <Icon aria-hidden="true" className={property === 'rezics:gamePlayUrl' ? 'fill-current' : undefined} />
        <span
          className={cn(
            'flex min-w-0 flex-wrap items-center gap-x-3 wrap-anywhere whitespace-normal',
            inLead && primary && release && 'justify-center',
          )}
        >
          {labels[property]}
          <bdi
            className={cn(
              'min-w-0 wrap-anywhere text-xs font-normal opacity-80',
              inLead && primary && release && 'basis-full text-center',
            )}
            dir="ltr"
          >
            {url.host}
            {path}
            {ordinal && ` (${ordinal})`}
          </bdi>
        </span>
        <ExternalLink aria-hidden="true" className="size-3.5" />
      </a>
    );
  };
  const [primary, ...others] = reading.links;
  const sources = ({ sources }: (typeof reading.links)[number]) =>
    sources.map((source) => (
      <p className="text-xs text-muted-foreground" key={source.href}>
        {m.subject_source({}, o)}{' '}
        <a {...external} href={source.href} className="text-primary underline underline-offset-4">
          <bdi dir="ltr">{source.host}</bdi>
        </a>
      </p>
    ));
  const list = (links: typeof reading.links) => (
    <ul className="flex min-w-0 flex-wrap gap-3">
      {links.map((link) => (
        <li key={link.id} className="min-w-0 max-w-full space-y-1">
          {destination(link, !inLead && link === primary)}
          {sources(link)}
        </li>
      ))}
    </ul>
  );
  if (inLead && primary) {
    const heading = others.length ? m.sources_external_links({}, o) : m.subject_sources({}, o);
    return (
      <div
        data-slot="game-external-links"
        className="flex min-w-0 flex-wrap items-center gap-1 wrap-anywhere"
        tabIndex={-1}
        ref={group}
      >
        <div className={release ? 'min-w-0 flex-1' : 'min-w-0 max-w-[calc(100%-3rem)]'}>
          {destination(primary, true)}
        </div>
        <Popover>
          <PopoverTrigger
            aria-label={heading}
            render={
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="ui-touch-target shrink-0 text-muted-foreground"
              />
            }
          >
            {others.length ? <ChevronDown aria-hidden="true" /> : <Info aria-hidden="true" />}
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] overflow-auto wrap-anywhere"
          >
            <PopoverTitle>{heading}</PopoverTitle>
            {release && primary.path && (
              <bdi className="text-sm text-muted-foreground wrap-anywhere" dir="ltr">
                {primary.url.host}
                {primary.path}
              </bdi>
            )}
            {sources(primary)}
            {others.length > 0 && list(others)}
            <PopoverDescription>{m.game_reader_external_notice({}, o)}</PopoverDescription>
          </PopoverContent>
        </Popover>
        {(release || reading.version) && (
          <p className="flex w-full min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {reading.version && (
              <span>
                {m.game_reader_external_version({}, o)} <bdi>{reading.version}</bdi>
              </span>
            )}
            {release && (
              <bdi className="min-w-0 wrap-anywhere" dir="ltr">
                {primary.url.host}
              </bdi>
            )}
          </p>
        )}
      </div>
    );
  }
  return (
    <div data-slot="game-external-links" className="min-w-0 space-y-2 wrap-anywhere" tabIndex={-1} ref={group}>
      {reading.version && (
        <p className="text-sm font-medium">
          {m.game_reader_external_version({}, o)} <bdi>{reading.version}</bdi>
        </p>
      )}
      {reading.links.length > 0 && (
        <>
          {list(reading.links)}
          <p className="text-sm text-muted-foreground">{m.game_reader_external_notice({}, o)}</p>
        </>
      )}
    </div>
  );
}

/** Each action owns its own ordered channels. A download can never become the default Play URL. */
function GameChannel({
  links,
  locale,
  navigate,
}: {
  links: ReturnType<typeof gameExternalReading>['links'];
  locale: string;
  navigate: MouseEventHandler<HTMLAnchorElement>;
}) {
  const first = links[0];
  if (!first) return null;
  const o = { locale: locale as never };
  const play = first.property === 'rezics:gamePlayUrl';
  const store = first.property === 'rezics:gameStoreUrl';
  const Icon = play ? Play : store ? Store : Download;
  const label = play
    ? m.game_reader_external_play({}, o)
    : store
      ? m.offer_buy({}, o)
      : m.game_reader_external_download({}, o);
  const title = play
    ? m.game_play_channels({}, o)
    : store
      ? m.subject_purchase_channels({}, o)
      : m.game_download_channels({}, o);
  const external = { target: '_blank', rel: 'noopener noreferrer nofollow', onClick: navigate, onAuxClick: navigate };
  const variant = store ? 'default' : 'outline';
  return (
    <ButtonGroup aria-label={title} className="min-w-0 max-w-full max-sm:w-full sm:w-60">
      <a
        {...external}
        href={first.url.href}
        data-slot="button"
        className={cn(buttonVariants({ variant, size: 'lg' }), 'ui-control-lg h-auto min-w-0 flex-1 gap-3 py-2')}
      >
        <Icon aria-hidden="true" className={play ? 'fill-current' : undefined} />
        <span className="min-w-0 text-start whitespace-normal wrap-anywhere">
          {label}
          <bdi className="block text-xs font-normal opacity-80" dir="ltr">
            {first.url.host}
            {first.path}
            {first.ordinal && ' (' + first.ordinal + ')'}
          </bdi>
        </span>
        <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
      </a>
      {(play || links.length > 1 || first.sources.length > 0) && (
        <Menu
          title={title}
          closeOnNavigation
          trigger={
            <Button
              type="button"
              variant={variant}
              size="icon-lg"
              aria-label={title}
              className="ui-touch-target relative h-auto shrink-0 before:absolute before:inset-y-2 before:start-0 before:w-px before:bg-current/25"
            >
              <ChevronDown aria-hidden="true" />
            </Button>
          }
          content={
            <div className="ui-menu-list grid min-w-0 divide-y wrap-anywhere">
              {links.map(({ id, url, path, ordinal, sources }) => (
                <div key={id} className="min-w-0">
                  <a {...external} className="ui-menu-row" href={url.href}>
                    <bdi dir="ltr">
                      {url.host}
                      {path}
                      {ordinal && ' (' + ordinal + ')'}
                    </bdi>
                    {id === first.id ? (
                      <Check aria-hidden="true" className="size-4 shrink-0" />
                    ) : (
                      <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                    )}
                  </a>
                  {sources.map((source) => (
                    <a
                      {...external}
                      key={source.href}
                      className="ui-menu-row justify-start text-xs text-primary"
                      href={source.href}
                    >
                      {m.subject_source({}, o)} <bdi dir="ltr">{source.host}</bdi>
                    </a>
                  ))}
                </div>
              ))}
              <p className="max-w-xs p-3 text-xs text-muted-foreground">{m.game_reader_external_notice({}, o)}</p>
            </div>
          }
        />
      )}
    </ButtonGroup>
  );
}
