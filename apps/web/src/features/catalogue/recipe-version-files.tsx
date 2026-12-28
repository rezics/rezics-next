import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { cookingSheet, openVersions, saveVersions, versionFileLimit, type VersionInput } from './recipe-versions';

type Opened = NonNullable<Awaited<ReturnType<typeof openVersions>>>;

export function RecipeVersionFiles({
  input,
  invalid,
  restore,
}: {
  input: VersionInput;
  invalid: boolean;
  restore: (opened: Opened) => HTMLButtonElement | null;
}) {
  const o = { locale: input.locale as never };
  const file = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const restored = useRef<HTMLButtonElement | null>(null);
  const [opening, setOpening] = useState(false);
  const [pending, setPending] = useState<Opened>();
  const [notice, setNotice] = useState('');
  async function open(selected: File) {
    restored.current = null;
    setOpening(true);
    setNotice('');
    try {
      const result = await openVersions(selected, input);
      if (result) setPending(result);
      else setNotice(m.recipe_adapt_mismatch({}, o));
    } catch {
      setNotice(m.recipe_adapt_read_error({}, o));
    } finally {
      setOpening(false);
    }
  }
  function download(sheet: boolean) {
    setNotice('');
    try {
      const blob = new Blob([sheet ? cookingSheet(input) : saveVersions(input)], {
        type: sheet ? 'text/plain;charset=utf-8' : 'application/json',
      });
      if (!sheet && blob.size > versionFileLimit) return setNotice(m.recipe_adapt_save_limit({}, o));
      downloadLocalBlob(blob, sheet ? 'recipe.txt' : 'recipe-versions.json');
    } catch {
      setNotice(m.recipe_adapt_download_error({}, o));
    }
  }
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm text-muted-foreground">{m.recipe_adapt_files({}, o)}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={invalid}
          onClick={() => download(false)}
        >
          {m.recipe_adapt_save({}, o)}
        </Button>
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={invalid}
          onClick={() => download(true)}
        >
          {m.recipe_adapt_sheet({}, o)}
        </Button>
        <input
          ref={file}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (selected) void open(selected);
          }}
        />
        <Button
          className="ui-control"
          ref={opener}
          type="button"
          variant="ghost"
          disabled={opening}
          onClick={() => file.current?.click()}
        >
          {m.recipe_adapt_open({}, o)}
        </Button>
      </div>
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}
      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) setPending(undefined);
        }}
      >
        <AlertDialogContent finalFocus={() => restored.current ?? opener.current ?? false}>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.recipe_adapt_replace({}, o)}</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {pending && (
                <span className="block font-medium">
                  A · {pending.versions.A.name} / B · {pending.versions.B.name}
                </span>
              )}
              {m.recipe_adapt_replace_help({}, o)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.action_cancel({}, o)}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) restored.current = restore(pending);
                setPending(undefined);
              }}
            >
              {m.recipe_adapt_restore({}, o)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
