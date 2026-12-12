import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronDown } from 'lucide-react';
import { useShellPhoneNavigation, useShellWorkspaceNavigation } from './contextual-navigation';

/** The header and current section open one navigation sheet, with focus returned to the actual opener. */
export function WorkspaceSectionButton({
  label,
  current,
  compact = false,
}: {
  label: string;
  current: string;
  compact?: boolean;
}) {
  const phone = useShellPhoneNavigation();
  const workspace = useShellWorkspaceNavigation();
  if (!phone || !workspace) return null;
  return (
    <Button
      type="button"
      variant={compact ? 'ghost' : 'outline'}
      aria-haspopup="dialog"
      aria-label={`${label} · ${current}`}
      className={cn(
        'h-auto min-h-11 min-w-0 max-w-full whitespace-normal md:hidden',
        compact && 'px-1 text-sm font-medium',
      )}
      onClick={(event) => phone.current?.(event.currentTarget)}
    >
      <span className="min-w-0 text-start wrap-anywhere">{compact ? label : current}</span>
      <ChevronDown aria-hidden="true" />
    </Button>
  );
}
