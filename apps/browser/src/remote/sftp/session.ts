import { RemoteError } from '../host';

export interface Entry {
  name: string;
  kind: 'folder' | 'file' | 'link' | 'other';
  size: number | null;
  modified: number | null;
}

export interface Directory {
  type: 'entries';
  path: string;
  items: Entry[];
  page: number;
  next: string | null;
  skipped: boolean;
}

export type FolderChange =
  | { type: 'mkdir'; name: string }
  | { type: 'rename'; name: string; to: string }
  | { type: 'delete'; name: string; directory: boolean };

export class ConnectionEnded extends RemoteError {}

type Request =
  | FolderChange
  | { type: 'list'; path: string }
  | { type: 'listMore'; cursor: string }
  | { type: 'upload' | 'download'; name: string; size: number }
  | { type: 'chunk'; data: string }
  | { type: 'next' | 'cancel' };

type Response = Directory | { type: 'chunk'; data: string } | { type: 'next' | 'done' };
type Message =
  | Response
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'staged'; path: string }
  | { type: 'cleaned' };

export interface FilePort {
  start(receive: (message: Message) => void, closed: () => void): void;
  send(request: Request): boolean;
  disconnectWarning?: () => string | undefined;
}

// SFTP has one outstanding request. A chunk needs a reply before the next one.
export class FileSession {
  private pending?: { uploadName?: string; resolve: (value: Response) => void; reject: (error: Error) => void };
  private staging?: { staged: string; name: string };

  constructor(private readonly host: FilePort) {}

  start(ready: () => void, interrupted: (upload: { staged: string; name: string }) => void) {
    const uncertain = () => {
      if (this.staging) interrupted(this.staging);
      this.staging = undefined;
    };
    this.host.disconnectWarning = () =>
      this.staging
        ? 'Disconnecting can leave a temporary upload on the server. Use Cancel first to request cleanup. Disconnect now?'
        : undefined;
    this.host.start(
      (message) => {
        if (message.type === 'ready') return ready();
        // Progress notices never consume the pending chunk's reply.
        if (message.type === 'staged') {
          if (this.pending?.uploadName) this.staging = { staged: message.path, name: this.pending.uploadName };
          return;
        }
        if (message.type === 'cleaned') {
          this.staging = undefined;
          return;
        }
        if (message.type === 'done') this.staging = undefined;
        if (message.type === 'error') uncertain();
        const pending = this.pending;
        this.pending = undefined;
        if (message.type === 'error') pending?.reject(new RemoteError(message.message));
        else pending?.resolve(message);
      },
      () => {
        uncertain();
        this.pending?.reject(new ConnectionEnded('Connection ended.'));
        this.pending = undefined;
      },
    );
  }

  file(request: Request): Promise<Response> {
    if (this.pending) return Promise.reject(new RemoteError('The connection is busy.'));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject, uploadName: request.type === 'upload' ? request.name : undefined };
      if (!this.host.send(request)) {
        this.pending = undefined;
        reject(new RemoteError('Connection ended.'));
      }
    });
  }
}
