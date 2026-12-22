import { NATIVE_HOST, RemoteError, UNAVAILABLE } from './host'

const clients = new Map([
  ['win', {
    name: 'Windows Remote Desktop Connection',
    notice: 'Windows will prompt for sign-in in a separate window. Verify the computer identity before continuing.',
  }],
  ['linux', {
    name: 'KRDC',
    notice: 'Install KRDC with RDP support at /usr/bin/krdc. It opens separately and may use saved credentials and sharing settings. Verify the computer identity before continuing.',
  }],
])

export const desktopPlatforms = [...clients.keys()]
export const desktopNotice = (platform: string) => clients.get(platform)?.notice ?? UNAVAILABLE

export async function openDesktop({ host, port }: { host: string; port: number }, platform: string) {
  const client = clients.get(platform)
  if (!client) throw new RemoteError(UNAVAILABLE)
  const server = (host.includes(':') ? '[' + host + ']' : host) + ':' + port
  if (!window.confirm('Open ' + client.name + ' for ' + server + '? ' + client.notice)) return ''
  // Never forward a workspace item, username, credential, file or command line.
  const reply = await chrome.runtime.sendNativeMessage(NATIVE_HOST, { mode: 'rdp', host, port })
  if (reply?.type !== 'launched') {
    throw new RemoteError(reply?.type === 'fatal' ? reply.message : UNAVAILABLE)
  }
  return client.name + ' started. Continue in the desktop app.'
}
