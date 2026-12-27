import { installedFrom, isInstallPlatform, type InstallPlatform, type Instance } from '@rezics/launcher-contract';
import { installationLabels } from './library/model/library-model';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

export type InstallationFilter = 'all' | 'installed' | InstallPlatform;

export function matchesInstallation(instance: Instance, filter: InstallationFilter) {
  const source = installedFrom(instance);
  return !!source && (filter === 'all' || filter === 'installed' || filter === source);
}

export function InstallationFilters({
  instances,
  value,
  change,
}: {
  instances: readonly Instance[];
  value: InstallationFilter;
  change(value: InstallationFilter): void;
}) {
  const installed = value !== 'all';
  const labels = installed ? installationLabels(instances, isInstallPlatform(value) ? [value] : []) : {};
  const options = [
    { value: 'installed', label: 'Any source' },
    ...Object.entries(labels).map(([value, label]) => ({ value, label })),
  ];
  return (
    <div className="actions">
      <Button
        className="ui-control-sm"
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
          <SelectTrigger aria-label="Installed from" className="max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map(({ value, label }) => (
              <SelectItem key={value} value={value} className="whitespace-normal wrap-anywhere">
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
