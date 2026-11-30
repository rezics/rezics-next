import { createServerFn } from '@tanstack/react-start';
import { readReleaseForCaller } from '../../subject/definitions';
import {
  fetchGuideActiveDigest,
  guideLocales,
  guideIdentifierLimit,
  readGuide,
  readGuideDirectory,
  readGuideType,
  type GuideAddress,
  type GuideLocale,
  type GuidePageRead,
  type GuideRead,
  type GuideTypeRead,
} from './definition-guide';
import { guideAddress } from './definition-guide-address';

export { guideAddress } from './definition-guide-address';

function requestObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid guide request');
  return value as Record<string, unknown>;
}

function locale(value: unknown): GuideLocale {
  if (typeof value !== 'string' || !guideLocales.includes(value as GuideLocale))
    throw new Error('Invalid guide locale');
  return value as GuideLocale;
}

export function guideReadRequest(value: unknown): { address: GuideAddress; locale: GuideLocale } {
  const input = requestObject(value);
  return { address: guideAddress(input.address), locale: locale(input.locale) };
}

export function guideDirectoryRequest(value: unknown): { query: string; cursor?: string; locale: GuideLocale } {
  const input = requestObject(value);
  if (typeof input.query !== 'string' || input.query.length > 512) throw new Error('Invalid guide search');
  if (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 4096))
    throw new Error('Invalid guide cursor');
  return {
    query: input.query,
    ...(input.cursor === undefined ? {} : { cursor: input.cursor as string }),
    locale: locale(input.locale),
  };
}

export function guideTypeRequest(value: unknown): { typeId: string; locale: GuideLocale } {
  const input = requestObject(value);
  if (typeof input.typeId !== 'string' || input.typeId.length === 0 || input.typeId.length > guideIdentifierLimit)
    throw new Error('Invalid Type ID');
  return { typeId: input.typeId, locale: locale(input.locale) };
}

export const readDefinitionGuide = createServerFn({ method: 'GET' })
  .validator(guideReadRequest)
  .handler(async ({ data }): Promise<GuideRead> => {
    const { withGuideReader } = await import('./definition-guide-session.server');
    return withGuideReader(data.locale, ({ client, headers }) =>
      readGuide(
        data.address,
        (digest) => readReleaseForCaller({ client, ...(digest ? { digest } : {}), headers }),
        () => readGuideDirectory(client, data.locale, '', undefined, headers),
        (typeId) => readGuideType(client, typeId, data.locale, headers),
        () => fetchGuideActiveDigest(client, headers),
      ),
    );
  });

export const readDefinitionGuideDirectory = createServerFn({ method: 'GET' })
  .validator(guideDirectoryRequest)
  .handler(async ({ data }): Promise<GuidePageRead> => {
    const { withGuideReader } = await import('./definition-guide-session.server');
    return withGuideReader(data.locale, ({ client, headers }) =>
      readGuideDirectory(client, data.locale, data.query, data.cursor, headers),
    );
  });

export const readDefinitionGuideType = createServerFn({ method: 'GET' })
  .validator(guideTypeRequest)
  .handler(async ({ data }): Promise<GuideTypeRead> => {
    const { withGuideReader } = await import('./definition-guide-session.server');
    return withGuideReader(data.locale, ({ client, headers }) =>
      readGuideType(client, data.typeId, data.locale, headers),
    );
  });
