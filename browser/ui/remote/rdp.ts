import { NATIVE_HOST, RemoteError, UNAVAILABLE } from './host'

export async function openDesktop({ host, port }: { host: string; port: number }) {
  const server = (host.includes(':') ? '[' + host + ']' : host) + ':' + port
  if (!window.confirm('Open Windows Remote Desktop Connection for ' + server + '? Sign in only if you trust this computer.')) return ''
  // Never forward a workspace item, username, credential, file or command line.
  const reply = await chrome.runtime.sendNativeMessage(NATIVE_HOST, { mode: 'rdp', host, port })
  if (reply?.type !== 'launched') {
    throw new RemoteError(reply?.type === 'fatal' ? reply.message : UNAVAILABLE)
  }
  return 'Remote Desktop Connection started. Continue in the Windows app.'
}
