import { NATIVE_HOST, RemoteError, UNAVAILABLE } from './host'

const clients = new Map([
  ['win', {
    name: 'Windows Remote Desktop Connection',
    notice: 'Windows will prompt for sign-in in a separate window. Verify the computer identity before continuing.',
  }],
  ['linux', {
    name: 'KRDC',
    notice: 'Requires /usr/bin/krdc with RDP support. KRDC may reuse saved logins, save passwords outside Vault or share your clipboard. Check sharing settings and verify the server before signing in.',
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
  return client.name + ' started. Sign in and disconnect there. Closing this tab leaves the app open.'
}
