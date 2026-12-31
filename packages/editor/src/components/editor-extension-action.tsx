'use client';

import { Button } from '@rezics/ui/shadcn/button';
import type { LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { EditorProductCommand } from './editor-command-palette.tsx';

export type ExtensionAction = EditorProductCommand & {
  icon: LucideIcon;
  hint?: string | undefined;
  group: 'insert' | 'tools';
};

type Register = (action: ExtensionAction) => () => void;
export const ExtensionActions = createContext<Register | null>(null);

export function useExtensionActions() {
  const [actions, setActions] = useState<readonly ExtensionAction[]>([]);
  const register = useCallback<Register>((action) => {
    setActions((previous) => [...previous, action]);
    return () => setActions((previous) => previous.filter((entry) => entry !== action));
  }, []);
  return { actions, register };
}

/** Keep the picker and its selection in the visit, even when a menu closes or the toolbar docks. */
export function EditorExtensionAction({
  id,
  label,
  icon: Icon,
  hint,
  disabled = false,
  group = 'insert',
  onSelect,
  ref,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  hint?: string;
  disabled?: boolean;
  group?: ExtensionAction['group'];
  onSelect: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const register = useContext(ExtensionActions);
  const handler = useRef(onSelect);
  useLayoutEffect(() => {
    handler.current = onSelect;
  });
  useLayoutEffect(() => {
    if (!register) return;
    let current = true;
    const remove = register({
      id: 'extension:' + id,
      label,
      icon: Icon,
      hint,
      group,
      disabled,
      keywords: [id, ...(hint ? [hint] : [])],
      afterPaletteClose: true,
      run: () => current && !disabled && handler.current(),
    });
    return () => {
      current = false;
      remove();
    };
  }, [register, id, label, Icon, hint, group, disabled]);
  if (register) return null;
  return (
    <Button
      ref={ref}
      disabled={disabled}
      type="button"
      size="sm"
      variant="ghost"
      className="ui-control-sm"
      aria-haspopup="dialog"
      title={hint ? label + ' · ' + hint : label}
      onClick={onSelect}
    >
      <Icon aria-hidden />
      {label}
    </Button>
  );
}
