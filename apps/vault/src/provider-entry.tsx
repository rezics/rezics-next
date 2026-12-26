import { createRoot } from 'react-dom/client';
import { createClient, type Client } from '@rezics/vault';
import { checkOrigin, passkeyRequest } from '@rezics/vault/passkey';
import { ProviderReview } from './provider-review';
import type { CredentialRequest } from './provider';
import { browserClient, browserSync, readBrowserAccount } from './browser';
import { unlockProvider } from './account-session';
import './styles.css';

type Native = {
  webkit?: { messageHandlers?: { rezics?: { postMessage: (value: string) => Promise<string> } } };
  VaultProvider?: { postMessage: (value: string) => void };
  vaultReply?: (id: number, result: string | null) => void;
};

function nativeBridge() {
  const scope = window as Window & Native;
  let sequence = 0;
  const waiting = new Map<number, (result: string | null) => void>();
  scope.vaultReply = (id, result) => {
    waiting.get(id)?.(result);
    waiting.delete(id);
  };
  return async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    const id = ++sequence;
    const data = JSON.stringify({ id, command, args });
    const apple = scope.webkit?.messageHandlers?.rezics;
    const result = apple
      ? await apple.postMessage(data)
      : await new Promise<string | null>((resolve) => {
          waiting.set(id, resolve);
          scope.VaultProvider!.postMessage(data);
        });
    if (result === null) throw Error('Vault could not verify this request.');
    return JSON.parse(result) as T;
  };
}

export async function startProvider() {
  const root = createRoot(document.getElementById('root')!);
  const native = browserClient ? undefined : nativeBridge();
  const port = browserClient ? chrome.runtime.connect({ name: 'credential' }) : undefined;
  const deadline = Date.now() + 120000;
  let client: Client | undefined;
  let ended = false;
  const active = () => !ended && Date.now() < deadline && !document.hidden;
  const timer = setTimeout(() => finish(), 120000);
  const heartbeat = port && setInterval(() => port.postMessage('alive'), 15000);
  function finish(result?: object) {
    if (ended) return;
    if (!active()) result = undefined;
    ended = true;
    clearTimeout(timer);
    clearInterval(heartbeat);
    root.unmount();
    void client?.lock('page').catch(() => {});
    if (native) void native('finish', { result }).catch(() => {});
    else
      try {
        port!.postMessage({ result });
      } catch {
        window.close();
      }
  }
  port?.onDisconnect.addListener(() => {
    finish();
    window.close();
  });
  window.addEventListener('pagehide', () => finish(), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) finish();
  });
  try {
    type Envelope =
      | {
          kind: 'create' | 'get';
          options: Parameters<typeof passkeyRequest>[1];
          origin?: string;
          hash?: string;
          rpOnly?: boolean;
        }
      | { kind: 'password'; origin: string; allowed?: string[] }
      | { kind: 'save'; origin: string; username: string; password: string };
    const message = native
      ? await native<Envelope>('begin')
      : await new Promise<Envelope>((resolve) => port!.onMessage.addListener(resolve));
    if (!active()) return finish();
    let request: CredentialRequest;
    if (message.kind === 'save' || message.kind === 'password') {
      if (!native) return finish();
      checkOrigin(message.origin);
      request = message;
    } else {
      if (native && !message.origin) return finish();
      request = passkeyRequest(
        message.kind,
        message.options,
        native ? { origin: message.origin!, hash: message.hash } : undefined,
      );
      if (native && message.rpOnly && message.hash) request.rpOnly = true;
    }
    client = await createClient(browserClient ? { server: browserSync, current: readBrowserAccount } : undefined, {
      command: native,
    });
    if (!active() || !client.snapshot().locked) return finish();
    const local = client;
    let unlocked = false;
    local.subscribe(() => {
      const state = local.snapshot();
      if (unlocked && state.locked) finish();
      if (!state.locked) unlocked = true;
    });
    let verifyAccount: (() => Promise<void>) | undefined;
    if (browserClient && local.snapshot().managed && !local.snapshot().deviceLock) {
      const proxy = chrome.webAuthenticationProxy as typeof chrome.webAuthenticationProxy & {
        verifyDevice?: () => Promise<boolean>;
      };
      const platform = await chrome.runtime.getPlatformInfo();
      if (proxy?.verifyDevice && (platform.os === 'mac' || platform.os === 'win')) {
        verifyAccount = async () => {
          if (!active() || !(await proxy.verifyDevice!()) || !active())
            throw Error('Device verification did not complete. Check your screen lock and try again.');
          await unlockProvider(local, active);
        };
      }
    }
    if (!active()) return finish();
    root.render(
      <ProviderReview
        system={!!native}
        verifyAccount={verifyAccount}
        client={local}
        request={request}
        active={active}
        finish={finish}
      />,
    );
  } catch {
    finish();
  }
}

if (import.meta.env.MODE === 'provider') void startProvider();
