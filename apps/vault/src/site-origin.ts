export function origin(value?: string) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || value.includes('\\')) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin;
  } catch {
    // A free-form host or path is not a verified HTTPS origin.
  }
}

// Only a manually entered exception may infer HTTPS from a bare host.
// Never promote a stored login with a missing scheme into a match.
export function exceptionOrigin(input: string) {
  const address = input.trim();
  const explicit = /^https:\/\//i.test(address);
  const authority = (explicit ? address.slice(8) : address).split(/[/?#]/)[0];
  if (!authority || /[\s\\]/.test(address) || /[@*%]/.test(authority) || authority.endsWith(':')) return;
  return origin(explicit ? address : 'https://' + address);
}

// Match exactly what can be reviewed from a stored login. The list and editor
// only need the presence of a password, never its value.
export function loginFields(address?: string, username?: string, hasSecret?: boolean) {
  return {
    site: origin(address),
    username: typeof username === 'string' && username.trim() ? username : undefined,
    hasSecret: !!hasSecret,
  };
}

const names = new Intl.ListFormat('en');
export function missingFields(fields: ReturnType<typeof loginFields>) {
  const missing: string[] = [];
  if (!fields.site) missing.push('an HTTPS address');
  if (!fields.username) missing.push('a username');
  if (!fields.hasSecret) missing.push('a password');
  return missing.length ? 'Needs ' + names.format(missing) : '';
}
