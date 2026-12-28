import { configuredProviders, operatorSponsorship, type ProviderEnvironment } from './provider-config.ts';

/** null denies spending. An allowed account can still have no configured models. */
export function benchmarkOptions(accountId: string, env: ProviderEnvironment = process.env) {
  if (!operatorSponsorship(env, accountId)) return null;
  return configuredProviders(env).map(({ releaseId, provider, outputType }) => ({ releaseId, provider, outputType }));
}
