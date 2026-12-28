import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { FileUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import type { Locale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { readEntry } from '../lookup';
import type { ComparisonRecord } from '../model';
import type { Labels } from './copy';
import { importEdition } from './editor';
import { limits, readGuide, type Candidate, type Portable } from './model';

type Props = { t: Labels; titles: Candidate[]; put: (next: Candidate) => void; locale: Locale; current: () => boolean };

export function ImportGuide({ t, titles, put, locale, current }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ value: Portable; title: ComparisonRecord }>();
  const request = useRef<AbortController | undefined>(undefined);
  const o = { locale };
  useEffect(() => () => request.current?.abort(), []);
  function close() {
    request.current?.abort();
    setLoading(false);
    setPreview(undefined);
    setError('');
    setOpen(false);
  }
  async function choose(file?: File) {
    request.current?.abort();
    setError('');
    setPreview(undefined);
    setLoading(!!file);
    if (!file) return;
    const read = new AbortController();
    request.current = read;
    try {
      if (file.size > limits.file) throw new Error();
      const value = readGuide(await file.text());
      if (read.signal.aborted || !current()) return;
      const title = await readEntry(value.id, locale, read.signal).catch(() => null);
      if (read.signal.aborted || !current()) return;
      if (!title || title.id !== value.id) setError(m.subject_compare_unavailable({}, o));
      else setPreview({ title, value });
    } catch {
      if (!read.signal.aborted && current()) setError(t.invalid);
    } finally {
      if (!read.signal.aborted && current()) setLoading(false);
    }
  }
  const present = titles.find((item) => item.id === preview?.value.id);
  const proposed =
    preview && importEdition(present ?? { id: preview.value.id, editions: [], active: 0 }, preview.value.guide);
  const full =
    (!present && titles.length >= limits.titles) || (proposed && proposed.candidate.editions.length > limits.editions);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogTrigger render={<Button type="button" variant="outline" className="ui-control-sm" />}>
        <FileUp aria-hidden />
        {t.load}
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] overflow-y-auto wrap-anywhere">
        <DialogTitle>{t.load}</DialogTitle>
        <DialogDescription>{t.local}</DialogDescription>
        <Input
          type="file"
          className="ui-control h-auto w-full min-w-0"
          aria-label={t.load}
          accept=".json,application/json"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        {loading && <p role="status">{m.candidate_loading({}, o)}</p>}
        {error && <p role="alert">{error}</p>}
        {preview && proposed && (
          <div className="space-y-2">
            <p className="font-semibold">
              <bdi>{preview.title.title.text || m.subject_value_unlabelled({}, o)}</bdi>
            </p>
            <ResourceIdentifier locale={locale} label={m.draft_preview_subject_id({}, o)} value={preview.title.id} />
            {full ? <p role="alert">{t.capacity}</p> : proposed.replacing && <p>{t.replace}</p>}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose render={<Button type="button" className="ui-control" variant="outline" />}>
            {t.cancel}
          </DialogClose>
          <Button
            type="button"
            className="ui-control"
            disabled={!proposed || full}
            onClick={() => {
              if (!proposed || !current()) return;
              put(proposed.candidate);
              close();
            }}
          >
            {t.apply}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
