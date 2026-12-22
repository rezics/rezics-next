import { useEffect, useState } from 'react'
import { ArrowRight, FolderOpen, Power, ShieldCheck, TerminalSquare } from 'lucide-react'
import { Files } from './Files'
import { type Connection, type Mode, RemoteHost } from './host'
import { Terminal } from './Terminal'
import './remote.css'

interface RemoteTabProps {
  initialMode?: Mode
  initialConnection?: Connection
}

const titles = { ssh: 'SSH terminal', sftp: 'SFTP files' }

export function RemoteTab({ initialMode = 'ssh', initialConnection }: RemoteTabProps) {
  const [mode, setMode] = useState(initialMode)
  const [connection, setConnection] = useState(initialConnection)
  const [session, setSession] = useState<RemoteHost>()
  const [reason, setReason] = useState('')
  const Icon = mode === 'ssh' ? TerminalSquare : FolderOpen

  useEffect(() => () => session?.close(), [session])

  if (session) {
    const { host, username, port } = session.target
    const Pane = mode === 'ssh' ? Terminal : Files
    return <main className="remote-tab">
      <header>
        <Icon />
        <strong>{titles[mode]}</strong>
        <code>{username}@{host.includes(':') ? '[' + host + ']' : host}:{port}</code>
        <button onClick={() => {
          session.close()
          setSession(undefined)
          setReason('')
        }}><Power />{reason ? 'Back' : 'Disconnect'}</button>
      </header>
      {reason && <div className="remote-notice" role="status">{reason}</div>}
      <Pane host={session} ended={Boolean(reason)} />
    </main>
  }

  return <main className="remote-tab remote-setup">
    <form autoComplete="off" onSubmit={event => {
      event.preventDefault()
      if (!event.nativeEvent.isTrusted || !navigator.userActivation.isActive || window.top !== window) return
      const fields = new FormData(event.currentTarget)
      const target = {
        host: String(fields.get('host')).trim(),
        port: Number(fields.get('port')),
        username: String(fields.get('username')).trim(),
      }
      setConnection(target)
      setReason('')
      try {
        setSession(new RemoteHost({ mode, ...target }, setReason))
      } catch {
        setReason('The remote host is unavailable. Check your browser installation.')
      }
    }}>
      <h1>Connect to a server</h1>
      <div className="remote-modes" role="group" aria-label="Connection type">
        {(['ssh', 'sftp'] as const).map(type =>
          <button key={type} type="button" aria-pressed={type === mode} onClick={() => setMode(type)}>
            {type === 'ssh' ? <TerminalSquare /> : <FolderOpen />}{titles[type]}
          </button>)}
      </div>
      <div className="remote-endpoint">
        <label>Host
          <input name="host" required autoFocus spellCheck={false} maxLength={253} placeholder="Hostname or IP address"
            defaultValue={connection?.host} />
        </label>
        <label>Port
          <input name="port" type="number" min={1} max={65535} required defaultValue={connection?.port ?? 22} />
        </label>
      </div>
      <label>Username
        <input name="username" required spellCheck={false} maxLength={64} defaultValue={connection?.username} />
      </label>
      <div className="remote-trust"><ShieldCheck />
        <p>Verify this server in OpenSSH and load your key into the system SSH agent before connecting.
          Unknown or changed host keys are blocked.</p>
      </div>
      {reason && <div className="remote-error" role="alert">{reason}</div>}
      <button className="remote-primary">Connect<ArrowRight /></button>
    </form>
  </main>
}
