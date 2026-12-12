import { useState, type FormEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { achievementSourceLabel, type AchievementDraftInput, type AchievementSource } from './contracts';

const sources: readonly AchievementSource[] = ['approved-post', 'adopted-catalogue-correction'];

export function AchievementDefinitionDraft({
  disabled,
  onSave,
}: {
  disabled: boolean;
  onSave: (input: AchievementDraftInput) => Promise<boolean>;
}) {
  const [error, setError] = useState('');
  const [visibility, setVisibility] = useState({ hidden: false, allowProfile: false, allowInbox: false });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const requirements = sources
      .map((source) => ({ source, required: Number(data.get(source)) }))
      .filter(({ required }) => required > 0);
    const key = String(data.get('key')).trim();
    const title = String(data.get('title')).trim();
    const description = String(data.get('description')).trim();
    const startsOn = String(data.get('startsOn') ?? '');
    const endsOn = String(data.get('endsOn') ?? '');
    if (!key || !title || !description || !requirements.length) {
      setError('Enter a key, title, description, and at least one source requirement.');
      return;
    }
    if ((startsOn || endsOn) && (!startsOn || !endsOn || startsOn > endsOn)) {
      setError('Enter both dates and choose a last date on or after the first date.');
      return;
    }
    setError('');
    const saved = await onSave({
      key,
      title,
      description,
      version: Number(data.get('version')),
      ...visibility,
      requirements,
      ...(startsOn && endsOn ? { activeWindow: { startsOn, endsOn } } : {}),
    });
    if (saved) {
      form.reset();
      setVisibility({ hidden: false, allowProfile: false, allowInbox: false });
    }
  }

  return (
    <form className="mt-7 border-t border-border pt-4" onSubmit={(event) => void submit(event)}>
      <fieldset className="grid max-w-md gap-3" disabled={disabled}>
        <legend className="mb-3 text-lg font-semibold">Create a definition draft</legend>
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <label className="grid gap-1.5 text-sm font-medium">
            Achievement key
            <Input maxLength={48} name="key" pattern="[a-z][a-z0-9\-]{0,47}" required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Version
            <Input defaultValue={1} max={2_147_483_647} min={1} name="version" required type="number" />
          </label>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">
          Title
          <Input maxLength={100} name="title" required />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Description
          <Textarea maxLength={500} name="description" required />
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Required contributions</legend>
          {sources.map((source) => (
            <label className="grid grid-cols-[1fr_6rem] items-center gap-3 text-sm" key={source}>
              {achievementSourceLabel[source]}
              <Input defaultValue={0} max={100} min={0} name={source} required type="number" />
            </label>
          ))}
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Active date window</legend>
          <p className="text-sm text-muted-foreground">
            Leave both blank to accept contributions on any date. The first and last dates count in UTC.
          </p>
          <label className="grid gap-1.5 text-sm font-medium">
            First qualifying date
            <Input min="0001-01-01" max="9999-12-31" name="startsOn" type="date" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Last qualifying date
            <Input min="0001-01-01" max="9999-12-31" name="endsOn" type="date" />
          </label>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Visibility</legend>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              checked={visibility.hidden}
              className="size-4 accent-primary"
              onChange={(event) =>
                setVisibility({ hidden: event.target.checked, allowProfile: false, allowInbox: false })
              }
              type="checkbox"
            />
            Hide until earned
          </label>
          {(
            [
              ['allowProfile', 'Allow profile display'],
              ['allowInbox', 'Allow inbox notices'],
            ] as const
          ).map(([option, label]) => (
            <label
              className="flex min-h-11 items-center gap-3 text-sm has-[:disabled]:text-muted-foreground"
              key={option}
            >
              <input
                checked={visibility[option]}
                className="size-4 accent-primary"
                disabled={visibility.hidden}
                onChange={(event) => setVisibility({ ...visibility, [option]: event.target.checked })}
                type="checkbox"
              />
              {label}
            </label>
          ))}
        </fieldset>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button className="ui-control w-fit" type="submit">
          Save draft
        </Button>
      </fieldset>
    </form>
  );
}
