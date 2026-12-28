import { useState, type ReactNode } from 'react';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ImportFileField } from '../../features/import-review/file-field';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { useStudyText } from './reading-sync';
import { studyReference } from './study-content';
import { setLimit, setNameKey, setNameLimit, type StudySet } from './study-deck';
import type { compareSet } from './study-set-file';

type Props = {
  sets: StudySet[];
  preview: ReturnType<typeof compareSet> | undefined;
  busy: boolean;
  status: ReactNode;
  prepare: (source: File | StudySet) => void;
  create: (value: StudySet) => void;
  another: () => void;
  back: () => void;
};
const pageSize = 6;
const control = 'h-auto min-h-10 max-w-full py-1 whitespace-normal';

export function StudySetTransfer({ sets, preview, busy, status, prepare, create, another, back }: Props) {
  const sync = useStudyText();
  const [selected, setSelected] = useState(() => new Set(preview?.matches));
  const [name, setName] = useState(preview?.name ?? '');
  const [page, setPage] = useState(1);
  const returnToCards = (
    <Button className={control} disabled={busy} variant="ghost" onClick={back}>
      {m.study_transfer_title()}
    </Button>
  );

  if (!preview)
    return (
      <>
        <p>{m.study_copy_private()}</p>
        <ImportFileField
          label={m.study_copy_file()}
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) prepare(file);
          }}
        />
        {status}
        {!!sets.length && (
          <ul className="divide-y border-y">
            {sets.map((set) => (
              <li key={set.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <bdi className="font-medium">{set.name}</bdi>
                  {!!set.retired && <p>{m.study_group_retired({ count: set.retired })}</p>}
                </div>
                {!!set.keys.length && (
                  <Button variant="outline" className={control} disabled={busy} onClick={() => prepare(set)}>
                    <DownloadIcon aria-hidden />
                    {m.study_copy_download({ count: set.keys.length })}
                    <bdi className="sr-only">{set.name}</bdi>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {returnToCards}
      </>
    );

  const { rows, matches, missing, different, retired } = preview;
  const pages = Math.ceil(rows.length / pageSize);
  const label = name.trim();
  const duplicate = sets.some((set) => setNameKey(set.name) === setNameKey(label));
  const full = sets.length >= setLimit;

  return (
    <>
      <p>
        <bdi className="block text-base font-medium">{preview.name}</bdi>
        {m.study_copy_summary({ matches: matches.length, missing, different })}
      </p>
      {full && <p role="alert">{m.study_group_limit({ count: setLimit })}</p>}
      {!!retired && <p>{m.study_group_retired({ count: retired })}</p>}
      {!!(missing + different) && <p>{m.study_copy_recover()}</p>}
      <ul className="divide-y border-y">
        {rows.slice((page - 1) * pageSize, page * pageSize).map(({ target, prompt, key, here, match }) => {
          const ref = studyReference(target, preview.peers);
          return (
            <li key={key}>
              {match ? (
                <label className="flex items-start gap-3 py-2 has-enabled:cursor-pointer">
                  <Checkbox
                    className="mt-1"
                    disabled={busy || full}
                    checked={selected.has(key)}
                    onCheckedChange={(value) => {
                      const next = new Set(selected);
                      if (value === true) next.add(key);
                      else next.delete(key);
                      setSelected(next);
                    }}
                  />
                  <span className="min-w-0">
                    <bdi className="block font-medium whitespace-pre-wrap">{prompt}</bdi>
                    <span className="text-muted-foreground">{ref}</span>
                  </span>
                </label>
              ) : (
                <div className="space-y-1 py-2">
                  <p className="font-medium">
                    {here ? m.study_copy_changed() : m.study_copy_missing()} · {ref}
                  </p>
                  <p>
                    {m.study_transfer_incoming()} · <bdi className="whitespace-pre-wrap">{prompt}</bdi>
                  </p>
                  {here && (
                    <p>
                      {m.study_transfer_local()} · <bdi className="whitespace-pre-wrap">{here}</bdi>
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <CataloguePageNavigation
          page={page}
          pages={pages}
          onPageChange={setPage}
          disabled={busy}
          labels={{
            navigation: m.study_copy_title(),
            previous: m.library_import_previous_page(),
            next: m.library_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      )}
      {!full && !!matches.length && (
        <>
          <p>{sync?.setFile ?? m.study_copy_scope()}</p>
          <label className="grid gap-1 font-medium">
            {m.study_group_name()}
            <Input
              className="bg-background font-normal"
              dir="auto"
              value={name}
              maxLength={setNameLimit}
              readOnly={busy}
              aria-invalid={duplicate}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {duplicate && <p role="alert">{m.study_group_duplicate()}</p>}
          <Button
            className={control}
            disabled={busy || !label || duplicate || !selected.size}
            onClick={() => create({ name: label, keys: [...selected], retired: 0 })}
          >
            {m.study_copy_create({ count: selected.size })}
          </Button>
        </>
      )}
      {status}
      <div className="flex flex-wrap gap-2">
        <Button className={control} variant="outline" disabled={busy} onClick={another}>
          {m.study_transfer_another()}
        </Button>
        {returnToCards}
      </div>
    </>
  );
}
