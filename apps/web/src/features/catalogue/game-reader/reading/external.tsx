import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { ChevronDown, Download, ExternalLink, Info, Play, Store } from 'lucide-react';
import { useRef, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { useFeatureSlots } from '../../../../shell/feature-slots';
import { GameStoreContext, type PurchaseChannel } from '../../../../subject/purchase-channel';
import { m } from '../../../../paraglide/messages.js';
import { useSubjectCommunityReading } from '../../../pages/subject-community-lifetime';
import { gameDestinationFields, gameExternalReading, gameReleaseType } from '../external';
import { GamePlayContext } from './lead';
import { action } from './controls';
import { useReaderFocus } from './focus';

type Props = {
  subject: SubjectRead['subject'];
  locale: string;
  children?: ReactNode;
};

export function GameReleaseLinks({
  source,
  digest,
  reader,
  realm,
  spoiler,
  definitions,
  ...props
}: Props & {
  source: object;
  digest: string;
  reader: string | null;
  realm?: string | undefined;
  spoiler?: number | undefined;
  definitions: Pick<Release, 'types' | 'properties'>;
}) {
  const { subject, locale } = props;
  const reading = useSubjectCommunityReading({
    source,
    reader,
    spoiler,
    descriptor: JSON.stringify([
      subject.id,
      subject.context,
      subject.type,
      subject.revision,
      subject.release,
      digest,
      locale,
      realm,
    ]),
  });
  return reading.available && subject.type === gameReleaseType ? (
    <GameExternalLinks
      key={reading.key}
      {...props}
      fields={gameDestinationFields(definitions, subject.type)}
      current={reading.isCurrent}
      inLead={!!props.children}
    />
  ) : (
    (props.children ?? null)
  );
}

export function GameExternalLinks({
  subject,
  locale,
  fields,
  current,
  children,
  inLead = false,
}: Props & { fields: readonly string[]; current: () => boolean; inLead?: boolean }) {
  const reading = gameExternalReading(subject, fields);
  const { subjectPurchase } = useFeatureSlots();
  const group = useRef<HTMLDivElement>(null);
  const focus = useReaderFocus(current, () => group.current?.focus());
  const stores: PurchaseChannel[] = [];
  const links = reading.links.filter(({ property, url, sources, path, ordinal }) => {
    // Only a mounted purchase control can group identical store listings with other channels.
    if (!children || !subjectPurchase?.publicRegion || property !== 'rezics:gameStoreUrl') return true;
    stores.push({
      platform: m.game_reader_external_store({}, { locale: locale as never }),
      url: url.href,
      listing: { sources: sources.map((source) => source.href), path, ordinal, navigate: focus.navigate },
    });
    return false;
  });
  const actions =
    links.length || reading.version ? (
      <GameActions
        reading={{ ...reading, links }}
        group={group}
        navigate={focus.navigate}
        locale={locale}
        inLead={inLead}
        release={subject.type === gameReleaseType}
      />
    ) : null;
  return (
    <>
      {children && (
        <GameStoreContext value={{ subjectId: subject.id, stores }}>
          <GamePlayContext value={inLead ? actions : null}>{children}</GamePlayContext>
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
}: {
  inLead: boolean;
  release: boolean;
  reading: ReturnType<typeof gameExternalReading>;
  group: Ref<HTMLDivElement>;
  navigate: MouseEventHandler<HTMLAnchorElement>;
  locale: string;
}) {
  const o = { locale: locale as never };
  const labels = {
    'rezics:gamePlayUrl': m.game_reader_external_play({}, o),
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
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 wrap-anywhere whitespace-normal">
          {labels[property]}
          <bdi
            className={cn(
              'min-w-0 wrap-anywhere text-xs font-normal opacity-80',
              inLead && primary && release && 'sr-only',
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
