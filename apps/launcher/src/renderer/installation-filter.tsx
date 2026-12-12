import {
  installedFrom,
  installPlatforms,
  isInstallPlatform,
  type InstallPlatform,
  type Instance,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

export type InstallationFilter = 'all' | 'installed' | InstallPlatform;

export function matchesInstallation(instance: Instance, filter: InstallationFilter) {
  const source = installedFrom(instance);
  return !!source && (filter === 'all' || filter === 'installed' || filter === source);
}

const options = [
  { value: 'installed', label: 'Any source' },
  ...Object.entries(installPlatforms).map(([value, label]) => ({ value, label })),
];

export function InstallationFilters({
  value,
  change,
}: {
  value: InstallationFilter;
  change(value: InstallationFilter): void;
}) {
  const installed = value !== 'all';
  return (
    <div className="actions">
      <Button
        size="sm"
        variant={installed ? 'secondary' : 'outline'}
        aria-pressed={installed}
        onClick={() => change(installed ? 'all' : 'installed')}
      >
        Installed only
      </Button>
      {installed && (
        <Select
          items={options}
          value={value}
          onValueChange={(next) => {
            if (next === 'installed' || isInstallPlatform(next)) change(next);
          }}
        >
          <SelectTrigger aria-label="Installed from">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
