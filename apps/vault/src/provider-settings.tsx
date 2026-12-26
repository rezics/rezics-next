import { useEffect, useState } from 'react';
import { FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Failure, useTask } from './ui';

export function ProviderSettings() {
  const [enabled, set] = useState<boolean>();
  const { pending, error, run } = useTask();
  useEffect(() => {
    const changed = (data: Record<string, chrome.storage.StorageChange>) => {
      if (data.handlePasskeys) set(data.handlePasskeys.newValue === true);
    };
    chrome.storage.local.onChanged.addListener(changed);
    void chrome.storage.local.get('handlePasskeys').then((data) => set(data.handlePasskeys === true));
    return () => chrome.storage.local.onChanged.removeListener(changed);
  }, []);
  return (
    <FormSection
      title="Website passkeys"
      description="Vault can handle passkey requests in this browser. Turn it off to use the system picker or a security key."
    >
      <Button
        variant="outline"
        disabled={pending || enabled === undefined}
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
