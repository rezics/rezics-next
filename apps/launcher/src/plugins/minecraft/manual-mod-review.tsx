import type { MinecraftModFolderFile } from '@rezics/launcher-contract';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  AlertDialogAction,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { FabricRequirements } from './fabric-requirements';

export function ManualModReview({
  file,
  byName,
  target,
  disabled,
  apply,
  undo = false,
}: {
  file: MinecraftModFolderFile;
  byName: Map<string, MinecraftModFolderFile>;
  target: string;
  disabled: boolean;
  apply: () => void;
  undo?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const enabling = file.state === 'disabled';
  const label = enabling ? 'Enable' : 'Disable';
  const buttonProps = { 'aria-label': undo ? 'Undo' : label + ' ' + file.name, disabled };
  const trigger = <Button variant="outline" size="sm" {...buttonProps} />;
  const mod = file.status === 'identified' ? file : undefined;
  const fabric = mod?.fabric;
  if (!undo && !fabric?.requiredBy?.length && !(enabling && fabric?.requires.length)) {
    return (
      <Button variant="outline" size="sm" {...buttonProps} onClick={apply}>
        {label}
      </Button>
    );
  }
  const ids = new Set([...(mod?.ids ?? []), ...(fabric?.provides ?? [])]);
  const users = fabric?.requiredBy ?? [];
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={trigger}>{undo ? 'Undo' : label}</AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {label} <bdi>{mod?.title ?? file.name}</bdi>?
          </AlertDialogTitle>
          <AlertDialogDescription>
            <bdi>{target}</bdi>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid min-w-0 gap-3 text-sm">
          <p>
            <code>
              <bdi>{file.name}</bdi>
            </code>{' '}
            {mod && (
              <>
                · Version <bdi>{mod.version}</bdi>
              </>
            )}
          </p>
          {users.length > 0 && (
            <div className="grid gap-2">
              <strong>Requested by active mods{users.length === 8 ? ' (first 8)' : ''}</strong>
              {users.map((name) => {
                const requester = byName.get(name);
                if (requester?.status !== 'identified') return null;
                return (
                  <div key={name} className="grid gap-1">
                    <span>
                      <bdi>{requester.title}</bdi> · <bdi>{name}</bdi>
                    </span>
                    {requester.fabric?.requires
                      .filter(({ id }) => ids.has(id))
                      .map(({ id, versions, match }) => (
                        <div key={id}>
                          <code>{id}</code> · <bdi>{versions.join(' or ')}</bdi>
                          {match?.enabled && match.name !== file.name && (
                            <p className="muted">
                              Also active · <bdi>{match.name}</bdi> · <bdi>{match.version}</bdi>
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                );
              })}
              {!(enabling && fabric?.requires.length) && (
                <p className="muted">Top-level Fabric IDs only. Versions and nested mods aren’t checked.</p>
              )}
            </div>
          )}
          {enabling && fabric && fabric.requires.length > 0 && (
            <FabricRequirements info={{ provides: [], requires: fabric.requires }} />
          )}
          <p>
            {enabling
              ? 'Only enable JARs you trust. They can run code when you play.'
              : 'Mods that depend on this file may stop working.'}
          </p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              apply();
            }}
          >
            {label} file
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
