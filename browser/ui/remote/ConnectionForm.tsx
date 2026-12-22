import { useEffect, useState } from 'react'
import { type Connection, defaultProtocol, isProtocol, protocolIds, protocols } from './catalog'
import { RemoteError } from './host'

function validHost(host: string) {
  if (/^[a-f\d:.]+$/i.test(host) && host.includes(':')) {
    try { return new URL('https://[' + host + ']').hostname !== '' }
    catch { return false }
  }
  return host.length <= 253 && host.split('.').every(label =>
    /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

// Saving and opening a connection must apply the same fields and platform rules.
export function useConnectionForm(initial?: Connection) {
  const [kind, setKind] = useState(initial?.kind ?? defaultProtocol)
  const [platform, setPlatform] = useState<string>()
  const protocol = protocols[kind]
  const available = protocol.platforms.includes(platform ?? '')
  useEffect(() => {
    if (!globalThis.chrome?.runtime?.getPlatformInfo) {
      setPlatform('unknown')
      return
    }
    chrome.runtime.getPlatformInfo().then(info => setPlatform(info.os), () => setPlatform('unknown'))
  }, [])

  function read(data: FormData): Connection {
    if (!available) throw new RemoteError('This connection type is unavailable on this platform.')
    const host = String(data.get('host') ?? '').trim()
    const port = Number(data.get('port'))
    if (!validHost(host)) throw new RemoteError('Enter a hostname or IP address without a protocol or port.')
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RemoteError('Enter a port from 1 to 65535.')
    if (!protocol.username) return { kind, host, port }
    const username = String(data.get('username') ?? '').trim()
    if (!protocol.username.test(username)) throw new RemoteError('Enter a valid server username.')
    return { kind, host, port, username }
  }

  const initialPort = initial && protocols[initial.kind].port === protocol.port ? initial.port : protocol.port
  const fields = <>
    <label>Protocol
      <select value={kind} onChange={event => {
        if (isProtocol(event.target.value)) setKind(event.target.value)
      }}>
        {protocolIds.map(id => {
          const supported = protocols[id].platforms.includes(platform ?? '')
          if (!supported && id !== kind) return null
          return <option key={id} value={id} disabled={!supported}>{protocols[id].title}</option>
        })}
      </select>
    </label>
    <div className="split remote-endpoint">
      <label>Host
        <input name="host" required autoComplete="off" maxLength={253} autoCapitalize="none"
          spellCheck={false} placeholder="Hostname or IP address" defaultValue={initial?.host} />
      </label>
      <label>Port
        <input key={protocol.port} name="port" required type="number" min={1} max={65535} defaultValue={initialPort} />
      </label>
    </div>
    {protocol.username && <label>Username
      <input name="username" required autoComplete="off" maxLength={64} autoCapitalize="none"
        spellCheck={false} defaultValue={initial?.username} />
    </label>}
    {!available && platform && <p role="alert">This connection type is unavailable on this platform.</p>}
  </>
  return { fields, read, available, protocol }
}
