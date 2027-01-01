import type { ExpectedReader } from '../session/expected-reader';
import { readSettingsPage } from './actions';
import type { SettingsPage } from './preferences';

/** Keep the originating browser visit out of the URL and query keys. */
export function readMountedPreferences(signal?: AbortSignal, expected?: ExpectedReader): Promise<SettingsPage> {
  return readSettingsPage({
    ...(signal ? { signal } : {}),
    ...(expected
      ? {
          headers: {
            'X-Settings-Reader': expected.expectedReader,
            'X-CSRF-Token': expected.expectedCredential,
          },
        }
      : {}),
  });
}
