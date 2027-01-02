import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from '../../renderer/identifier';
import {
  isActiveMinecraftPreparation,
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type Instance,
  type MinecraftPreparation,
  type MinecraftSelection,
} from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Boxes } from 'lucide-react';
import { useId } from 'react';
import { Packages, type PackagesApi } from '../../renderer/packages';

type Props = {
  api: PackagesApi;
  instance: Instance;
  sessionActive: boolean;
  resolveLaunchIssue?: (kind: 'mods') => Promise<void>;
  preparation?: MinecraftPreparation | undefined;
  selectPanel?: (panel: string, focusId: string) => void;
  instances?: readonly Instance[];
  openPanel?: (instance: Instance, panel: string, focusId?: string) => void;
};

function build(selection: MinecraftSelection) {
  return [minecraftLoaderNames[selection.loader], minecraftLoaderVersion(selection)].filter(Boolean).join(' ');
}

export function MinecraftMods({
  api,
  instance,
  sessionActive,
  preparation,
  selectPanel,
  instances,
  openPanel,
  resolveLaunchIssue,
}: Props) {
  const id = useId();
  const game = instance.minecraft;
  if (!game) return null;
  const preparing = isActiveMinecraftPreparation(preparation);
  const entries = (instances ?? []).flatMap((candidate) => {
    if (candidate.kind !== 'minecraft' || !candidate.minecraft) return [];
    const { minecraft, name, id: value } = candidate;
    return [{ value, label: `${name} · ${minecraft.version} · ${build(minecraft)}`, candidate }];
  });
  const peers = identityPeers(
    entries,
    (entry) => entry.value,
    (entry) => [entry.label],
  );
  const current = entries.find(({ value }) => value === instance.id);
  const tied = peers.get(instance.id);
  const target =
    `${instance.name} · Minecraft ${game.version} · ${build(game)}` +
    (tied ? ' · ' + shortenIdentifier(instance.id, tied) : '');
  const choices = entries.map((item) =>
    peers.has(item.value)
      ? { ...item, label: item.label + ' · ' + shortenIdentifier(item.value, peers.get(item.value)) }
      : item,
  );
  const canSwitch = current && choices.length > 1 && openPanel;

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg bg-muted/60 p-3">
        <Boxes className="size-5 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-[1_1_15rem] wrap-anywhere">
          <h2 id="minecraft-mods-target" tabIndex={-1} className="font-semibold">
            Mods for <bdi>{instance.name}</bdi>
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
            <Badge variant="outline">Minecraft {game.version}</Badge>
            <Badge variant="outline">{build(game)}</Badge>
            {tied && <Identifier value={instance.id} peers={tied} label="Installation" />}
            {sessionActive && <Badge>Game running</Badge>}
            {preparing && <Badge>Preparing</Badge>}
          </div>
        </div>
        {canSwitch && (
          <Field className="min-w-0 flex-[0_1_19rem] gap-1">
            <FieldLabel htmlFor={id}>Switch instance</FieldLabel>
            <Select
              items={choices}
              value={instance.id}
              onValueChange={(value) => {
                const chosen = choices.find((item) => item.value === value);
                if (chosen && value !== instance.id) openPanel(chosen.candidate, 'mods', 'minecraft-mods-target');
              }}
            >
              <SelectTrigger id={id} className="w-full min-w-0">
                <SelectValue className="truncate" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {choices.map(({ value, label, candidate }) => (
                    <SelectItem key={value} value={value}>
                      <span className="min-w-0 wrap-anywhere">
                        {label}
                        <span className="muted block">
                          {candidate.minecraft?.prepared ? 'Installed' : 'Not installed'}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      {game.loader === 'vanilla' ? (
        <div className="actions">
          <p className="muted">Vanilla has no mod loader. Choose Fabric, Forge or NeoForge to use mods.</p>
          {selectPanel && (
            <Button
              variant="outline"
              disabled={sessionActive || preparing}
              onClick={() => selectPanel('version', 'minecraft-version-change-heading')}
            >
              Change mod loader
            </Button>
          )}
        </div>
      ) : (
        <>
          {(sessionActive || preparing) && (
            <p className="muted" role="status">
              {preparing
                ? 'Wait for preparation to finish before changing mods.'
                : 'Close the game before changing mods.'}
            </p>
          )}
          {!game.prepared && !preparing && (
            <div className="actions">
              <p className="muted">You can add mods to this instance now. Install Minecraft to play.</p>
              {selectPanel && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectPanel('overview', 'minecraft-preparation-heading')}
                >
                  View installation
                </Button>
              )}
            </div>
          )}
          <Packages
            key={JSON.stringify([instance.id, game.version, build(game)])}
            api={api}
            instanceId={instance.id}
            instanceName={instance.name}
            openCopy={openPanel ? (copy) => openPanel(copy, 'overview') : undefined}
            resolveLaunchIssue={resolveLaunchIssue}
            target={target}
            minecraft={game}
            running={sessionActive || preparing}
          />
        </>
      )}
    </div>
  );
}
