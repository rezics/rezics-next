import type { ZonePageResponse, ZonePublic } from '../../zones/appearance';
import type { DirectoryZoneRole } from '../../zones/directory/role';
import type { FakeRoute } from '../fake-modules';

export const directoryZoneFixtureIds = {
  zones: '0193ca00-0000-7000-8000-000000000011',
  realms: '0193ca00-0000-7000-8000-000000000012',
} as const;

const labels = {
  zones: { en: 'Zones', 'zh-Hant': '區域' },
  realms: { en: 'Realms', 'zh-Hant': '社群' },
} as const;

/** Synthetic public identities for the connected Storybook directory routes. */
export function directoryZoneFixtureIdentity(role: DirectoryZoneRole): ZonePublic {
  return {
    id: directoryZoneFixtureIds[role],
    revision: '1',
    labels: labels[role],
    primaryLanguage: 'en',
    appearance: {},
    visibility: 'public',
    navigation: [{ route: '' }],
  };
}

export const routes: FakeRoute[] = (['zones', 'realms'] as const).flatMap((role): FakeRoute[] => {
  const zone = directoryZoneFixtureIdentity(role);
  return [
    {
      method: 'GET',
      path: `/v1/zones/${zone.id}`,
      story: () => ({ status: 200, zone }),
    },
    {
      method: 'POST',
      path: `/v1/zones/${zone.id}:readPage`,
      story: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as { target?: { route?: unknown } } | null;
        if (body?.target?.route !== '') return { status: 404, code: 'not_found' };
        const page: ZonePageResponse = {
          zone,
          profile: 'directory-zone-fixture',
          template: { scope: 'route', key: '' },
          document: { root: { props: {} }, content: [] },
          reads: {},
        };
        return { status: 200, ...page };
      },
    },
  ];
});
