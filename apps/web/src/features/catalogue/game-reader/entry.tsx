import { useRouter } from '@tanstack/react-router';
import { loadGameReader } from './actions';
import { GameWork } from './view';
import type { GameReaderTransport } from './model';
import type { ReactNode } from 'react';
import type { Release } from '@rezics/definitions';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { gameDestinationFields } from './external';
import { gameReleaseType } from '../work-release-cards';
import { GameExternalLinks, type GameExternalLinkProps } from './reading/external';
import { GameContent, type GameContentProps } from './reading/contents';

const transport: GameReaderTransport = (data, signal) => loadGameReader({ data, ...(signal && { signal }) });
export function GameOverview(props: Omit<Parameters<typeof GameWork>[0], 'transport' | 'refresh'>) {
  const router = useRouter();
  return (
    <GameWork
      {...props}
      transport={transport}
      refresh={async () => {
        await router.invalidate({ sync: true });
      }}
    />
  );
}

export function GameReleaseLinks({
  source,
  digest,
  reader,
  realm,
  spoiler,
  visitHref,
  definitions,
  ...props
}: GameExternalLinkProps & {
  source: object;
  visitHref?: string | undefined;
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
      packages={props.children && digest === subject.release ? { definitions, realm, visitHref } : undefined}
    />
  ) : (
    (props.children ?? null)
  );
}

export function GameContents({
  source,
  reader,
  children,
  ...props
}: GameContentProps & { source: object; reader: string | null; children: ReactNode }) {
  const { page, locale, realm, spoiler } = props;
  const { subject, related } = page.public;
  const reading = useSubjectCommunityReading({
    source,
    reader,
    spoiler,
    descriptor: JSON.stringify([
      subject.id,
      subject.context,
      subject.release,
      subject.revision,
      page.digest,
      realm,
      locale,
    ]),
  });
  if (!reading.available || !page.admitted || page.public.account) return children;
  return (
    <div key={reading.key} className="group/game-contents min-w-0 max-w-3xl space-y-6">
      <GameExternalLinks
        subject={subject}
        locale={locale}
        fields={page.destinationFields ?? []}
        current={reading.isCurrent}
        contents={{ spoiler, related }}
      >
        <GameContent {...props}>{children}</GameContent>
      </GameExternalLinks>
    </div>
  );
}
