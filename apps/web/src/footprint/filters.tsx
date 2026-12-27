import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { subjectRoles, updatedFilters, type FootprintAddress, type SubjectRole } from './model';

export const roleLabel = (role: SubjectRole) => {
  switch (role) {
    case 'targetId':
      return m.footprint_target();
    case 'deviceId':
      return m.footprint_device();
    case 'softwareId':
      return m.footprint_software();
    case 'platformId':
      return m.footprint_platform();
  }
};

export function AppliedFilters({
  address,
  titles,
  disabled,
  navigate,
}: {
  address: FootprintAddress;
  titles: Record<string, string>;
  disabled: boolean;
  navigate: (address: FootprintAddress) => Promise<void>;
}) {
  const available = subjectRoles.filter((next) => !address[next]);
  async function move(role: SubjectRole, next: SubjectRole) {
    await navigate(updatedFilters(address, { [role]: undefined, [next]: address[role] }));
    // The scoped read remounts the page, including the trigger that owned focus.
    if (document.activeElement === document.body)
      document.querySelector<HTMLButtonElement>(`[data-footprint-role="${next}"]`)?.focus();
  }
  return (
    <>
      {subjectRoles.map((role) => {
        const id = address[role];
        if (!id) return null;
        const title = roleLabel(role) + ' · ' + (titles[id] || m.footprint_unknown_subject());
        return (
          <Menu
            key={role}
            title={title}
            trigger={
              <Button
                type="button"
                data-footprint-role={role}
                variant="outline"
                className="ui-control text-start"
                disabled={disabled}
              >
                <span className="min-w-0 wrap-anywhere">{title}</span>
                <ChevronDown className="size-4 shrink-0" aria-hidden />
              </Button>
            }
            entries={[
              ...available.map((next) => ({
                type: 'item' as const,
                label: m.footprint_switch_role({ role: roleLabel(next) }),
                onSelect: () => void move(role, next),
              })),
              ...(available.length ? [{ type: 'separator' as const }] : []),
              {
                type: 'item',
                label: m.footprint_remove_filter(),
                icon: <X aria-hidden />,
                onSelect: () => void navigate(updatedFilters(address, { [role]: undefined })),
              },
            ]}
          />
        );
      })}
      {(['fromDay', 'beforeDay'] as const).map((bound) => {
        if (!address[bound]) return null;
        const value = (bound === 'fromDay' ? m.footprint_from() : m.footprint_before()) + ' · ' + address[bound];
        return (
          <Button
            key={bound}
            type="button"
            variant="outline"
            className="ui-control"
            aria-label={m.search_empty_remove_facet({ value })}
            disabled={disabled}
            onClick={() => void navigate(updatedFilters(address, { [bound]: undefined }))}
          >
            {value}
            <X className="size-4 shrink-0" aria-hidden />
          </Button>
        );
      })}
    </>
  );
}
