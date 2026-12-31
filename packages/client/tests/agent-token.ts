const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Synthetic claims for host binding tests. Only Kernel authenticates real signatures. */
export function agentToken(sub: string, exp = Math.floor(Date.now() / 1000) + 300, jti?: string) {
  return [encoded({ alg: 'ES256', typ: 'at+jwt' }), encoded({ sub, exp, jti }), 'fixture'].join('.');
}

export function agentAccount(accountId: string = crypto.randomUUID()) {
  return { accountId, token: agentToken(accountId) };
}
