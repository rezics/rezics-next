import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ArrowUpRight, ListOrdered } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import type { Locale } from '../../../../paraglide/runtime.js';
import { productAnchor } from '../../../../product-entry-navigation';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { productName, productPaths } from '../../../../shell/product-navigation';
import { unplacedRankFile } from '../../../../threads/subject-boards/rank-export';
import type { ComparisonRecord } from '../model';
import type { Labels } from './copy';

type Props = { t: Labels; locale: Locale; records: ComparisonRecord[]; current: () => boolean };

export function RankHandoff(props: Props) {
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" className="ui-control-sm" variant="outline" />}>
        <ListOrdered aria-hidden />
        {props.t.board}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto wrap-anywhere" showCloseButton={false}>
        <Selection {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Selection({ t, locale, records, current }: Props) {
  const router = useRouter();
  const o = { locale };
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const choices = records.toSorted((a, b) => a.title.text.localeCompare(b.title.text, locale));
  const peers = identityPeers(
    choices,
    (record) => record.id,
    (record) => [record.title.text],
  );
  function download() {
    if (!current()) return;
    try {
      const ids = choices.filter((entry) => selected.includes(entry.id)).map((entry) => entry.id);
      const file = ids.length === selected.length && unplacedRankFile(ids);
      if (!file) return setError(true);
      downloadLocalBlob(new Blob([file.content], { type: file.type }), file.name);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <DialogTitle>{t.board}</DialogTitle>
      <DialogDescription>{t.handoff}</DialogDescription>
      <div className="divide-y border-y">
        {choices.map(({ id, title, type }) => (
          <div key={id} className="flex flex-wrap items-center justify-between gap-x-2">
            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2">
              <Checkbox
                checked={selected.includes(id)}
                onCheckedChange={(checked) =>
                  setSelected(checked ? [...selected, id] : selected.filter((item) => item !== id))
                }
              />
              <span>
                <bdi lang={title.lang}>{title.text || m.subject_value_unlabelled({}, o)}</bdi>
                <span className="block text-muted-foreground" lang={type.lang}>
                  {type.text}
                </span>
              </span>
            </label>
            {peers.has(id) && (
              <ResourceIdentifier
                locale={locale}
                label={m.draft_preview_subject_id({}, o)}
                value={id}
                peers={peers.get(id)}
              />
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{t.error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button type="button" className="ui-control" variant="outline" />}>{t.close}</DialogClose>
        <Button
          type="button"
          className="ui-control h-auto whitespace-normal"
          disabled={!selected.length}
          onClick={download}
        >
          {m.rank_download({}, o)}
        </Button>
      </div>
      <a
        target="_blank"
        rel="noreferrer"
        className="ui-touch-target inline-flex items-center gap-2 text-destination hover:underline"
        href={productAnchor(router, '/' + locale + productPaths.rank)}
      >
        {productName('rank', locale)} · {m.rank_open_file({}, o)} <ArrowUpRight aria-hidden className="size-4" />
      </a>
    </>
  );
}
