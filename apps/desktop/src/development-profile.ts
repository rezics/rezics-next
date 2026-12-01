import { createHash } from 'node:crypto';

export function developmentProfileName(webOrigin: string, authOrigin: string): string {
  const key = createHash('sha256')
    .update(JSON.stringify([webOrigin, authOrigin]))
    .digest('hex')
    .slice(0, 24);
  return `REZICS Desktop Dev ${key}`;
}
