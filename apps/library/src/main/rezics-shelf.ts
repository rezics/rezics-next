import { DEVICE_AUTHORIZATION_SCOPES } from '@rezics/auth-contract';
import type { Instance, RezicsLibraryQuery } from '@rezics/launcher-contract';
import { createRezicsLibraryReader, type DeviceAccess } from '@rezics/launcher-core';
import { createRezicsDeviceClient } from '../../scripts/rezics-device-authorization';
import type { createRezicsDevice } from './rezics-device';
import type { RezicsShelfApi, ShelfFailure, ShelfKind, ShelfOffer, ShelfPage } from '../shared/rezics-shelf';

export type RezicsShelfOptions = {
  issuer: string | undefined;
  catalogUrl: string;
  locale: string;
  openExternal: (uri: string) => Promise<void>;
  fetcher?: typeof fetch;
};

type Result = ShelfPage | ShelfFailure;
type Pending = {
  id: string;
  controller: AbortController;
  verificationUri?: string;
  result?: Promise<Result>;
  claimed: boolean;
};

function requestId(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu.test(value)
  ) {
    throw new Error('Invalid shelf request.');
  }
  return value;
}

function singleRequest(args: unknown[]) {
  if (args.length !== 1) throw new Error('Provide only the shelf request ID.');
  return requestId(args[0]);
}

function issuerFailure(error: unknown): ShelfFailure {
  // Only expose known outcomes, never issuer bodies, thrown transport messages or credentials.
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('The REZICS device code expired.')) return { status: 'expired' };
  if (message === 'REZICS device authorization was denied.') return { status: 'denied' };
  if (message.startsWith('REZICS is limiting new device authorizations.')) return { status: 'limited' };
  return { status: 'issuer-unavailable' };
}

type Offer = ShelfOffer | { status: 'reading' };

/** A signed-in device can read subsequent pages. The next cursor never goes through IPC. */
export function createRezicsShelf(
  options: RezicsShelfOptions,
  installations: (signal: AbortSignal) => Promise<Instance[]>,
  time?: Parameters<typeof createRezicsDeviceClient>[3],
  device?: Pick<ReturnType<typeof createRezicsDevice>, 'currentAccount' | 'authorize'>,
) {
  let current: Pending | undefined;
  let continuation: { id: string; kind: ShelfKind; cursor: string } | undefined;

  function abandonRendererRequests() {
    continuation = undefined;
    const active = current;
    current = undefined;
    active?.controller.abort();
    return active?.result?.then(() => undefined);
  }

  async function run(operation: Pending, query: RezicsLibraryQuery, notify: (offer: Offer) => void): Promise<Result> {
    const session = device?.currentAccount();
    const signal = session
      ? AbortSignal.any([operation.controller.signal, session.signal])
      : operation.controller.signal;
    let client: ReturnType<typeof createRezicsDeviceClient>;
    try {
      client = createRezicsDeviceClient(options.issuer, options.catalogUrl, options.fetcher, time);
    } catch {
      return { status: 'configuration' };
    }
    let credential: DeviceAccess;
    try {
      if (session && device) {
        notify({ status: 'reading' });
        const access = await device.authorize(DEVICE_AUTHORIZATION_SCOPES);
        if (access.signal !== session.signal) return { status: 'cancelled' };
        credential = access;
      } else
        credential = await client.authorize((userCode, verificationUri) => {
          // The device client has checked an exact issuer + /device URI and a display-safe user code.
          if (signal.aborted) return;
          operation.verificationUri = verificationUri;
          notify({ status: 'waiting', userCode, verificationUri });
        }, signal);
    } catch (error) {
      if (signal.aborted) return { status: 'cancelled' };
      return session ? { status: 'authorization-required' } : issuerFailure(error);
    } finally {
      delete operation.verificationUri;
    }
    try {
      signal.throwIfAborted();
      const { token } = credential;
      const read = createRezicsLibraryReader(
        options.catalogUrl,
        installations,
        () => credential,
        options.locale,
        options.fetcher,
      );
      const page = await read(query, signal);
      signal.throwIfAborted();
      if (page.status !== 'ready') return { status: page.status };
      if (
        page.entries.length > 24 ||
        (page.next !== null &&
          (!page.next.trim() ||
            page.next.length > 4096 ||
            /[\u0000-\u001f\u007f]/u.test(page.next) ||
            page.next.includes(token)))
      ) {
        return { status: 'unavailable' };
      }
      const entries = page.entries.map(({ subjectId, title, installations }) => ({
        subjectId,
        title: title && !title.includes(token) ? title.slice(0, 512) : null,
        installationIds: installations.map((instance) => instance.id),
      }));
      if (page.next) continuation = { id: operation.id, kind: query.kind, cursor: page.next };
      return {
        status: 'ready',
        entries,
        hasNext: !!page.next,
        ...(page.metadataUnavailable && { metadataUnavailable: true }),
        ...(page.installationsUnavailable && { installationsUnavailable: true }),
      };
    } catch {
      return signal.aborted ? { status: 'cancelled' } : { status: 'unavailable' };
    }
  }

  const handlers = {
    async beginRezicsShelf(...args: unknown[]): Promise<Offer | ShelfFailure> {
      const id = requestId(args[0]);
      const kind = args[1];
      if (args.length > 3 || (kind !== 'visual-novels' && kind !== 'video-games'))
        throw new Error('Choose a REZICS shelf.');
      if (current) throw new Error('Cancel the current shelf request first.');
      let cursor: string | undefined;
      if (args[2] !== undefined) {
        const previous = requestId(args[2]);
        if (previous === id || !continuation || continuation.id !== previous || continuation.kind !== kind) {
          throw new Error('Return to the first shelf page.');
        }
        cursor = continuation.cursor;
      }
      continuation = undefined;
      const operation: Pending = { id, controller: new AbortController(), claimed: false };
      current = operation;
      const prompt = Promise.withResolvers<Offer | ShelfFailure>();
      let offered = false;
      operation.result = run(operation, { kind, ...(cursor && { cursor }) }, (offer) => {
        offered = true;
        prompt.resolve(offer);
      }).then((result) => {
        if (!offered) {
          if (current === operation) current = undefined;
          prompt.resolve(result.status === 'ready' ? { status: 'issuer-unavailable' } : result);
        }
        return result;
      });
      return prompt.promise;
    },

    async finishRezicsShelf(...args: unknown[]): Promise<Result> {
      const id = singleRequest(args);
      const operation = current;
      if (!operation?.result || operation.id !== id || operation.claimed)
        throw new Error('This shelf request is unavailable.');
      operation.claimed = true;
      try {
        const result = await operation.result;
        return current === operation ? result : { status: 'cancelled' };
      } finally {
        if (current === operation) current = undefined;
      }
    },

    async openRezicsShelfVerification(...args: unknown[]) {
      const id = singleRequest(args);
      if (!current?.verificationUri || current.id !== id)
        throw new Error('This verification page is no longer available.');
      try {
        await options.openExternal(current.verificationUri);
      } catch {
        throw new Error('Could not open the verification page. Open the displayed address in your browser.');
      }
    },

    async cancelRezicsShelf(...args: unknown[]) {
      const id = singleRequest(args);
      if (current?.id === id || continuation?.id === id) await abandonRendererRequests();
    },
  } satisfies RezicsShelfApi;

  return { handlers, abandonRendererRequests };
}
