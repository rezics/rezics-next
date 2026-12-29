export function isHttpLoopback(url: URL): boolean {
  return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
}

/** The configured spelling is the identity; never normalize an issuer into trust. */
export function issuerOrigin(value: string): URL {
  const issuer = new URL(value);
  if (issuer.origin !== value || (issuer.protocol !== 'https:' && !isHttpLoopback(issuer)))
    throw new Error('Issuer must be an HTTPS origin or a canonical HTTP loopback origin');
  return issuer;
}

/** One bounded read for the public and confidential form protocols. */
export async function readOAuthForm(
  request: Request,
  invalid = (): never => {
    throw Object.assign(new Error('Invalid OAuth form'), { status: 400 });
  },
): Promise<URLSearchParams> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/x-www-form-urlencoded') invalid();
  const reader = request.body?.getReader() ?? invalid();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 16384) invalid();
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel();
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const seen = new Set<string>();
  for (const [key, value] of fields) {
    if (seen.has(key) || value.length > 8192) invalid();
    seen.add(key);
  }
  return fields;
}
