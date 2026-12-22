// A port belongs to a single user-opened tab. Never expose it to page scripts.
export type Mode = 'ssh' | 'sftp'
export type Connection = { host: string; username: string; port: number }
export type Target = Connection & { mode: Mode }

export interface Entry {
  name: string
  kind: 'folder' | 'file' | 'link' | 'other'
  size: number | null
  modified: number | null
}

export interface Directory {
  type: 'entries'
  path: string
  items: Entry[]
  incomplete: boolean
}

type FileRequest =
  | { type: 'list'; path: string }
  | { type: 'mkdir'; name: string }
  | { type: 'rename'; name: string; to: string }
  | { type: 'delete'; name: string; directory: boolean }
  | { type: 'upload' | 'download'; name: string; size: number }
  | { type: 'chunk'; data: string }
  | { type: 'next' | 'cancel' }

type FileResponse = Directory | { type: 'chunk'; data: string } | { type: 'next' | 'done' }
type TerminalRequest =
  | { type: 'resize'; rows: number; cols: number }
  | { type: 'input'; data: string }
  | { type: 'rendered' }

type Message =
  | FileResponse
  | { type: 'ready' | 'closed' }
  | { type: 'output'; data: string }
  | { type: 'fatal'; message: string }
  | { type: 'error'; message: string }

export const BLOCK = 32 * 1024
export const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
export const decode = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0))
export class RemoteError extends Error {}

export class RemoteHost {
  private readonly port: chrome.runtime.Port
  private started = false
  private closed = false
  private pending?: { resolve: (value: FileResponse) => void; reject: (error: Error) => void }

  onReady?: () => void
  onOutput?: (bytes: Uint8Array) => void

  constructor(readonly target: Target, private readonly ended: (reason: string) => void) {
    this.port = chrome.runtime.connectNative('org.rezics.browser.remote')
    this.port.onMessage.addListener((message: Message) => this.receive(message))
    this.port.onDisconnect.addListener(() => {
      // Never expose Chromium diagnostics, local paths or command lines.
      const failed = Boolean(chrome.runtime.lastError)
      this.close(failed ? 'The remote host is unavailable. Check your browser installation.' : 'Connection ended.')
    })
  }

  start() {
    if (!this.started) {
      this.started = true
      this.post(this.target)
    }
  }

  private receive(message: Message) {
    if (this.closed) return
    switch (message.type) {
      case 'fatal': return this.close(message.message)
      case 'closed': return this.close('Session ended.')
      case 'ready': return this.onReady?.()
      case 'output': return this.onOutput?.(decode(message.data))
    }
    const pending = this.pending
    this.pending = undefined
    if (message.type === 'error') pending?.reject(new RemoteError(message.message))
    else pending?.resolve(message)
  }

  private post(message: Target | TerminalRequest | FileRequest) {
    if (this.closed) return
    try {
      this.port.postMessage(message)
    } catch {
      this.close('Connection ended.')
    }
  }

  terminal(request: TerminalRequest) {
    this.post(request)
  }

  // SFTP has one outstanding request. A chunk needs a reply before the next one.
  file(request: FileRequest): Promise<FileResponse> {
    if (this.closed || this.pending) return Promise.reject(new RemoteError('The connection is unavailable.'))
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject }
      this.post(request)
    })
  }

  close(reason?: string) {
    if (this.closed) return
    this.closed = true
    this.pending?.reject(new RemoteError('Connection ended.'))
    this.pending = undefined
    this.port.disconnect()
    if (reason) this.ended(reason)
  }
}
