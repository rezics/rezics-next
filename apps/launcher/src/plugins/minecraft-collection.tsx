import {
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type Instance,
  type MinecraftPreparation,
  type MinecraftModelsDesktopApi,
  type WorkbenchContext,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ArrowLeft, ChevronRight, Layers3 } from 'lucide-react';
import { useState } from 'react';
import { MinecraftAccount } from './minecraft-account';
import { MinecraftModelsPanel } from './minecraft-models';
import type { CollectionPageProps } from './builtin-plugins';

export function MinecraftAccountsPage({ api, cancel }: CollectionPageProps) {
  return (
    <div className="stack">
      <Button className="self-start" size="sm" variant="ghost" onClick={cancel}>
        <ArrowLeft />
        Minecraft
      </Button>
      <h1>Game accounts</h1>
      <p className="muted">
        Choose a default for Minecraft. Individual instances can use a different profile in Settings.
      </p>
      <MinecraftAccount api={api} />
    </div>
  );
}

export function MinecraftModTargets({ instances, openPanel, cancel }: CollectionPageProps) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const choices = instances.flatMap((instance) => {
    const game = instance.minecraft;
    if (!game) return [];
    const build = [game.version, minecraftLoaderNames[game.loader], minecraftLoaderVersion(game)]
      .filter(Boolean)
      .join(' · ');
    return (instance.name + ' ' + build).toLowerCase().includes(query.trim().toLowerCase())
      ? [{ instance, build }]
      : [];
  });
  return (
    <div className="stack">
      <Button className="self-start" size="sm" variant="ghost" onClick={cancel}>
        <ArrowLeft />
        Minecraft
      </Button>
      <h1>Browse mods</h1>
      <p className="muted">
        Choose the instance to manage. Its version and loader determine which releases you can install.
      </p>
      <Input
        className="max-w-sm"
        type="search"
        autoComplete="off"
        aria-label="Find a Minecraft instance"
        placeholder="Find an instance, version or loader"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      <ul className="grid max-w-3xl divide-y" aria-label="Minecraft mod targets">
        {choices.slice(0, limit).map(({ instance, build }) => (
          <li key={instance.id}>
            <Button
              variant="ghost"
              className="h-auto w-full justify-start gap-4 rounded-lg py-3 text-left"
              onClick={() => openPanel(instance, 'mods', 'minecraft-mods-target')}
            >
              <Layers3 aria-hidden="true" />
              <span className="grid min-w-0 flex-1">
                <strong className="truncate">{instance.name}</strong>
                <span className="muted whitespace-normal">{build}</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      {!choices.length && (
        <p>{query ? 'No matching instances.' : 'Add or create a Minecraft instance to manage mods.'}</p>
      )}
      {choices.length > limit && (
        <Button className="self-start" variant="outline" onClick={() => setLimit(limit + 40)}>
          Show more
        </Button>
      )}
    </div>
  );
}

export function MinecraftModResources({
  instance,
  api,
  running,
  context,
  preparation,
  selectPanel,
}: {
  selectPanel: (id: string, focusId: string) => void;
  instance: Instance;
  api: MinecraftModelsDesktopApi;
  running: boolean;
  context?: WorkbenchContext | undefined;
  preparation: MinecraftPreparation | undefined;
}) {
  const [choice, setChoice] = useState('ysm');
  const options = [
    { value: 'ysm', label: 'Yes Steve Model' },
    ...(context?.resources ?? []).map((item) => ({ value: item.id, label: item.title + ' · ' + item.extension })),
  ];
  const selected = options.find((option) => option.value === choice)?.value ?? 'ysm';
  return (
    <div className="grid min-w-0 gap-4">
      {options.length > 1 && (
        <Select items={options} value={selected} onValueChange={(id) => setChoice(id ?? 'ysm')}>
          <SelectTrigger aria-label="Mod resource manager" className="max-w-full">
            <SelectValue className="truncate" />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {options.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
      <MinecraftModelsPanel
        key={instance.id + '/' + selected}
        instance={instance}
        api={api}
        running={running}
        preparation={preparation}
        providerId={selected}
        selectPanel={selectPanel}
      />
    </div>
  );
}
