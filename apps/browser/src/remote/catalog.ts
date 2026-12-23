import { lazy, type ComponentType } from 'react';
import { FolderOpen, Monitor, MonitorPlay, TerminalSquare, type LucideIcon } from 'lucide-react';
import { isServerKind, type ServerKind } from '@rezics/browser-contract/workspace';
import type { PaneProps } from './host';
import { rdp, vnc } from './desktop';

type Adapter =
  | { type: 'tab'; Pane: ComponentType<PaneProps> }
  | {
      type: 'handoff';
      action: string;
      launch: (target: { host: string; port: number }, platform: string) => Promise<string>;
    };

interface Protocol {
  title: string;
  icon: LucideIcon;
  port: number;
  username?: RegExp;
  platforms: readonly string[];
  notice: (platform: string) => string;
  adapter: Adapter;
}

const openSSH = {
  port: 22,
  username: /^(?!-)[a-z\d_.-]{1,64}$/i,
  platforms: ['linux', 'mac', 'win'],
  notice: () =>
    'Verify this server in OpenSSH and load your key into the system SSH agent before connecting. Unknown or changed host keys are blocked.',
};

// The workspace loads metadata only. Each tab loads its own protocol UI on demand.
const catalog = {
  ssh: {
    ...openSSH,
    title: 'SSH terminal',
    icon: TerminalSquare,
    adapter: { type: 'tab', Pane: lazy(() => import('./ssh/Terminal')) },
  },
  sftp: {
    ...openSSH,
    title: 'SFTP files',
    icon: FolderOpen,
    adapter: { type: 'tab', Pane: lazy(() => import('./sftp/Files')) },
  },
  rdp: {
    title: 'RDP desktop',
    icon: Monitor,
    port: 3389,
    ...rdp,
  },
  vnc: {
    title: 'VNC desktop',
    icon: MonitorPlay,
    port: 5900,
    ...vnc,
  },
} satisfies Record<ServerKind, Protocol>;

export type ProtocolId = keyof typeof catalog;
export const protocols: Record<ProtocolId, Protocol> = catalog;
export const protocolIds = Object.keys(catalog) as ProtocolId[];
export const defaultProtocol: ProtocolId = 'ssh';
export const isProtocol = isServerKind;

const platformNames: Record<string, string> = { linux: 'Linux', mac: 'macOS', win: 'Windows' };
export function supportedSystems(protocol: Protocol) {
  return new Intl.ListFormat('en', { type: 'disjunction' }).format(
    protocol.platforms.map((platform) => platformNames[platform] ?? platform),
  );
}

export interface Connection {
  kind: ProtocolId;
  host: string;
  port: number;
  username?: string;
}

export function address({ host, port, username }: Connection) {
  return (username ? username + '@' : '') + (host.includes(':') ? '[' + host + ']' : host) + ':' + port;
}
