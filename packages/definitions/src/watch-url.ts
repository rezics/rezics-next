import { catalogueWebUrl } from './game-destinations.ts';

// A catalogue statement can outlive an upload grant or player session. Keep operational URLs
// out of both the destination and its evidence, even if a provider has an ordinary HTTPS origin.
const credential =
  /(?:^|[?&#;])(?:x-amz-[\w-]+|x-goog-[\w-]+|googleaccessid|awsaccesskeyid|(?:access|download|id|refresh|session)[_-]?token|token|authorization|auth|credential|expires|policy|key-pair-id|sig|signature|session|api[_-]?key|password|secret|jwt|grant|hdnts|hdnea)=/i;
const hosted = /(?:^|\/)(?:media\/video\/(?:play|upload|api)|v1\/videos)(?:[/?#]|$)/i;
const privateAddress =
  /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;

/** Syntactic checks only. A public destination still needs evidence and a separate disclosure decision. */
export function catalogueWatchUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 1500) return;
  return disclosedWatchUrl(value);
}

/** A serialized URL can use nine ASCII bytes for one non-ASCII code unit. */
export function disclosedWatchUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 13500) return;
  const url = catalogueWebUrl(value);
  if (url?.protocol !== 'https:' || url.port) return;
  const host = url.hostname.replace(/\.$/, '');
  if (
    !host.includes('.') ||
    /(?:^|\.)(?:localhost|local|internal|home\.arpa|r2\.cloudflarestorage\.com)$/.test(host) ||
    (/^\d+(?:\.\d+){3}$/.test(host) && privateAddress.test(host))
  )
    return;
  let address = url.pathname + url.search + url.hash;
  try {
    // Check both the address and an escaped provider redirect, including encoded parameter names.
    for (let depth = 0; depth <= 2; depth++) {
      if (credential.test(address) || hosted.test(address) || /https?:\/\/[^/?#]*@/i.test(address)) return;
      if (!/%[0-9a-f]{2}/i.test(address)) return url;
      if (depth === 2) return;
      address = decodeURIComponent(address);
    }
  } catch {
    return;
  }
}
