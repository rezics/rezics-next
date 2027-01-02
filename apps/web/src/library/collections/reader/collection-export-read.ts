import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import { projectBuiltinWindow, type BuiltinWindow } from './collection-export-pages';
import { EXPORT_CURSOR_CHARS } from '../../private-export/contract';
import { locales } from '../../../paraglide/runtime.js';
import type { SessionEnv } from '../../../session/client';
import { validatePublicOrigin } from '../../../shell/origin';
import { isPlatformClosedError } from '../../../session/reading-policy';
import { LibraryReadForbiddenError, StaleCursorError } from '../../read-result';
import { isNotFound } from '@tanstack/react-router';
import { collectionResultMatches, collectionRequestVariant, loadEditableCollectionPage } from './collection-load';
import type { CollectionPublicContext } from './collection-public-document';
import {
  finishCollectionExport,
  validateCollectionExportCapture,
  type CollectionExportCapture,
  type CollectionExportFormat,
} from './collection-export-request';

/** Reconstruct the exact addressed read; later pages and malformed address claims cannot silently restart. */
function exportAddress(capture: CollectionExportCapture): {
  id: string;
  editor: boolean;
  search: Record<string, string | string[]>;
} {
  const [kind, id, cursor, editor, entries] = JSON.parse(capture.provenance.request);
  if (kind !== 'page' || id !== capture.id || cursor !== null || typeof editor !== 'boolean' || !Array.isArray(entries))
    throw new Error('Invalid Collection export address');
  const search: Record<string, string | string[]> = {};
  for (const entry of entries) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      typeof entry[0] !== 'string' ||
      !(
        typeof entry[1] === 'string' ||
        (Array.isArray(entry[1]) && entry[1].every((value: unknown) => typeof value === 'string'))
      )
    )
      throw new Error('Invalid Collection export search');
    search[entry[0]] = entry[1];
  }
  const address = { id, editor, search };
  if (collectionRequestVariant(address) !== capture.provenance.request)
    throw new Error('Invalid Collection export address');
  return address;
}

export async function loadCollectionExport(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  capture: CollectionExportCapture,
  context: CollectionPublicContext,
  format: CollectionExportFormat = 'item-list',
) {
  return finishCollectionExport(
    capture,
    context,
    () =>
      loadEditableCollectionPage(
        client,
        request,
        sessionEnv,
        {
          ...exportAddress(capture),
          ...(capture.filter ? { filter: capture.filter } : {}),
        },
        capture.provenance.mode,
      ),
    format,
  );
}

export const readCollectionExport = createServerFn({ method: 'POST' })
  .validator((input: { capture: unknown; context: CollectionPublicContext; format?: CollectionExportFormat }) => {
    const format = input.format ?? 'item-list';
    if (format !== 'item-list' && format !== 'markdown') throw new Error('Invalid Collection export format');
    if (!locales.includes(input.context?.locale)) throw new Error('Invalid Collection export locale');
    return { capture: validateCollectionExportCapture(input.capture), context: input.context, format };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const environment = env as Partial<SessionEnv> & { PUBLIC_ORIGIN?: string };
    const context =
      data.format === 'markdown'
        ? { ...data.context, origin: validatePublicOrigin(environment.PUBLIC_ORIGIN, request.url) }
        : data.context;
    const client = kernelClient(context.locale);
    return loadCollectionExport(client, request, environment, data.capture, context, data.format);
  });

/** Authorize a single owner window. Only the ordered link projection leaves this operation. */
export const readPagedCollectionExport = createServerFn({ method: 'POST' })
  .validator((input: { capture: unknown; cursor: string | null; locale: CollectionPublicContext['locale'] }) => {
    const capture = validateCollectionExportCapture(input.capture);
    if (
      !capture.dynamic ||
      capture.provenance.mode !== 'session' ||
      !locales.includes(input.locale) ||
      (input.cursor !== null &&
        (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > EXPORT_CURSOR_CHARS))
    )
      throw new Error('Invalid built-in export');
    return { capture, cursor: input.cursor, locale: input.locale };
  })
  .handler(async ({ data }): Promise<BuiltinWindow> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { capture, cursor, locale } = data;
    const request = getRequest();
    const { loadCollectionRequest, validateCollectionPageInput } = await import('../collection-queries');
    const address = validateCollectionPageInput({
      ...exportAddress(capture),
      credentialMode: 'session',
      ...(cursor ? { cursor } : {}),
    });
    try {
      const page = await loadCollectionRequest(request, address);
      if (!collectionResultMatches(page, address, 'session', capture.provenance.viewerId)) return { state: 'changed' };
      const origin = validatePublicOrigin((env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN, request.url);
      return projectBuiltinWindow(page, capture, cursor, { locale, origin });
    } catch (error) {
      const changed =
        isNotFound(error) ||
        isPlatformClosedError(error) ||
        error instanceof LibraryReadForbiddenError ||
        error instanceof StaleCursorError;
      return { state: changed ? 'changed' : 'unavailable' };
    }
  });
