import { RemoteError, type RemoteHost } from '../host'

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

type Request =
  | { type: 'list'; path: string }
  | { type: 'mkdir'; name: string }
  | { type: 'rename'; name: string; to: string }
  | { type: 'delete'; name: string; directory: boolean }
  | { type: 'upload' | 'download'; name: string; size: number }
  | { type: 'chunk'; data: string }
  | { type: 'next' | 'cancel' }

type Response = Directory | { type: 'chunk'; data: string } | { type: 'next' | 'done' }
type Message = Response | { type: 'ready' } | { type: 'error'; message: string }

// SFTP has one outstanding request. A chunk needs a reply before the next one.
export class FileSession {
  private pending?: { resolve: (value: Response) => void; reject: (error: Error) => void }

  constructor(private readonly host: RemoteHost) {}

  start(ready: () => void) {
    this.host.start<Message>(message => {
      if (message.type === 'ready') return ready()
      const pending = this.pending
      this.pending = undefined
      if (message.type === 'error') pending?.reject(new RemoteError(message.message))
      else pending?.resolve(message)
    }, () => {
      this.pending?.reject(new RemoteError('Connection ended.'))
      this.pending = undefined
    })
  }

  file(request: Request): Promise<Response> {
    if (this.pending) return Promise.reject(new RemoteError('The connection is busy.'))
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject }
      if (!this.host.send(request)) {
        this.pending = undefined
        reject(new RemoteError('Connection ended.'))
      }
    })
  }
}
