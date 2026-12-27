import { currentNativeLifecycle } from './lifecycle.ts';
import { startNativeAuthIssuerProxy } from './native-auth-security-fixture.ts';
import { startNativeWebStack, type NativeWebStackOptions } from './stack.ts';

/** A registered Website client needs a real HTTPS callback even on loopback.
 * Keep the two reserved origins and their certificate inside the serving fixture. */
export async function startNativeBookStack(options: Omit<NativeWebStackOptions, 'issuerOrigin' | 'webTls'>) {
  const lifecycle = currentNativeLifecycle();
  if (!lifecycle) throw new Error('Book sign-in requires a native test lifecycle');
  lifecycle.assertOpen('start the Book sign-in issuer');
  const issuer = await startNativeAuthIssuerProxy();
  lifecycle.register({ label: 'Auth issuer proxy', close: () => issuer.stop(), force: () => issuer.stop() });
  const stack = await startNativeWebStack({ ...options, issuerOrigin: issuer.origin, webTls: issuer.webTls });
  issuer.setUpstream(stack.authIssuer);
  return stack;
}
