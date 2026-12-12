import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { Failure, useAction } from './actions';
import type { CloudProps } from './cloud-props';
import { ConfirmAction } from './confirm-action';

export function StorageInventory({ api }: Pick<CloudProps, 'api'>) {
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof api.inspectAccountStorage>>>();
  const action = useAction();
  async function load() {
    setInventory(undefined);
    setInventory(await api.inspectAccountStorage());
  }
  return (
    <section aria-label="Account storage" className="grid min-w-0 gap-3">
      <div className="section-heading">
        <h2>Account storage</h2>
        <Button variant="outline" disabled={action.pending} onClick={() => void action.run(load)}>
          {inventory ? 'Refresh backups' : 'Show all backups'}
        </Button>
      </div>
      <p className="muted">
        This includes backups for games no longer installed. To recover a missing profile, use its ID in Game profiles.
      </p>
      <Failure error={action.error} />
      {inventory && (
        <>
          <p role="status">
            {inventory.snapshots.length} backups · {inventory.usedBytes.toLocaleString()} of{' '}
            {inventory.quotaBytes.toLocaleString()} bytes
          </p>
          {inventory.snapshots.map((row) => (
            <div key={row.snapshotId} className="grid gap-2 rounded-lg border p-3 wrap-anywhere">
              <strong>
                {row.kind === 'vn-save' ? 'Visual novel' : 'Minecraft world'} ·{' '}
                {new Date(row.createdAt).toLocaleString()}
              </strong>
              <span>
                Profile <code className="select-all">{row.profileId}</code>
              </span>
              <span className="muted">
                Generation {row.generation} · {row.state} · {row.bytes.toLocaleString()} bytes
              </span>
              <span className="select-all text-xs">SHA-256 {row.sha256}</span>
              <div className="actions">
                <ConfirmAction
                  destructive
                  label={row.state === 'deleting' ? 'Finish removal' : 'Delete cloud copy'}
                  title="Remove this account backup?"
                  description={
                    'Generation ' +
                    row.generation +
                    ' for ' +
                    row.profileId +
                    ' will be permanently removed from the cloud. Local files stay on this computer.'
                  }
                  confirm={async () => {
                    await api.removeAccountSave(inventory.review, row.snapshotId);
                    await action.run(load);
                  }}
                />
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
