import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../shadcn/collapsible';

/** A script-driven form on its own row. Delay its first read, then keep entered values when closed. */
export function ActionDisclosure({
  label,
  children,
  onOpenChange,
}: {
  label: ReactNode;
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const [visited, setVisited] = useState(false);
  return (
    <Collapsible
      className="min-w-0"
      onOpenChange={(open) => {
        if (open) setVisited(true);
        onOpenChange?.(open);
      }}
    >
      <CollapsibleTrigger render={<Button type="button" className="ui-control-sm" size="sm" variant="outline" />}>
        {label}
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 group-aria-expanded/button:rotate-180 motion-safe:transition-transform"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3" keepMounted>
        {visited && children}
      </CollapsibleContent>
    </Collapsible>
  );
}
