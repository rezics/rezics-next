import type { VerificationConfig } from './contract/contribution-actions';

export function reportVerificationConfig(config: {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SCRIPT_URL?: string;
}): VerificationConfig {
  return {
    sitekey: config.TURNSTILE_SITE_KEY ?? '',
    scriptUrl:
      (import.meta.env.DEV && config.TURNSTILE_SCRIPT_URL) ||
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  };
}
