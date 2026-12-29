import {
  defaultFabricVersion,
  defaultMinecraftVersion,
  minecraftLoaderNames,
  type MinecraftLoader,
  type MinecraftSelection,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@rezics/ui/shadcn/combobox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { CloudOff, Globe } from 'lucide-react';
import { useCallback } from 'react';
import type { DesktopApi } from '../../shared/desktop';
import { Failure, Pending, useRemote } from '../../renderer/actions';
import { useOnlineCatalogue } from '../../renderer/launcher-mode';

type VersionFieldProps = {
  id: string;
  value: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
};
type Option = { value: string; note?: string | undefined; latest?: boolean | undefined };

export type MinecraftSelectionDraft = { version: string; loader: MinecraftLoader; loaderVersion?: string | undefined };

export type MinecraftCatalogueApi = Pick<
  DesktopApi,
  'listMinecraftVersions' | 'listFabricVersions' | 'listForgeVersions' | 'listNeoForgeVersions'
>;

const loaders = (['vanilla', 'fabric', 'forge', 'neoforge'] satisfies MinecraftLoader[]).map((loader) => ({
  value: loader,
  label: minecraftLoaderNames[loader],
}));

// The Host can create the built-in Vanilla and Fabric selections without provider metadata.
const localVersions = async () => [];

export function exactSelection({
  version,
  loader,
  loaderVersion,
}: MinecraftSelectionDraft): MinecraftSelection | undefined {
  if (loader === 'vanilla') return { version, loader };
  if (!loaderVersion) return undefined;
  if (loader === 'fabric') return { version, loader, fabricVersion: loaderVersion };
  if (loader === 'forge') return { version, loader, forgeVersion: loaderVersion };
  return { version, loader, neoForgeVersion: loaderVersion };
}

export function isBuiltInSelection({ version, loader, loaderVersion }: MinecraftSelectionDraft) {
  return (
    version === defaultMinecraftVersion &&
    (loader === 'vanilla' || (loader === 'fabric' && loaderVersion === defaultFabricVersion))
  );
}

type SelectionProps = {
  api: MinecraftCatalogueApi;
  id: string;
  value: MinecraftSelectionDraft;
  installed?: boolean;
  disabled: boolean;
  change: (selection: MinecraftSelectionDraft) => void;
};

export function MinecraftSelectionFields(props: SelectionProps) {
  const catalogue = useOnlineCatalogue();
  return <MinecraftVersionPicker {...props} catalogue={catalogue} />;
}

export function MinecraftVersionPicker({
  api,
  id,
  value,
  disabled,
  change,
  catalogue,
  installed,
}: SelectionProps & { catalogue: ReturnType<typeof useOnlineCatalogue> }) {
  const { version, loader, loaderVersion } = value;
  const list = { fabric: api.listFabricVersions, forge: api.listForgeVersions, neoforge: api.listNeoForgeVersions };
  function select(version: string, loader: MinecraftLoader) {
    const loaderVersion = loader === 'fabric' && version === defaultMinecraftVersion ? defaultFabricVersion : undefined;
    change({ version, loader, loaderVersion });
  }
  return (
    <div className="mc-picker">
      {!catalogue.visible && (
        <div className="mc-catalogue">
          <CloudOff aria-hidden="true" />
          <p className="muted">
            {installed
              ? catalogue.open
                ? 'Current installation. Load more releases online.'
                : 'Current installation. Reconnect for other releases.'
              : isBuiltInSelection(value)
                ? `Built in · Minecraft ${defaultMinecraftVersion} with Vanilla or Fabric`
                : catalogue.open
                  ? 'Showing local versions only.'
                  : 'Reconnect to check this selection or choose a built-in version.'}
          </p>
          {!isBuiltInSelection(value) &&
            !(version === defaultMinecraftVersion && loader === 'fabric' && loaderVersion) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-auto whitespace-normal"
                onClick={() => select(defaultMinecraftVersion, loader === 'vanilla' ? 'vanilla' : 'fabric')}
                disabled={disabled}
              >
                Choose {defaultMinecraftVersion} · {loader === 'vanilla' ? 'Vanilla' : 'Fabric ' + defaultFabricVersion}
              </Button>
            )}
          {catalogue.open && (
            <Button type="button" size="sm" variant="outline" onClick={catalogue.open} disabled={disabled}>
              <Globe aria-hidden="true" /> Load online versions
            </Button>
          )}
        </div>
      )}
      <div className="mc-versions">
        <MinecraftVersionField
          id={`${id}-version`}
          listVersions={catalogue.visible ? api.listMinecraftVersions : localVersions}
          value={version}
          disabled={disabled}
          onChange={(next) => {
            if (next !== version) select(next, loader);
          }}
        />
        <Field data-disabled={disabled || undefined}>
          <FieldLabel htmlFor={`${id}-loader`}>Mod loader</FieldLabel>
          <Select
            items={loaders}
            name="loader"
            value={loader}
            disabled={disabled}
            onValueChange={(next) => {
              if (next && next !== loader) select(version, next);
            }}
          >
            <SelectTrigger id={`${id}-loader`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {loaders.map((item) => (
                  <SelectItem
                    key={item.value}
                    value={item.value}
                    disabled={!catalogue.visible && (item.value === 'forge' || item.value === 'neoforge')}
                  >
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {loader !== 'vanilla' && (
          <LoaderVersionField
            key={`${version}-${loader}`}
            id={`${id}-loader-version`}
            listVersions={catalogue.visible ? list[loader] : localVersions}
            gameVersion={version}
            loader={loader}
            value={loaderVersion}
            disabled={disabled}
            onChange={(loaderVersion) => change({ version, loader, loaderVersion })}
          />
        )}
      </div>
      {loader === 'vanilla' && (
        <p className="muted">Vanilla runs without a mod loader. Choose a loader to install mods.</p>
      )}
    </div>
  );
}

export function MinecraftVersionField({
  id,
  value,
  disabled,
  onChange,
  listVersions,
}: VersionFieldProps & { listVersions: DesktopApi['listMinecraftVersions'] }) {
  const catalogue = useRemote(listVersions);
  const items: Option[] = (catalogue.data ?? []).map(({ id: version, latest }) => ({
    value: version,
    latest,
    note: latest ? 'Latest release' : undefined,
  }));
  if (!items.some(({ value: version }) => version === defaultMinecraftVersion)) {
    items.push({ value: defaultMinecraftVersion, note: 'Built in' });
  }
  if (value && !items.some((item) => item.value === value)) items.push({ value });

  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>Minecraft version</FieldLabel>
      <VersionSelect id={id} value={value} items={items} disabled={disabled} onChange={onChange} />
      {listVersions !== localVersions && catalogue.pending && !catalogue.data && (
        <Pending>Checking for Minecraft releases…</Pending>
      )}
      {listVersions !== localVersions && catalogue.data?.length === 0 && !catalogue.pending && (
        <FieldDescription>No other releases were listed. The built-in release is still available.</FieldDescription>
      )}
      {catalogue.error && (
        <Failure
          error={`Could not load Minecraft releases. You can still select ${defaultMinecraftVersion}. ${catalogue.error}`}
          retry={catalogue.reload}
        />
      )}
    </Field>
  );
}

export function LoaderVersionField({
  id,
  value,
  gameVersion,
  loader,
  disabled,
  onChange,
  listVersions,
}: VersionFieldProps & {
  gameVersion: string;
  loader: Exclude<MinecraftLoader, 'vanilla'>;
  listVersions: DesktopApi['listFabricVersions'];
}) {
  const loaderName = minecraftLoaderNames[loader];
  const load = useCallback(() => listVersions(gameVersion), [gameVersion, listVersions]);
  const catalogue = useRemote(load);
  const latestStable = catalogue.data?.find(({ stable }) => stable)?.id;
  const promoted = loader === 'forge' ? catalogue.data?.find((item) => item.recommended)?.id : undefined;
  const newest =
    loader === 'forge'
      ? latestStable && promoted === latestStable
        ? 'Latest · Recommended'
        : 'Latest build'
      : 'Latest stable';
  const items: Option[] = (catalogue.data ?? []).map(({ id: version, stable }) => ({
    value: version,
    latest: version === latestStable,
    note:
      version === latestStable ? newest : version === promoted ? 'Recommended' : !stable ? 'Pre-release' : undefined,
  }));
  if (
    loader === 'fabric' &&
    gameVersion === defaultMinecraftVersion &&
    !items.some((item) => item.value === defaultFabricVersion)
  ) {
    items.push({ value: defaultFabricVersion, note: 'Built in' });
  }
  if (value && !items.some((item) => item.value === value)) items.push({ value });

  return (
    <Field data-disabled={disabled || items.length === 0 || undefined}>
      <FieldLabel htmlFor={id}>{loaderName} loader version</FieldLabel>
      <VersionSelect
        id={id}
        value={value}
        items={items}
        disabled={disabled || items.length === 0}
        onChange={onChange}
      />
      {listVersions !== localVersions && catalogue.pending && !catalogue.data && (
        <Pending>Checking available {loaderName} loaders…</Pending>
      )}
      {promoted &&
        promoted !== latestStable &&
        (value === promoted ? (
          <span className="muted">Recommended by Forge</span>
        ) : (
          <Button
            type="button"
            variant="link"
            size="xs"
            className="mc-latest"
            disabled={disabled}
            onClick={() => onChange(promoted)}
          >
            Recommended · {promoted}
          </Button>
        ))}
      {!!catalogue.data?.length && !latestStable && (
        <FieldDescription>
          Only pre-release {loaderName} builds are available. Choose an exact build or change the Minecraft version.
        </FieldDescription>
      )}
      {catalogue.error && (
        <Failure error={`Could not load ${loaderName} loaders. ${catalogue.error}`} retry={catalogue.reload} />
      )}
      {listVersions !== localVersions && catalogue.data && items.length === 0 && (
        <FieldDescription>
          {loaderName} is unavailable for this Minecraft version. Choose another loader or game version.
        </FieldDescription>
      )}
    </Field>
  );
}

function VersionSelect({ id, value, items, disabled, onChange }: VersionFieldProps & { items: Option[] }) {
  const current = items.find((item) => item.value === value);
  const latest = items.find((item) => item.latest);
  return (
    <>
      <Combobox
        items={items}
        value={current ?? null}
        disabled={disabled || (items.length === 1 && !!current)}
        isItemEqualToValue={(a, b) => a.value === b.value}
        itemToStringLabel={(item) => item.value}
        itemToStringValue={(item) => item.value}
        onValueChange={(next) => {
          if (next) onChange(next.value);
        }}
        autoHighlight
      >
        <ComboboxTrigger id={id} render={<Button type="button" variant="outline" className="mc-version-trigger" />}>
          <span>{value ?? 'Select a version'}</span>
        </ComboboxTrigger>
        <ComboboxContent className="mc-version-menu">
          <ComboboxInput aria-label="Filter versions" placeholder="Filter versions…" showTrigger={false} />
          <ComboboxEmpty>No matching versions</ComboboxEmpty>
          <ComboboxList>
            {(item: Option) => (
              <ComboboxItem key={item.value} value={item}>
                {item.value}
                {item.note && <span className="text-xs text-muted-foreground">{item.note}</span>}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {current?.note === 'Pre-release' && <span className="muted">Pre-release build</span>}
      {latest &&
        (latest.value === value ? (
          <span className="muted">{latest.note}</span>
        ) : (
          <Button
            type="button"
            variant="link"
            size="xs"
            className="mc-latest"
            disabled={disabled}
            onClick={() => onChange(latest.value)}
          >
            {latest.note} · {latest.value}
          </Button>
        ))}
    </>
  );
}
