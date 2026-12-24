import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { useEffect, useState } from 'react';
import { address, type Connection, defaultProtocol, isProtocol, protocolIds, protocols } from './catalog';
import { RemoteError } from './host';
import { nativeMessaging } from '../native';
import { minimumPort } from '@rezics/browser-contract/workspace';

function validHost(host: string) {
  if (/^[a-f\d:.]+$/i.test(host) && host.includes(':')) {
    try {
      return new URL('https://[' + host + ']').hostname !== '';
    } catch {
      return false;
    }
  }
  return host.length <= 253 && host.split('.').every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

// Destination metadata travels through Vault. Only the actual connection
// requires a supported local adapter and any protocol-specific username.
export function useConnectionForm(purpose: 'save' | 'connect', initial?: Connection, system?: string) {
  const saving = purpose === 'save';
  const [kind, setKind] = useState(initial?.kind ?? defaultProtocol);
  const [platform, setPlatform] = useState<string | undefined>(system);
  const [host, setHost] = useState(initial?.host ?? '');
  const [port, setPort] = useState(String(initial?.port ?? protocols[kind].port));
  const protocol = protocols[kind];
  const available = protocol.platforms.includes(platform ?? '');
  useEffect(() => {
    if (system) return;
    if (!nativeMessaging() || !chrome.runtime.getPlatformInfo) {
      setPlatform('unknown');
      return;
    }
    chrome.runtime.getPlatformInfo().then(
      (info) => setPlatform(info.os),
      () => setPlatform('unknown'),
    );
  }, [system]);

  function read(data: FormData): Connection {
    if (!saving && !available) throw new RemoteError('This connection type is unavailable on this platform.');
    const host = String(data.get('host') ?? '').trim();
    const port = Number(data.get('port'));
    if (!validHost(host)) throw new RemoteError('Enter a hostname or IP address without a protocol or port.');
    if (!Number.isInteger(port) || port < minimumPort[kind] || port > 65535)
      throw new RemoteError('Enter a port from ' + minimumPort[kind] + ' to 65535.');
    if (!protocol.username) return { kind, host, port };
    const username = String(data.get('username') ?? '').trim();
    if (saving && !username) return { kind, host, port };
    if (!protocol.username.test(username)) throw new RemoteError('Enter a valid server username.');
    return { kind, host, port, username };
  }

  const destination = (
    <>
      <Label className="grid min-w-0 gap-2 leading-snug">
        Protocol
        <NativeSelect
          className="w-full min-w-0"
          value={kind}
          onChange={(event) => {
            const next = event.target.value;
            if (!isProtocol(next)) return;
            if (protocols[next].port !== protocol.port) {
              setPort(
                String(
                  initial && protocols[initial.kind].port === protocols[next].port
                    ? initial.port
                    : protocols[next].port,
                ),
              );
            }
            setKind(next);
          }}
        >
          {protocolIds.map((id) => {
            const supported = protocols[id].platforms.includes(platform ?? '');
            if (!saving && !supported && id !== kind) return null;
            return (
              <option key={id} value={id} disabled={!saving && !supported}>
                {protocols[id].title}
              </option>
            );
          })}
        </NativeSelect>
      </Label>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
        <Label className="grid min-w-0 gap-2 leading-snug">
          Host
          <Input
            name="host"
            required
            autoComplete="off"
            maxLength={253}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Hostname or IP address"
            value={host}
            onChange={(event) => setHost(event.target.value)}
          />
        </Label>
        <Label className="grid min-w-0 gap-2 leading-snug">
          Port
          <Input
            key={protocol.port}
            name="port"
            required
            type="number"
            min={minimumPort[kind]}
            max={65535}
            value={port}
            onChange={(event) => setPort(event.target.value)}
          />
        </Label>
      </div>
    </>
  );
  const fields = (
    <>
      {saving ? (
        destination
      ) : (
        <details className="remote-edit">
          <summary>Change destination for this tab</summary>
          {destination}
        </details>
      )}
      {protocol.username && (!saving || available || initial?.username) && (
        <Label className="grid min-w-0 gap-2 leading-snug">
          {saving ? 'Username (optional, this device only)' : 'Username'}
          <Input
            name="username"
            required={!saving}
            autoComplete="off"
            maxLength={64}
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={initial?.username}
          />
        </Label>
      )}
    </>
  );
  const preview =
    host.trim() && port ? address({ host: host.trim(), port: Number(port), kind }) : 'Enter a host and port';
  return { fields, preview, read, available, protocol, platform: platform ?? '', ready: platform !== undefined };
}
