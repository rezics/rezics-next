import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp, Download, File as FileIcon, Folder, FolderPlus, House,
  Link2, Pencil, RefreshCw, Trash2, Upload,
} from 'lucide-react'
import { RemoteError, type PaneProps } from '../host'
import { type Directory, type Entry, FileSession } from './session'
import { download, upload } from './transfers'
import './files.css'

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
function bytes(value: number) {
  const index = Math.min(5, Math.floor(Math.log2(value || 1) / 10))
  const unit = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][index]
  return (value / 1024 ** index).toFixed(index ? 1 : 0) + ' ' + unit
}

type Transfer = { name: string; total: number; value: number; controller: AbortController }

export default function Files({ host: port, ended }: PaneProps) {
  const host = useMemo(() => new FileSession(port), [port])
  const [directory, setDirectory] = useState<Directory>()
  const [address, setAddress] = useState('.')
  const [busy, setBusy] = useState('Connecting…')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [transfer, setTransfer] = useState<Transfer>()
  const [unconfirmed, setUnconfirmed] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const path = directory?.path ?? '.'
  const editingPath = path !== address

  async function run(label: string, action: () => Promise<void>, success = '') {
    setBusy(label)
    setNotice('')
    setError('')
    try {
      await action()
      setNotice(success)
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') setNotice('Canceled.')
      else setError(reason instanceof RemoteError ? reason.message : 'Check the local file and try again.')
    } finally {
      setTransfer(undefined)
      setBusy('')
    }
  }

  async function list(location: string) {
    const response = await host.file({ type: 'list', path: location })
    if (response.type !== 'entries') throw new RemoteError('Could not read this folder.')
    response.items.sort((a, b) =>
      Number(b.kind === 'folder') - Number(a.kind === 'folder') || names.compare(a.name, b.name))
    setDirectory(response)
    setAddress(response.path)
  }

  function go(location: string) {
    void run('Opening folder…', () => list(location))
  }

  useEffect(() => {
    host.start(() => go('.'), staged => setUnconfirmed(previous => [...previous, staged]))
  }, [host])

  function createFolder() {
    const name = window.prompt('New folder name')
    if (!name) return
    void run('Creating folder…', async () => {
      await host.file({ type: 'mkdir', name })
      await list(path)
    }, 'Folder created.')
  }

  function rename(entry: Entry) {
    const to = window.prompt('Rename to', entry.name)
    if (!to || to === entry.name) return
    void run('Renaming…', async () => {
      await host.file({ type: 'rename', name: entry.name, to })
      await list(path)
    }, 'Renamed.')
  }

  function remove(entry: Entry) {
    const question = 'Permanently delete “' + entry.name + '” from ' + path + '? This cannot be undone.'
    if (!window.confirm(question)) return
    void run('Deleting…', async () => {
      await host.file({ type: 'delete', name: entry.name, directory: entry.kind === 'folder' })
      await list(path)
    }, 'Deleted.')
  }

  function transferFile(file: File | Entry) {
    const { name, size } = file
    if (size === null) return
    const controller = new AbortController()
    const update = (value: number) => setTransfer({ name, value, total: size, controller })
    update(0)
    if (file instanceof File) {
      void run('Uploading…', async () => {
        await upload(host, file, controller.signal, update)
        setTransfer(undefined)
        await list(path)
      }, 'Uploaded ' + name)
    } else {
      void run('Downloading…', () => download(host, { name, size }, controller.signal, update), 'Saved ' + name)
    }
  }

  return <div className="remote-files">
    {!!unconfirmed.length && <aside className="remote-notice upload-warning" role="alert">
      <strong>Upload status unknown</strong>
      <p>Check the destination before retrying. These temporary paths may still exist on the server.
        Verify each file before deleting it.</p>
      {unconfirmed.map(staged => <code key={staged}><bdi>{staged}</bdi></code>)}
    </aside>}
    <fieldset disabled={Boolean(busy) || ended}>
      <div className="remote-tools">
        <form onSubmit={event => { event.preventDefault(); go(address) }}>
          <button type="button" title="Home folder" aria-label="Home folder" onClick={() => go('.')}><House /></button>
          <button type="button" title="Parent folder" aria-label="Parent folder" disabled={!directory || path === '/'}
            onClick={() => go(path.slice(0, path.lastIndexOf('/')) || '/')}><ArrowUp /></button>
          <button type="button" title="Refresh" aria-label="Refresh" onClick={() => go(path)}><RefreshCw /></button>
          <input value={address} required aria-label="Absolute remote path" spellCheck={false} autoComplete="off"
            onKeyDown={event => { if (event.key === 'Escape') setAddress(path) }}
            onChange={event => setAddress(event.target.value)} />
          <button>Go</button>
        </form>
        <button disabled={!directory || editingPath} onClick={createFolder}><FolderPlus />New folder</button>
        <input hidden type="file" ref={input} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) transferFile(file)
        }} />
        <button className="remote-primary" disabled={!directory || editingPath} onClick={() => input.current?.click()}><Upload />Upload</button>
      </div>

      <div className="remote-list">
        <table>
          <thead><tr><th>Name</th><th>Size</th><th>Modified</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {directory?.items.map(entry => {
              const { name, kind, size, modified } = entry
              const Icon = kind === 'folder' ? Folder : kind === 'link' ? Link2 : FileIcon
              const label = <><Icon aria-label={kind} /><bdi>{name}</bdi></>
              return <tr key={name}>
                <td>{kind === 'folder'
                  ? <button onClick={() => go((path === '/' ? '' : path) + '/' + name)}>{label}</button>
                  : <span>{label}</span>}</td>
                <td>{size !== null && kind === 'file' ? bytes(size) : '—'}</td>
                <td>{modified === null ? '—' : dates.format(modified * 1000)}</td>
                <td>
                  {kind === 'file' && size !== null &&
                    <button title="Download" aria-label={'Download ' + name} onClick={() => transferFile(entry)}><Download /></button>}
                  <button disabled={editingPath} title="Rename" aria-label={'Rename ' + name} onClick={() => rename(entry)}><Pencil /></button>
                  <button disabled={editingPath} title="Delete" aria-label={'Delete ' + name} onClick={() => remove(entry)}><Trash2 /></button>
                </td>
              </tr>
            })}
          </tbody>
        </table>
        {directory && !directory.items.length && !directory.incomplete && <p>This folder is empty.</p>}
        {directory?.incomplete && <p>Showing up to 1,000 items. Unsupported names are hidden.</p>}
      </div>
    </fieldset>
    {!ended && <div className="remote-status" role="status">
      {error ? <span className="remote-error">{error}</span> : busy || (editingPath ? 'Select Go to open this path or Escape to restore the current folder.' : notice || (directory?.items.length ?? 0) + ' items')}
      {transfer && <>
        <bdi>{transfer.name}</bdi>
        <progress value={transfer.value} max={transfer.total || 1} />
        <span>{bytes(transfer.value)} of {bytes(transfer.total)}</span>
        <button onClick={() => transfer.controller.abort()}>Cancel</button>
      </>}
    </div>}
  </div>
}
