// Receipts are scoped to the authenticated account. Never put source text into a request key.
export async function bookCommandKey(...parts: string[]): Promise<string> {
  const input = new TextEncoder().encode(JSON.stringify(['book-transfer-v1', ...parts]));
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  bytes[6] = (bytes[6]! & 15) | 128;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
