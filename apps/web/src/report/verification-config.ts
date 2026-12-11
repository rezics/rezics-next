import { createServerFn } from '@tanstack/react-start';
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

/** Public widget settings shared by a list of reportable resources. */
export const readReportVerification = createServerFn({ method: 'GET' }).handler(async () => {
  const { env } = await import('cloudflare:workers');
  return reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]);
});
