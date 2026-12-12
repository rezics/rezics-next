import { env } from 'cloudflare:workers';
import { directoryZoneFixtureIds } from '../../../kernel/fake/directory-zone-identity';

const bindings = {
  ZONES_DIRECTORY_ZONE_ID: directoryZoneFixtureIds.zones,
  REALMS_DIRECTORY_ZONE_ID: directoryZoneFixtureIds.realms,
};

export function prepareDirectoryZoneBindings() {
  const environment = env as Record<string, string | undefined>;
  const previous = Object.keys(bindings).map((key) => [key, environment[key]] as const);
  Object.assign(environment, bindings);
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete environment[key];
      else environment[key] = value;
    }
  };
}
