import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useState } from 'react';
import { localGrant } from '../agent/ollama';

export function GrantedSites() {
  const [grants, list] = useState<string[]>([]);
  const [failure, fail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let generation = 0;
    async function refresh() {
      const token = ++generation;
      try {
        const { origins } = await chrome.permissions.getAll();
        if (token !== generation) return;
        list((origins ?? []).filter((o) => o.startsWith('https://') || o === localGrant).sort());
        fail('');
      } catch {
        if (token === generation) fail('Could not list site grants.');
      }
    }
    chrome.permissions.onAdded.addListener(refresh);
    chrome.permissions.onRemoved.addListener(refresh);
    void refresh();
    return () => {
      generation++;
      chrome.permissions.onAdded.removeListener(refresh);
      chrome.permissions.onRemoved.removeListener(refresh);
    };
  }, []);

  async function revoke(origin: string) {
    setBusy(true);
    try {
      if (!(await chrome.permissions.remove({ origins: [origin] }))) fail('Site access could not be revoked.');
    } catch {
      fail('Site access could not be revoked.');
    } finally {
      setBusy(false);
    }
  }

  if (!grants.length && !failure && !busy) return null;
  return (
    <section className="grants">
      <h2>Granted sites</h2>
      <p>Shared by the reader and reviewed agent tasks in this profile.</p>
      {busy && <p role="status">Removing access and saving your choice…</p>}
      {grants.map((origin) => (
        <div key={origin} className="section-head">
          <code>{origin}</code>
          <Button variant="destructive" className="ui-control" disabled={busy} onClick={() => revoke(origin)}>
            Revoke
          </Button>
        </div>
      ))}
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}
