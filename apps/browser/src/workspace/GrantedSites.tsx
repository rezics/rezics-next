import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { useCallback, useEffect, useRef, useState } from 'react';
import { localGrant } from '../agent/ollama';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { FormActions } from '@rezics/ui/form-layout';

export function GrantedSites() {
  const [grants, list] = useState<string[]>();
  const [failed, fail] = useState(false);
  const [open, show] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [receipt, report] = useState('');
  const [failure, warn] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const token = ++generation.current;
    try {
      const { origins } = await chrome.permissions.getAll();
      const sites = (origins ?? []).filter((o) => o.startsWith('https://') || o === localGrant).sort();
      if (token === generation.current) {
        list(sites);
        select((prior) => prior.filter((site) => sites.includes(site)));
        fail(false);
      }
      return sites;
    } catch {
      if (token === generation.current) {
        list(undefined);
        select([]);
        fail(true);
      }
    }
  }, []);
  useEffect(() => {
    const changed = () => {
      report('');
      void refresh();
    };
    chrome.permissions.onAdded.addListener(changed);
    chrome.permissions.onRemoved.addListener(changed);
    void refresh();
    return () => {
      generation.current++;
      chrome.permissions.onAdded.removeListener(changed);
      chrome.permissions.onRemoved.removeListener(changed);
    };
  }, [refresh]);

  async function revoke() {
    report('');
    warn('');
    setBusy(true);
    try {
      // Chromium can retain consent for a browser-wide exception. Keep that
      // decision separate from every other host in the review.
      let uncertain = false;
      for (const origin of selected) {
        try {
          if (!(await chrome.permissions.remove({ origins: [origin] }))) uncertain = true;
        } catch {
          uncertain = true;
        }
      }
      const remaining = await refresh();
      if (!remaining) return warn('Check site access again to confirm the result.');
      if (selected.some((site) => remaining.includes(site)))
        return warn('Some permissions remain. Review the remaining selection and try again.');
      if (uncertain)
        return warn('The selected sites are no longer listed. Check browser settings for other permissions.');
      report('Revoked access for ' + selected.length + (selected.length === 1 ? ' site.' : ' sites.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        size="sm"
        variant="outline"
        onClick={() => {
          report('');
          warn('');
          select([]);
          show(true);
          void refresh();
        }}
      >
        Site access{grants && ' · ' + grants.length}
      </Button>
      <ResponsiveDialog
        title="Site access"
        description={null}
        closeLabel="Close"
        open={open}
        onOpenChange={(next) => {
          if (!busy) show(next);
        }}
        finalFocus={() => trigger.current ?? false}
      >
        <div className="workspace-form">
          {failed ? (
            <>
              <p role="alert">Could not list site access.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  warn('');
                  void refresh();
                }}
              >
                Try again
              </Button>
            </>
          ) : !grants ? (
            <p role="status">Checking site access…</p>
          ) : !grants.length && !busy ? (
            <p>No site access granted in this profile.</p>
          ) : (
            <>
              <p>
                The reader and agent tasks can use these hosts across all ports in this profile. Access lasts after a
                task ends.
              </p>
              <div className="source-links">
                {grants.map((site) => (
                  <Label key={site} className="grid min-w-0 gap-2">
                    <Checkbox
                      checked={selected.includes(site)}
                      disabled={busy}
                      onCheckedChange={(checked) =>
                        select(checked ? [...selected, site] : selected.filter((item) => item !== site))
                      }
                    />
                    <span className="min-w-0">
                      <bdi dir="ltr" className="wrap-anywhere">
                        {site.replace(/\/\*$/, '')}
                      </bdi>
                      {site === localGrant && <small className="block">Local models</small>}
                    </span>
                  </Label>
                ))}
              </div>
              {busy ? (
                <p role="status">Removing access and saving your choice…</p>
              ) : (
                <p>
                  Revoking clears the current preview and conversation and stops affected reads. It cannot recall shared
                  text.
                </p>
              )}
            </>
          )}
          {receipt && <p role="status">{receipt}</p>}
          {failure && <p role="alert">{failure}</p>}
          {!!grants?.length && (
            <FormActions className="justify-end">
              <Button variant="ghost" type="button" disabled={busy} onClick={() => show(false)}>
                Done
              </Button>
              <Button
                variant="destructive"
                type="button"
                disabled={!selected.length || busy}
                onClick={() => void revoke()}
              >
                Revoke ({selected.length})
              </Button>
            </FormActions>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
