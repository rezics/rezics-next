import { getDomain } from 'tldts';

const loopback = new Set(['127.0.0.1', '[::1]', 'localhost']);
const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A port or sibling host cannot isolate active content from a registered site. */
export function interactiveAction(site: string, renderer: string | undefined): string | undefined {
  if (!renderer || renderer.length > 266 || site.length > 266) return;
  try {
    const parent = new URL(site);
    const target = new URL(renderer);
    if (parent.origin !== site || target.origin !== renderer) return;
    if (loopback.has(parent.hostname) && loopback.has(target.hostname)) {
      if (
        parent.hostname === target.hostname ||
        parent.protocol !== target.protocol ||
        !['http:', 'https:'].includes(target.protocol)
      )
        return;
    } else {
      if (
        [parent, target].some(
          (url) => url.protocol !== 'https:' || url.port || url.hostname.length > 253 || !dnsName.test(url.hostname),
        )
      )
        return;
      const parentDomain = getDomain(parent.hostname);
      const targetDomain = getDomain(target.hostname);
      if (!parentDomain || !targetDomain || parentDomain === targetDomain) return;
    }
    return renderer + '/launch';
  } catch {
    return;
  }
}

export function isInteractiveAction(action: string, site: string): boolean {
  return (
    typeof action === 'string' &&
    action.endsWith('/launch') &&
    interactiveAction(site, action.slice(0, -'/launch'.length)) === action
  );
}

export function localRenderer(url: URL, configured: string | undefined) {
  return configured === url.origin && loopback.has(url.hostname);
}
