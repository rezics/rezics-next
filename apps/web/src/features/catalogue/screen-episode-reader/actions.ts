import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../../../kernel/client';
import { screenSeriesId } from '../screen-episode-membership.ts';
import { isScreenType } from '../contract/media-types';
import { readScreenProfile } from '../screen-profile';
import { readScreenProfileForReader } from './read';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const loadScreenProfileForReader = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    if (!isRecord(input)) throw new Error('Invalid Screen reader address');
    const value = input;
    const id = screenSeriesId(value.id);
    const context = value.context === undefined ? undefined : screenSeriesId(value.context);
    const expectedType = typeof value.expectedType === 'string' ? value.expectedType : undefined;
    if (
      !id ||
      !expectedType ||
      !isScreenType(expectedType) ||
      typeof value.locale !== 'string' ||
      !value.locale ||
      value.locale.length > 35 ||
      (value.context !== undefined && !context) ||
      (value.cursor !== undefined &&
        (typeof value.cursor !== 'string' || !value.cursor.length || value.cursor.length > 8192))
    )
      throw new Error('Invalid Screen reader address');
    let parentWindow;
    if (value.parentWindow !== undefined) {
      if (!isRecord(value.parentWindow) || expectedType !== 'schema:Episode') throw new Error('Invalid episode parent');
      const parentId = screenSeriesId(value.parentWindow.id);
      const membershipId = screenSeriesId(value.parentWindow.membershipId);
      const cursor = value.parentWindow.cursor;
      if (
        !parentId ||
        !membershipId ||
        (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 8192))
      )
        throw new Error('Invalid episode window');
      parentWindow = { id: parentId, membershipId, ...(cursor ? { cursor } : {}) };
    }
    return {
      id,
      expectedType,
      ...(parentWindow ? { parentWindow } : {}),
      locale: value.locale,
      ...(context ? { context } : {}),
      ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readScreenProfileForReader(kernelClient(), data);
  });

/** Load shared screen facts without opening an episode page for an invalid window address. */
export const loadScreenProfileFactsForReader = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    if (!isRecord(input)) throw new Error('Invalid Screen reader address');
    const id = screenSeriesId(input.id);
    const context = input.context === undefined ? undefined : screenSeriesId(input.context);
    if (!id || (input.context !== undefined && !context)) throw new Error('Invalid Screen reader address');
    return { id, ...(context ? { context } : {}) };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readScreenProfile(kernelClient(), data);
  });
