import { RezicsMark } from '@rezics/ui/rezics-mark';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { channels, compare, releasePage, type Index, type Track } from './index';
import { check, choose, compatible, postpone, preferred, type Target } from './client';

const label = (target: Target) => (target.product === 'browser' ? 'REZICS Browser' : 'REZICS Vault');
const failure = 'Could not verify updates. Check your connection and try again.';

export function UpdateCheck({ target, engine }: { target: Target; engine?: string }) {
  const [track, setTrack] = useState<Track>();
  const [result, setResult] = useState<{ text: string; url?: string }>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    void preferred(target).then(setTrack, () => setResult({ text: failure }));
  }, [target]);
  async function change(value: Track) {
    setPending(true);
    setResult(undefined);
    try {
      await choose(target, value);
      setTrack(value);
    } catch {
      setResult({ text: 'Could not save the update channel.' });
    } finally {
      setPending(false);
    }
  }
  async function manual() {
    setPending(true);
    setResult(undefined);
    try {
      const index = await check(target, 'manual');
      if (!index) throw Error();
      setTrack(index.channel);
      const release = index.release;
      if (!release) return setResult({ text: 'No release is available on this channel.' });
      if (compare(release.version, target.version) <= 0)
        return setResult({ text: 'You have the latest version or newer.' });
      if (!compatible(index, await target.platform()))
        return setResult({ text: 'No newer release is available for this platform.' });
      await postpone(target, index, false);
      setResult({
        text: 'Version ' + release.version + ' is available.' + (release.summary ? ' ' + release.summary : ''),
        url: releasePage(target.product, release.version),
      });
    } catch {
      setResult({ text: failure });
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-label="Application updates" className="grid min-w-0 gap-3">
      <div className="flex items-center gap-3">
        <RezicsMark product={target.product} className="size-9 shrink-0" />
        <div className="min-w-0 wrap-anywhere">
          <div className="font-medium">
            {label(target)} {target.version}
          </div>
          {engine && <div className="text-sm text-muted-foreground">{engine}</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label="Update channel"
          value={track ?? 'stable'}
          disabled={!track || pending}
          onChange={(event) => void change(event.target.value as Track)}
        >
          {channels.map((c) => (
            <option value={c} key={c}>
              {c[0]!.toUpperCase() + c.slice(1)}
            </option>
          ))}
        </NativeSelect>
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={!track || pending}
          onClick={() => void manual()}
        >
          {pending ? 'Checking…' : 'Check for updates'}
        </Button>
      </div>
      <div role="status" className="text-sm text-muted-foreground wrap-anywhere empty:sr-only">
        {result?.text}
      </div>
      {result?.url && (
        <Button
          type="button"
          className="ui-control justify-self-start"
          onClick={() =>
            void target.open(result.url!).catch(() => setResult({ text: 'Could not open the release page.' }))
          }
        >
          View release and downloads
        </Button>
      )}
    </section>
  );
}

export function UpdatePrompt({ target }: { target: Target }) {
  const [offer, setOffer] = useState<Index>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const focus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (offer) return;
    let active = true,
      checking = false;
    const ready = () =>
      active &&
      !document.hidden &&
      !document.querySelector('[role=dialog],[role=alertdialog],[role=menu]') &&
      !document.activeElement?.matches('input,textarea,select,[contenteditable]');
    const poll = async () => {
      if (checking || !ready()) return;
      checking = true;
      try {
        const index = await check(target, 'prompt', ready);
        if (index && ready()) {
          focus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setError('');
          setOffer(index);
        }
      } catch {
        // Offline startup and invalid signatures never interrupt browsing or unlock.
      } finally {
        checking = false;
      }
    };
    const initial = setTimeout(poll, 1500);
    const repeat = setInterval(poll, 60000);
    window.addEventListener('online', poll);
    document.addEventListener('visibilitychange', poll);
    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(repeat);
      window.removeEventListener('online', poll);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [offer, target]);
  if (!offer?.release) return null;
  const next = offer.release.version;
  async function respond(action: 'later' | 'skip' | 'view') {
    if (!offer || busy) return;
    setBusy(true);
    try {
      if (action === 'view') await target.open(releasePage(target.product, next));
      await postpone(target, offer, action === 'skip');
      setOffer(undefined);
    } catch {
      setError('Could not complete this action. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) setOffer(undefined);
      }}
      title={label(target) + ' ' + next + ' is available'}
      description={
        'Installed version ' + target.version + ' · ' + offer.channel[0]!.toUpperCase() + offer.channel.slice(1)
      }
      closeLabel="Dismiss"
      finalFocus={() => (focus.current?.isConnected ? focus.current : false)}
    >
      <div className="grid gap-4">
        {offer.release.summary && <p className="text-sm wrap-anywhere">{offer.release.summary}</p>}
        <p className="text-sm text-muted-foreground">
          View the release notes and downloads on GitHub. Nothing will be installed automatically.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-1 max-sm:justify-stretch">
          <Button
            type="button"
            variant="ghost"
            className="ui-control"
            disabled={busy}
            onClick={() => void respond('skip')}
          >
            Skip this version
          </Button>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={busy}
            onClick={() => void respond('later')}
          >
            Remind me tomorrow
          </Button>
          <Button type="button" className="ui-control" disabled={busy} onClick={() => void respond('view')}>
            View update
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
