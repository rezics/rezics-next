import { useLocation } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { CreateZone } from '../../../features/zones/manage/create';
import { fixtureZone, zonesFixture, type Scenario } from '../../../features/zones/manage/fixtures';
import type { ListOutcome } from '../../../features/zones/manage/model';
import { zonesNavigation } from '../../../features/zones/manage/navigation';
import { ZonesOwnerWorkspace } from '../../../features/zones/manage/workspace';
import { getLocale } from '../../../paraglide/runtime.js';
import { navigationPathname } from '../../../shell/navigation';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

type VisitProps = {
  native?: ReturnType<typeof zonesFixture>;
  scenario: Scenario | 'loading' | 'signed-out';
  onNavigate?: ((href: string) => void) | undefined;
};

/** Share the synthetic native instance across visits, but retire the form when its route closes. */
export function ZoneOwnerStory({ path, ...props }: VisitProps & { path: string }) {
  return (
    <PatternStory path={path} visitor={props.scenario === 'signed-out' ? 'Signed Out' : 'Signed In'}>
      <AppShell navigation={zonesNavigation}>
        <OwnerVisit {...props} />
      </AppShell>
    </PatternStory>
  );
}

function OwnerVisit({ scenario, native, onNavigate = () => {} }: VisitProps) {
  const locale = getLocale();
  const location = useLocation();
  const path = navigationPathname({ locale, pathname: location.pathname });
  const fixture = useMemo(() => {
    if (native) return native;
    if (scenario !== 'list')
      return zonesFixture(scenario === 'loading' || scenario === 'signed-out' ? 'empty' : scenario);
    const first = { ...fixtureZone(), labels: { en: 'Night Train', ja: '夜行列車' } };
    return zonesFixture('list', undefined, [
      first,
      {
        ...first,
        id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e71',
        revision: '7',
        navigation: [{ route: '' }, { route: 'translations' }],
      },
      {
        ...first,
        id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e73',
        visibility: 'public',
        labels: { en: 'A guide to winter reading' },
        navigation: [{ route: '' }],
      },
    ]);
  }, [scenario, native]);
  if (path === '/my/zones/new') {
    return (
      <CreateZone
        initialStarter={new URLSearchParams(location.searchStr).get('starter')}
        locale={locale}
        session={scenario === 'loading' ? 'unknown' : scenario === 'signed-out' ? 'signed-out' : 'signed-in'}
        onCreate={fixture.create}
        onNavigate={onNavigate}
      />
    );
  }
  if (path !== '/my/zones') return null;
  return (
    <Directory
      scenario={scenario}
      fixture={fixture}
      deleted={new URLSearchParams(location.searchStr).get('deleted') === 'true'}
    />
  );
}

function Directory({
  scenario,
  fixture,
  deleted,
}: Pick<VisitProps, 'scenario'> & { fixture: ReturnType<typeof zonesFixture>; deleted: boolean }) {
  const locale = getLocale();
  const [outcome, setOutcome] = useState<ListOutcome | null>(() => {
    if (scenario === 'loading') return null;
    if (['signed-out', 'denied', 'actor', 'closed', 'missing', 'stale', 'unavailable'].includes(scenario))
      return { kind: scenario as Exclude<ListOutcome['kind'], 'ready'> };
    return fixture.initial();
  });
  return (
    <ZonesOwnerWorkspace
      locale={locale}
      input={{ deleted }}
      outcome={outcome}
      duplicateLayout={{
        submit: async (command) => ({
          kind: 'saved',
          zone: {
            ...fixture.initial().page.zones.find((item) => item.id === command.id)!,
            visibility: 'private',
            id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e88',
            revision: '1',
            labels: command.labels,
            primaryLanguage: command.primaryLanguage,
          },
        }),
        navigate: () => {},
      }}
      onChange={fixture.change}
      onReload={async () => setOutcome(await fixture.list({ deleted }))}
    />
  );
}
