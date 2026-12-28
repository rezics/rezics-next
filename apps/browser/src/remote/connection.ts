import type { ProtocolId } from './catalog';

export interface Connection {
  kind: ProtocolId;
  host: string;
  port: number;
  username?: string;
}

export function address({ host, port, username }: Connection) {
  return (username ? username + '@' : '') + (host.includes(':') ? '[' + host + ']' : host) + ':' + port;
}
