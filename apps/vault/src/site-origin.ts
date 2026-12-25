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
