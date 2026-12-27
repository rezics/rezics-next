import { useEffect, useState } from 'react';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import type { State } from '@rezics/vault';
import { browserVerifier } from './browser';
import { verificationOptions } from './provider';
import { Failure, useTask } from './ui';

export function ProviderSettings({ state }: { state: State }) {
  const [enabled, set] = useState<boolean>();
  const [browserCheck, supported] = useState<boolean>();
  const { pending, error, run } = useTask();
  useEffect(() => {
    void browserVerifier().then(
      (verify) => supported(!!verify),
      () => supported(false),
    );
    const changed = (data: Record<string, chrome.storage.StorageChange>) => {
      if (data.handlePasskeys) set(data.handlePasskeys.newValue === true);
    };
    chrome.storage.local.onChanged.addListener(changed);
    void chrome.storage.local.get('handlePasskeys').then((data) => set(data.handlePasskeys === true));
    return () => chrome.storage.local.onChanged.removeListener(changed);
  }, []);
  const { system, password } = verificationOptions(state, !!browserCheck);
  const unavailable = !system && !password;
  return (
    <FormSection
      title="Website passkeys"
      description="Vault can handle passkey requests in this browser. Turn it off to use the system picker or a security key."
    >
      {unavailable && browserCheck !== undefined && (
        <p className="text-sm text-muted-foreground">
          {state.managed
            ? 'To verify passkey requests in this browser, set a backup password under Protection on this device.'
            : 'Set a master password or enable device unlock to verify passkey requests in this browser.'}
        </p>
      )}
      <Button
        variant="outline"
        disabled={pending || enabled === undefined || (!enabled && unavailable)}
        onClick={() =>
          run(async () => {
            if (!(await chrome.runtime.sendMessage({ handlePasskeys: !enabled })))
              throw Error('Could not change the provider. Check for another active provider.');
            set(!enabled);
          })
        }
      >
        {enabled ? 'Use system picker' : 'Use Vault for passkeys'}
      </Button>
      <Failure message={error} />
    </FormSection>
  );
}
