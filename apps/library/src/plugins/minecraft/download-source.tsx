import {
  isActiveMinecraftPreparation,
  type MinecraftDownloadSource,
  type MinecraftPreparation,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Settings2, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Failure, useAction, useRemote } from '../../renderer/actions';
import type { DesktopApi } from '../../shared/desktop';

export type DownloadSourceApi = Pick<
  DesktopApi,
  'readMinecraftDownloadSource' | 'setMinecraftDownloadSource' | 'onMinecraftDownloadSourceChanged'
>;

const sources = {
  official: 'Official sources',
  bmclapi: 'BMCLAPI first',
};

export function useDownloadSource(api: DownloadSourceApi) {
  const read = useRemote(useCallback(() => api.readMinecraftDownloadSource(), [api]));
  const { reload } = read;
  useEffect(() => api.onMinecraftDownloadSourceChanged(reload), [api, reload]);
  return { ...read, save: api.setMinecraftDownloadSource };
}

type Source = ReturnType<typeof useDownloadSource>;

export function DownloadSourceChoice({ source, active }: { source: Source; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, select] = useState<MinecraftDownloadSource>();
  const [saving, setSaving] = useState(false);
  const current = source.error ? undefined : source.data;
  const choice = draft ?? current ?? 'official';
  const busy = source.pending || saving;
  const label = current
    ? current === 'official'
      ? 'Official'
      : sources.bmclapi
    : source.pending
      ? 'Loading…'
      : 'Choose';
  async function save() {
    setSaving(true);
    try {
      await source.save(choice);
      source.reload();
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        setOpen(next);
        select(undefined);
      }}
    >
      <DialogTrigger render={<Button size="sm" variant="ghost" disabled={source.pending && !current} />}>
        <Settings2 aria-hidden="true" />
        {active ? 'Next downloads' : 'Download source'} · {label}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-lg" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle className="pr-7">Minecraft download source</DialogTitle>
          <DialogDescription>
            All Minecraft instances in this Launcher profile use this source for new installs, repairs and version
            changes. Queued and running tasks keep their source.
          </DialogDescription>
        </DialogHeader>
        <Failure error={source.error} retry={source.reload} />
        <RadioGroup aria-label="Minecraft download source" value={choice} onValueChange={(next) => select(next)}>
          <label className="flex cursor-pointer items-start gap-3">
            <RadioGroupItem className="mt-0.5" disabled={busy} value="official" />
            <span className="grid gap-1">
              <strong>{sources.official}</strong>
              <span className="text-muted-foreground">Use the original providers for game files by default.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <RadioGroupItem className="mt-0.5" disabled={busy} value="bmclapi" />
            <span className="grid gap-1">
              <strong>{sources.bmclapi}</strong>
              <span className="text-muted-foreground">
                Try the mirror for supported files. BMCLAPI and its download nodes see your IP address and the files you
                request. Launcher retries the original source if a download or verification fails.
              </span>
            </span>
          </label>
        </RadioGroup>
        <p className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Mojang and loader providers supply metadata and checksums. Launcher verifies files before replacing cached
          copies. Accounts, mods and packs keep their usual sources.
        </p>
        <SaveSource disabled={busy} save={save} />
      </DialogContent>
    </Dialog>
  );
}

function SaveSource({ disabled, save }: { disabled: boolean; save: () => Promise<void> }) {
  const action = useAction();
  return (
    <>
      <Failure error={action.error} />
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" size="sm" disabled={action.pending} />}>Cancel</DialogClose>
        <Button size="sm" disabled={disabled} onClick={() => void action.run(save)}>
          {action.pending ? 'Saving…' : 'Save source'}
        </Button>
      </DialogFooter>
    </>
  );
}

const number = new Intl.NumberFormat();
const files = (count: number) => number.format(count) + (count === 1 ? ' file' : ' files');

export function VerifiedDownloads({ attempt }: { attempt: MinecraftPreparation }) {
  const { downloads } = attempt;
  if (!downloads) return null;
  const { preferred, cached, official, bmclapi, mavenCentral, mirrorFallbacks, mirrorMismatches, mirrorAttempts } =
    downloads;
  const active = isActiveMinecraftPreparation(attempt);
  const transferred = official + bmclapi + mavenCentral;
  const total = cached + transferred;
  const count = transferred ? files(total) : number.format(cached) + (cached === 1 ? ' cached file' : ' cached files');
  const summary = (
    <MetaLine
      className="text-sm tabular-nums"
      items={[
        active && 'Total so far',
        sources[preferred],
        total ? count + ' verified' : !active && 'No files verified',
      ]}
    />
  );
  if (!transferred && preferred === 'official') return summary;
  return (
    <NativeDisclosure label={summary} className="tabular-nums">
      {transferred > 0 && (
        <MetaLine
          className="text-muted-foreground"
          items={[
            cached > 0 && number.format(cached) + ' cached',
            bmclapi > 0 && number.format(bmclapi) + ' from BMCLAPI',
            official > 0 && number.format(official) + ' from official sources',
            mavenCentral > 0 && number.format(mavenCentral) + ' from Maven Central',
          ]}
        />
      )}
      {preferred === 'bmclapi' && (
        <p className="text-muted-foreground">
          {mirrorMismatches > 0 && 'Rejected ' + files(mirrorMismatches) + ' from the mirror during verification. '}
          {mirrorAttempts === 0
            ? active
              ? 'No mirror requests yet.'
              : 'No mirror requests.'
            : mirrorFallbacks > 0
              ? 'Retried ' +
                number.format(mirrorFallbacks) +
                ' of ' +
                files(mirrorAttempts) +
                ' at the original source. '
              : 'Tried BMCLAPI for ' + files(mirrorAttempts) + '. '}
          {attempt.state === 'ready' &&
            (mirrorFallbacks > 0 || mirrorMismatches > 0) &&
            'No retry needed for these downloads.'}
        </p>
      )}
    </NativeDisclosure>
  );
}
