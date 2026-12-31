import { manualAgentTokenExpiry, type AgentOptions } from './runtime.ts';

/** Bind a static credential once and check its expiry even for local checkpoint decisions. */
export function withManualTokenGuard<T extends AgentOptions>(
  options: T,
): Omit<T, 'host'> & Pick<AgentOptions, 'host'> {
  const { accountId, token, host } = options;
  if (typeof token !== 'string') return options;
  const expiresAt = manualAgentTokenExpiry(accountId, token);
  const policy = host?.policy;
  const current = host?.isCurrent?.bind(host);
  return {
    ...options,
    host: {
      ...(policy !== undefined && { policy }),
      ...(host?.authorize && { authorize: host.authorize.bind(host) }),
      ...(host?.observe && { observe: host.observe.bind(host) }),
      isCurrent() {
        return (!current || current() === true) && Date.now() < expiresAt;
      },
    },
  };
}
