import type { TransferReviews } from './sftp/reviews';
import type { Connection } from './catalog';

export const NATIVE_HOST = 'org.rezics.browser.remote';
export const UNAVAILABLE = 'The remote host is unavailable. Check your browser installation.';
export const BLOCK = 32 * 1024;
export const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
export const decode = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
export class RemoteError extends Error {}
export type PaneProps = { host: RemoteHost; ended: boolean; transfers: TransferReviews };

type Message = { type: string; message?: string };

// A port belongs to a single user-opened tab. Protocol messages stay in its adapter.
export class RemoteHost {
  private readonly port: chrome.runtime.Port;
  private started = false;
  private closed = false;
  private receive?: (message: Message) => void;
  private onClose?: () => void;
  disconnectWarning?: () => string | undefined;

  constructor(
    readonly target: Connection,
    private readonly ended: (reason: string) => void,
  ) {
    this.port = chrome.runtime.connectNative(NATIVE_HOST);
    this.port.onMessage.addListener((message: Message) => {
      if (this.closed) return;
      if (message.type === 'fatal') return this.close(message.message || UNAVAILABLE);
      if (message.type === 'closed') return this.close('Session ended.');
      this.receive?.(message);
    });
    this.port.onDisconnect.addListener(() => {
      // Never expose Chromium diagnostics, local paths or command lines.
      this.close(chrome.runtime.lastError ? UNAVAILABLE : 'Connection ended.');
    });
  }

  start<Reply extends Message>(receive: (message: Reply) => void, onClose?: () => void) {
    this.receive = (message) => receive(message as Reply);
    this.onClose = onClose;
    if (!this.started) {
      this.started = true;
      const { kind, host, port, username } = this.target;
      this.send({ mode: kind, host, port, username });
    }
  }

  send(message: object) {
    if (this.closed) return false;
    try {
      this.port.postMessage(message);
      return true;
    } catch {
      this.close('Connection ended.');
      return false;
    }
  }

  close(reason?: string) {
    if (this.closed) return;
    this.closed = true;
    this.disconnectWarning = undefined;
    this.receive = undefined;
    this.onClose?.();
    this.port.disconnect();
    if (reason) this.ended(reason);
  }
}
