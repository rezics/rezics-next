import { editionNames } from './library/model/library-model';
import { CloudPanel as Agent } from './agent-cloud';
import type { Instance, Session } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { InstallationPicker } from './installation-picker';
import { ArrowLeft, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { forCloudAccount } from '../shared/cloud';
import type { DesktopApi } from '../shared/desktop';
import { CloudPanel as Activity } from './activity-cloud';
import { AssetLibrary } from './library/sources/asset-library';
import { CloudPanel as Sources } from './library/sources/library-cloud';
import { CloudPanel as Profiles } from './profiles-cloud';
import { CloudPanel as Saves } from './saves-cloud';
import { CloudPanel as Sync } from './sync-cloud';
import { installationMetadata } from './library/shelf/installed-games';
import type { CloudProps } from './cloud-props';

const destinations = [
  { id: 'sources', label: 'Library sources', Panel: Sources },
  { id: 'assets', label: 'Assets', Panel: AssetLibrary },
  { id: 'profiles', label: 'Game profiles', Panel: Profiles },
  { id: 'saves', label: 'Cloud saves', Panel: Saves },
  { id: 'activity', label: 'Activity', Panel: Activity },
  { id: 'agent', label: 'Agent review', Panel: Agent },
  { id: 'sync', label: 'Data and sync', Panel: Sync },
] as const;
type Destination = (typeof destinations)[number]['id'];

export function CloudWorkspace({
  accountId,
  api,
  instances,
  initialId,
  session,
  reviewAgent,
  openGame,
  refresh,
  localOnly = false,
}: {
  accountId: string;
  localOnly?: boolean;
  api: DesktopApi;
  instances: Instance[];
  initialId: string | undefined;
  session?: Session | null;
  reviewAgent?: boolean;
  openGame(game: Instance): void;
  refresh(): void;
}) {
  const [page, select] = useState<Destination>(reviewAgent ? 'agent' : initialId ? 'profiles' : 'sources');
  const [id, choose] = useState<string | null | undefined>(initialId);
  const instance = instances.find((game) => game.id === id);
  const scoped = useMemo(() => forCloudAccount(api, accountId), [api, accountId]);
  const props: CloudProps = {
    api: scoped,
    accountId,
    instances,
    instance,
    ...(page === 'agent' &&
      session?.pid &&
      !session.protection &&
      session.instanceId === instance?.id && {
        overlaySession: { sessionId: session.sessionId, startedAt: session.startedAt },
      }),
    refresh,
    openGame(target) {
      const game = instances.find((entry) => entry.id === target);
      if (game) openGame(game);
    },
  };
  if (localOnly) return <Sync {...props} localOnly />;
  const { Panel } = destinations.find((destination) => destination.id === page)!;
  const perGame = page !== 'sources' && page !== 'assets' && page !== 'sync';
  return (
    <section aria-label="Connected Library" className="stack">
      <div role="group" aria-label="Choose account tools" className="actions">
        {destinations.map(({ id: target, label }) => (
          <Button
            key={target}
            size="sm"
            variant={page === target ? 'secondary' : 'ghost'}
            aria-pressed={page === target}
            onClick={() => {
              if (target === 'profiles' && id === undefined && instances.length === 1) choose(instances[0]!.id);
              select(target);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {perGame &&
        (instance ? (
          <div className="section-heading">
            <div className="grid min-w-0 gap-1 wrap-anywhere">
              <strong>{instance.name}</strong>
              <span className="muted text-xs">
                {installationMetadata(instance, editionNames(instances).get(instance.id)).join(' · ')}
              </span>
            </div>
            <div className="actions">
              <Button size="sm" variant="outline" onClick={() => openGame(instance)}>
                <ArrowLeft aria-hidden="true" /> Open game
              </Button>
              <Button size="sm" variant="ghost" onClick={() => choose(null)}>
                <Search aria-hidden="true" /> Change installation
              </Button>
            </div>
          </div>
        ) : (
          <InstallationPicker games={instances} choose={choose} />
        ))}
      {page === 'saves' && id === null ? (
        <Button variant="outline" className="justify-self-start" onClick={() => choose(undefined)}>
          All account backups
        </Button>
      ) : (
        <Panel key={perGame ? instance?.id : page} {...props} />
      )}
    </section>
  );
}
