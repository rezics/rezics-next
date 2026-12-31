import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { createSettingsShellPort, SettingsShellProvider } from '../src/settings';
import { DisplayPreferences } from '../src/settings/display-preferences';
import {
  isPlatformClosedError,
  isPlatformClosedProblem,
  isSessionUnavailableError,
  PlatformClosedError,
  personalRead,
  readQueryKey,
} from '../src/settings/ports/vocabulary';
import { authManagementPageHref } from '../src/settings/auth-management';
import { authManagementPageHref as sessionAuthManagementPageHref } from '../src/session/auth-page-routes';
import { sessionQuery, useSession } from '../src/session';

test('Settings observes the installed session query without minting another cache', () => {
  const port = createSettingsShellPort();
  expect(port.sessionQueryKey).toEqual(['session']);
  expect(port.sessionQueryKey).toBe(sessionQuery.queryKey);
  expect(port.useSession).toBe(useSession);
  expect(port.personalRead).toEqual(personalRead);
  expect(readQueryKey(['notifications', 'inbox'], 'session')).toEqual(['notifications', 'inbox', 'session']);
});

test('Settings classifies platform-closed and session-unavailable locally', () => {
  expect(isPlatformClosedProblem(403, { code: 'platform_closed' })).toBe(true);
  expect(isPlatformClosedProblem(403, { code: 'forbidden' })).toBe(false);
  expect(isPlatformClosedError(new PlatformClosedError(403, { code: 'platform_closed' }))).toBe(true);
  expect(isSessionUnavailableError({ code: 'session_unavailable' })).toBe(true);
  expect(isSessionUnavailableError({ code: 'other' })).toBe(false);
});

test('Settings display consumes the AppearanceControls bound at composition', () => {
  function Marker() {
    return createElement('span', { 'data-appearance': 'bound' });
  }
  const html = renderToStaticMarkup(
    createElement(
      SettingsShellProvider,
      { port: createSettingsShellPort({ AppearanceControls: Marker }) },
      createElement(DisplayPreferences),
    ),
  );
  expect(html).toContain('data-appearance="bound"');
  expect(html).toContain('id="settings-display-heading"');
  expect(html).toContain(m.settings_display_ai_books());
  expect(html).not.toContain(m.ai_hosted_title());
  expect(html).not.toContain('settings-ai-notice');
});

test('Auth management hrefs stay on Settings and the session re-export', () => {
  expect(sessionAuthManagementPageHref).toBe(authManagementPageHref);
  const env = {
    AUTH_ISSUER: 'https://auth.example.test',
    AUTH_MANAGEMENT_PAGE_ROUTES: JSON.stringify(['/account/rename']),
  };
  expect(authManagementPageHref(env, '/account/rename')).toBe('https://auth.example.test/account/rename');
});
