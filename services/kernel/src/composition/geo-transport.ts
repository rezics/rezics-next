import { createHttpGeoPort, GeoInputError, GeoProjectionChangedError, type GeoPort } from '@rezics/geo';
import { ConfigError } from '../commerce/config.ts';
import type { GeoSpatialProjection } from '../geo/reader.ts';
import { ProblemError } from '../http/problem-error.ts';

export type GeoServiceConfig = { baseUrl: string; token: string };

export function readGeoServiceConfig(env: Readonly<Record<string, string | undefined>>): GeoServiceConfig | undefined {
  const baseUrl = env.KERNEL_GEO_SERVICE_URL;
  const token = env.KERNEL_GEO_SERVICE_TOKEN;
  if (baseUrl === undefined && token === undefined) return;
  const url = baseUrl && URL.parse(baseUrl);
  if (
    !url ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new ConfigError('KERNEL_GEO_SERVICE_URL');
  if (!token || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new ConfigError('KERNEL_GEO_SERVICE_TOKEN');
  return { baseUrl: url.origin, token };
}

export function geoServiceClient(config: GeoServiceConfig, deadline: number): GeoPort {
  const budget = deadline - Date.now();
  if (budget <= 0) throw new ProblemError('deadline_exceeded');
  return createHttpGeoPort({ ...config, timeoutMs: Math.min(12_000, Math.max(1, Math.floor(budget))) });
}

export function createGeoProjection(config: GeoServiceConfig): GeoSpatialProjection {
  async function read<T>(deadline: number, run: (client: GeoPort) => Promise<T>): Promise<T> {
    try {
      return await run(geoServiceClient(config, deadline));
    } catch (error) {
      if (error instanceof ProblemError) throw error;
      if (error instanceof GeoInputError) throw new ProblemError('invalid_request');
      if (error instanceof GeoProjectionChangedError) throw new ProblemError('stale_cursor');
      if (Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
      throw new ProblemError('dependency_unavailable');
    }
  }

  return {
    observe: (deadline) => read(deadline, (client) => client.observeProjection()),
    evaluate: (input, deadline) => read(deadline, (client) => client.evaluate(input)),
    query: (input, subjectIds, deadline) => read(deadline, (client) => client.query(input, { subjectIds })),
    readMany: (input, deadline) => read(deadline, (client) => client.readMany(input)),
    candidates: (input, marker, deadline) => read(deadline, (client) => client.candidates(input, marker)),
    clusters: (input, versions, marker, deadline) =>
      read(deadline, async (client) => {
        await client.verifyProjection(marker);
        return geoServiceClient(config, deadline).query(input, {
          subjectIds: versions.map(({ subjectId }) => subjectId),
          versions,
        });
      }),
    verify: (marker, deadline) => read(deadline, (client) => client.verifyProjection(marker)),
  };
}
