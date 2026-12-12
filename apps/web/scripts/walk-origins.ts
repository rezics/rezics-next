/** Use the origins assigned to this run. Never fall back to another local stack. */
export function walkOrigin(service: 'web' | 'issuer' | 'kernel' | 'native') {
  const name = `REZICS_LOCAL_STACK_${service.toUpperCase()}_ORIGIN`;
  const value = process.env[name];
  if (!value || !URL.canParse(value)) throw new Error(`${name} is required inside dev-stack walk`);
  const url = new URL(value);
  if (url.origin !== value || url.protocol !== 'http:' || url.hostname !== '127.0.0.1')
    throw new Error(`${name} must be a bare loopback HTTP origin`);
  return url.origin;
}

export function walkSiteOrigins() {
  return { web: walkOrigin('web'), issuer: walkOrigin('issuer'), kernel: walkOrigin('kernel') };
}

export function walkStackOrigins() {
  return { ...walkSiteOrigins(), native: walkOrigin('native') };
}

export type WalkSiteOrigins = ReturnType<typeof walkSiteOrigins>;
export type WalkStackOrigins = ReturnType<typeof walkStackOrigins>;
