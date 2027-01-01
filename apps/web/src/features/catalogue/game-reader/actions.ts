import { productAddress, readGameProduct } from './product';
import { gameUuid } from '../game-profile';
import { readPackageChoice, type PackageAddress } from './package-choice';
import { readGameContent, validContentAddress, type ContentAddress, type GameContentWindow } from './contents';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient, requestLocale } from '../../../kernel/client';
import { getLocale } from '../../../paraglide/runtime.js';
import { fetchGuideRelease } from '../definition-guide';
import { readGameReader, validGameReaderAddress, type GameReaderAddress } from './model';

export const loadGameReader = createServerFn({ method: 'GET', strict: false })
  .validator((input: GameReaderAddress) => {
    if (!validGameReaderAddress(input)) throw new Error('Invalid game reader window');
    return {
      id: input.id,
      context: input.context,
      type: input.type,
      ...(input.cursor ? { cursor: input.cursor } : {}),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale() ?? getLocale();
    const client = kernelClient(locale);
    return readGameReader(client, fetchGuideRelease(client), data, locale);
  });

export const loadGameContent = createServerFn({ method: 'GET', strict: false })
  .validator((input: ContentAddress) => {
    if (!validContentAddress(input)) throw new Error('Invalid game content window');
    return {
      id: input.id,
      context: input.context,
      group: input.group,
      ...(input.cursor ? { cursor: input.cursor } : {}),
    };
  })
  .handler(async ({ data }): Promise<GameContentWindow> => {
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale() ?? getLocale();
    return readGameContent(kernelClient(locale), data, locale);
  });

export const loadPackageChoice = createServerFn({ method: 'GET', strict: false })
  .validator((input: PackageAddress) => {
    if (
      !input ||
      !validContentAddress({ ...input, group: 'packages' }) ||
      !gameUuid.test(input.holder) ||
      !gameUuid.test(input.statement)
    )
      throw new Error('Invalid package choice');
    const { id, context, holder, statement, cursor } = input;
    return { id, context, holder, statement, ...(cursor ? { cursor } : {}) };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale() ?? getLocale();
    return readPackageChoice(kernelClient(locale), data, locale);
  });

export const loadGameProduct = createServerFn({ method: 'GET', strict: false })
  .validator(productAddress)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale() ?? getLocale();
    return readGameProduct(kernelClient(locale), data, locale);
  });
