import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ExternalLink } from 'lucide-react';
import { useRef, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { useFeatureSlots } from '../../../../shell/feature-slots';
import { GameStoreContext, type PurchaseChannel } from '../../../../subject/purchase-channel';
import { m } from '../../../../paraglide/messages.js';
import { useSubjectCommunityReading } from '../../../pages/subject-community-lifetime';
import { gameDestinationFields, gameExternalReading, gameReleaseType } from '../external';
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
    />
  ) : props.children ?? null;
}

export function GameExternalLinks({
  subject,
  locale,
  fields,
  current,
  children,
}: Props & { fields: readonly string[]; current: () => boolean }) {
  const reading = gameExternalReading(subject, fields);
  const { subjectPurchase } = useFeatureSlots();
  const group = useRef<HTMLDivElement>(null);
  const focus = useReaderFocus(current, () => group.current?.focus());
  const stores: PurchaseChannel[] = [];
  const links = reading.links.filter(({ property, url, sources, path, ordinal }) => {
    // Standalone readers and the release companion have no Subject header to receive a store.
    if (!children || !subjectPurchase?.publicRegion || property !== 'rezics:gameStoreUrl') return true;
    stores.push({
      platform: m.game_reader_external_store({}, { locale: locale as never }),
      url: url.href,
      listing: { sources: sources.map((source) => source.href), path, ordinal, navigate: focus.navigate },
    });
    return false;
  });
  return (
    <>
      {children && <GameStoreContext value={{ subjectId: subject.id, stores }}>{children}</GameStoreContext>}
      {(links.length > 0 || reading.version) && (
        <GameActions reading={{ ...reading, links }} group={group} navigate={focus.navigate} locale={locale} />
      )}
    </>
  );
}

function GameActions({
  reading,
  group,
  navigate,
  locale,
}: {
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
  return (
    <div data-slot="game-external-links" className="min-w-0 space-y-2 wrap-anywhere" tabIndex={-1} ref={group}>
      {reading.version && (
        <p className="text-sm font-medium">
          {m.game_reader_external_version({}, o)} <bdi>{reading.version}</bdi>
        </p>
      )}
      {reading.links.length > 0 && (
        <>
          <ul className="flex min-w-0 flex-wrap gap-3">
            {reading.links.map(({ id, property, url, sources, path, ordinal }) => (
              <li key={id} className="min-w-0 max-w-full space-y-1">
                <a
                  {...external}
                  className={cn(
                    buttonVariants({ variant: property === 'rezics:gamePlayUrl' ? 'default' : 'outline' }),
                    action,
                    'min-h-11 gap-3 py-2',
                  )}
                  href={url.href}
                >
                  <span className="min-w-0 wrap-anywhere whitespace-normal">
                    {labels[property]}
                    <bdi className="block text-xs font-normal" dir="ltr">
                      {url.host}
                      {path}
                      {ordinal && ` (${ordinal})`}
                    </bdi>
                  </span>
                  <ExternalLink aria-hidden="true" />
                </a>
                {sources.map((source) => (
                  <p className="text-xs text-muted-foreground" key={source.href}>
                    {m.subject_source({}, o)}{' '}
                    <a {...external} href={source.href} className="text-primary underline underline-offset-4">
                      <bdi dir="ltr">{source.host}</bdi>
                    </a>
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{m.game_reader_external_notice({}, o)}</p>
        </>
      )}
    </div>
  );
}
