import { normalizeServerAddress, serverText, type MinecraftStatus } from '@rezics/launcher-contract';
import { randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { BlockList, createConnection, isIP } from 'node:net';

// The player requests a single Java status check. Never connect to a private address from a listing.
function reservedNetworks() {
  const reserved = new BlockList();
  for (const [base, prefix] of [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 3],
  ] as const)
    reserved.addSubnet(base, prefix);
  for (const [base, prefix] of [
    ['2001::', 23],
    ['2001:db8::', 32],
    ['2002::', 16],
    ['3fff::', 20],
  ] as const)
    reserved.addSubnet(base, prefix, 'ipv6');
  return reserved;
}

let blocked: BlockList | undefined;
export function publicServerIp(ip: string) {
  const reserved = (blocked ??= reservedNetworks());
  if (isIP(ip) === 4) return !reserved.check(ip);
  return isIP(ip) === 6 && /^[23][0-9a-f]{3}:/i.test(ip) && !reserved.check(ip, 'ipv6');
}

const unavailable = 'No Java status reply. Check the address or try again later. Some servers disable status requests.';

async function destination(address: string, signal: AbortSignal) {
  const target = new URL('http://' + address + '/');
  let host = target.hostname.replace(/^\[|\]$/g, '');
  const specified = address.slice(address.lastIndexOf(']') + 1).includes(':');
  let port = specified ? Number(address.slice(address.lastIndexOf(':') + 1)) : 25565;
  const denied = 'Live status is only available for public Minecraft Java addresses.';
  if (isIP(host)) {
    if (!publicServerIp(host)) throw new Error(denied);
    return { ip: host, host, port };
  }
  if (!host.includes('.') || /\.(?:local|localdomain|internal|localhost|home|lan|test|invalid|example)$/i.test(host))
    throw new Error(denied);
  const dns = new Resolver({ timeout: 1800, tries: 1 });
  const cancel = () => dns.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (!specified) {
      const records = await dns.resolveSrv('_minecraft._tcp.' + host).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') return [];
        throw new Error(unavailable);
      });
      const service = records.sort((a, b) => a.priority - b.priority || b.weight - a.weight)[0];
      if (service) {
        host = normalizeServerAddress(service.name);
        port = service.port;
        if (!host.includes('.') || isIP(host) || !port) throw new Error(denied);
      }
    }
    signal.throwIfAborted();
    const answers = await Promise.all([dns.resolve4(host).catch(() => []), dns.resolve6(host).catch(() => [])]);
    const ips = answers.flat();
    if (!ips.length) throw new Error(unavailable);
    if (!ips.every(publicServerIp)) throw new Error(denied);
    // Pin the selected DNS result through the socket connection.
    return { ip: ips[0]!, host, port };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

function variable(value: number) {
  const bytes = [];
  while (value >= 128) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  return [...bytes, value];
}

function lengthAt(data: Buffer, start: number) {
  let value = 0;
  for (let i = 0; i < 3; i++) {
    const byte = data[start + i];
    if (byte === undefined) return;
    value |= (byte & 127) << (7 * i);
    if (byte < 128) return { value, next: start + i + 1 };
  }
  throw new Error(unavailable);
}

const maxStatus = 131072;

export function readStatusReply(bytes: Buffer, pong: Buffer, elapsed: number): MinecraftStatus | undefined {
  const frame = lengthAt(bytes, 0);
  if (!frame) return;
  const end = frame.next + frame.value;
  if (frame.value < 2 || end > maxStatus || bytes.length > end + pong.length) throw new Error(unavailable);
  if (bytes.length < end + pong.length) return;
  const json = lengthAt(bytes, frame.next + 1);
  if (bytes[frame.next] !== 0 || !json || json.next + json.value !== end || !bytes.subarray(end).equals(pong))
    throw new Error(unavailable);
  const data = JSON.parse(bytes.toString('utf8', json.next, end));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(unavailable);
  const result: MinecraftStatus = { checkedAt: Date.now(), latencyMs: Math.round(elapsed) };
  if (typeof data.version?.name === 'string' && data.version.name.trim())
    result.version = serverText(data.version.name, 64, 'Java server version');
  const { online, max } = data.players ?? {};
  if (Number.isSafeInteger(online) && online >= 0) result.online = online;
  if (Number.isSafeInteger(max) && max >= 0) result.maximum = max;
  return result;
}

export async function minecraftStatus(address: string, signal: AbortSignal): Promise<MinecraftStatus> {
  signal.throwIfAborted();
  const { host, ip, port } = await destination(normalizeServerAddress(address), signal);
  signal.throwIfAborted();
  // Java Server List Ping, protocol -1. Only request status and the nonce echo, never login.
  const handshake = Buffer.from([
    0,
    255,
    255,
    255,
    255,
    15,
    ...variable(host.length),
    ...Buffer.from(host),
    port >>> 8,
    port & 255,
    1,
  ]);
  const ping = Buffer.concat([Buffer.from([9, 1]), randomBytes(8)]);
  const request = Buffer.concat([Buffer.from(variable(handshake.length)), handshake, Buffer.from([1, 0]), ping]);
  const socket = createConnection({ host: ip, port, signal });
  try {
    const data = Buffer.alloc(maxStatus + ping.length);
    let size = 0;
    let started = 0;
    socket.once('connect', () => {
      started = performance.now();
      socket.write(request);
    });
    for await (const chunk of socket) {
      if (!started || size + chunk.length > data.length) break;
      size += chunk.copy(data, size);
      const result = readStatusReply(data.subarray(0, size), ping, performance.now() - started);
      if (result) return result;
    }
  } catch {
    throw new Error(unavailable);
  } finally {
    socket.destroy();
  }
  throw new Error(unavailable);
}
