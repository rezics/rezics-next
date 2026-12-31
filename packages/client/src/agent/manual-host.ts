import { manualAgentToken, type AgentOptions } from './runtime.ts';

/** A local checkpoint can change without an HTTP request. Verify the static
 * credential's account and expiry at each decision. Kernel authenticates it on use. */
export function withManualTokenGuard<T extends AgentOptions>(
  options: T,
): Omit<T, 'host'> & Pick<AgentOptions, 'host'> {
  const { accountId, token, host } = options;
  if (typeof token !== 'string') return options;
  manualAgentToken(accountId, token);
  const policy = host?.policy;
  const current = host?.isCurrent?.bind(host);
  return {
    ...options,
    host: {
      ...(policy !== undefined && { policy }),
      ...(host?.authorize && { authorize: host.authorize.bind(host) }),
      ...(host?.observe && { observe: host.observe.bind(host) }),
      isCurrent() {
        if (current && current() !== true) return false;
        try {
          return manualAgentToken(accountId, token) === token;
        } catch {
          return false;
        }
      },
    },
  };
}
