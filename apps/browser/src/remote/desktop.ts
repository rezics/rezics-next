import { NATIVE_HOST, RemoteError, UNAVAILABLE } from './host';

type Client = { name: string; notice: string };

function handoff(mode: 'rdp' | 'vnc', action: string, clients: Map<string, Client>) {
  async function launch({ host, port }: { host: string; port: number }, platform: string) {
    const client = clients.get(platform);
    if (!client) throw new RemoteError(UNAVAILABLE);
    const server = (host.includes(':') ? '[' + host + ']' : host) + ':' + port;
    if (!window.confirm('Open ' + client.name + ' for ' + server + '? ' + client.notice)) return '';
    // Never forward a workspace item, username, credential, file or command line.
    const reply = await chrome.runtime.sendNativeMessage(NATIVE_HOST, { mode, host, port });
    if (reply?.type !== 'launched') {
      throw new RemoteError(reply?.type === 'fatal' ? reply.message : UNAVAILABLE);
    }
    return client.name + ' started. Sign in and disconnect there. Closing this tab leaves the app open.';
  }

  return {
    platforms: [...clients.keys()],
    notice: (platform: string) => clients.get(platform)?.notice ?? UNAVAILABLE,
    adapter: { type: 'handoff' as const, action, launch },
  };
}

export const rdp = handoff(
  'rdp',
  'Open Remote Desktop',
  new Map([
    [
      'win',
      {
        name: 'Windows Remote Desktop Connection',
        notice: 'Windows will prompt for sign-in in a separate window. Verify the computer identity before continuing.',
      },
    ],
    [
      'linux',
      {
        name: 'KRDC',
        notice:
          'Requires /usr/bin/krdc with RDP support. KRDC may reuse saved logins, save passwords outside Vault or share your clipboard. Check sharing settings and verify the server before signing in.',
      },
    ],
  ]),
);

export const vnc = handoff(
  'vnc',
  'Open VNC',
  new Map([
    [
      'linux',
      {
        name: 'KRDC',
        notice:
          'Requires KRDC with VNC support. VNC may expose your screen and input. Use a trusted, protected connection. Review saved passwords and clipboard sharing in KRDC before connecting.',
      },
    ],
  ]),
);
