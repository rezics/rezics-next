import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useState } from 'react';
import { assistantPage, requireGesture, workspacePage } from '@rezics/browser-contract/workspace';
import { Dialog, field } from './common';

export function ReviewSources({
  urls,
  requestNumber,
  save,
  close,
}: {
  urls: string[];
  requestNumber?: number;
  save: (name: string, links: string[]) => Promise<void>;
  close: () => void;
}) {
  const external = requestNumber != null;
  const [name, rename] = useState('');
  const [selected, choose] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const links = urls.filter((url) => selected.includes(url));
  return (
    <Dialog
      title={external ? 'Save sources · #' + requestNumber : 'Save sources'}
      close={close}
      disabled={!links.length || !name.trim()}
      label={links.length ? 'Save selected (' + links.length + ')' : 'Save selected'}
      save={async (data, event) => {
        requireGesture(event, !external && location.href === assistantPage ? assistantPage : workspacePage);
        setPending(true);
        try {
          await save(field(data, 'name'), links);
        } finally {
          setPending(false);
        }
      }}
    >
      <p>Choose public links to keep in this profile. Saving keeps the full address without opening the page.</p>
      {external && <p>The requesting agent gets confirmation only. Your selection and workspace name stay private.</p>}
      <Label className="grid min-w-0 gap-2 leading-snug">
        New workspace name
        <Input
          name="name"
          required
          maxLength={60}
          autoComplete="off"
          value={name}
          disabled={pending}
          onChange={(event) => rename(event.target.value)}
        />
      </Label>
      <div className="source-links">
        {urls.map((url) => (
          <Label className="grid min-w-0 gap-2 leading-snug" key={url}>
            <Checkbox
              checked={selected.includes(url)}
              disabled={pending}
              onCheckedChange={(checked) => choose(checked ? [...selected, url] : selected.filter((s) => s !== url))}
            />
            <bdi dir="ltr">{url}</bdi>
          </Label>
        ))}
      </div>
    </Dialog>
  );
}
