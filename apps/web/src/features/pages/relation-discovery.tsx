import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A released stream with neither a preview nor a total waits for an explicit visit. */
export function RelationDiscovery({
  label,
  open = false,
  children,
}: {
  label: string;
  open?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(open);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // The browser can open a native disclosure before hydration attaches the toggle listener.
    if (details.current?.open) setExpanded(true);
  }, []);
  return (
    <NativeDisclosure
      ref={details}
      label={label}
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      {expanded && children}
    </NativeDisclosure>
  );
}
