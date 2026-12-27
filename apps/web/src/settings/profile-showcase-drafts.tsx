import { useLayoutEffect, useRef, useState } from 'react';
import { Files } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { useSettingsShell } from './adapters/shell';
import type { ProfileLink, ProfileValues } from './profile-model';
import { sameLinks } from './profile-showcase';
import { linkFile, readLinkFile, type LinkFile } from './profile-showcase-file';
import { LinkList } from './profile-showcase-review';
import type { ProfileEditor } from './profile-write';

export function ShowcaseDrafts({
  saved,
  draft,
  editor,
}: {
  saved: ProfileValues;
  draft: ProfileValues;
  editor: ProfileEditor;
}) {
  const { downloadLocalBlob } = useSettingsShell();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  if (!downloadLocalBlob) return null;
  return (
    <>
      <Button ref={trigger} variant="outline" type="button" className="ui-control" onClick={() => setOpen(true)}>
        <Files aria-hidden />
        {m.profile_showdraft_title()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.profile_showdraft_title()}
        description={m.profile_showdraft_private()}
        closeLabel={m.author_erasure_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && (
          <DraftChoices
            saved={saved}
            draft={draft}
            download={() => downloadLocalBlob(linkFile(saved.accountId, saved.links, draft.links), 'rezics-links.json')}
            apply={(links) => {
              if (editor.snapshot().draft !== draft || editor.snapshot().known !== saved || !editor.canWrite()) return;
              editor.edit({ links });
              setOpen(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

function DraftChoices({
  saved,
  draft,
  download,
  apply,
}: {
  saved: ProfileValues;
  draft: ProfileValues;
  download: () => void;
  apply: (links: ProfileLink[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<LinkFile>();
  const [selected, select] = useState<number>();
  const [working, setWorking] = useState(draft.links);
  const [message, setMessage] = useState('');
  const [reading, setReading] = useState(false);
  const choice = selected !== undefined ? file?.links[selected] : undefined;
  const destination = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!choice) return;
    destination.current?.focus({ preventScroll: true });
    destination.current?.scrollIntoView({ block: 'nearest' });
  }, [choice, selected]);
  const editing = !sameLinks(saved.links, draft.links);
  const savedOrder = sameLinks(working, saved.links);
  const changed = !sameLinks(working, draft.links);
  function useLinks(links: ProfileLink[]) {
    setWorking(links);
    select(undefined);
    setMessage('');
  }
  async function read(source: File) {
    setReading(true);
    setFile(undefined);
    select(undefined);
    setMessage('');
    try {
      setFile(await readLinkFile(source, saved.accountId));
    } catch {
      setMessage(m.profile_showdraft_invalid());
    } finally {
      setReading(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={reading || changed}
          onClick={() => {
            try {
              download();
              setMessage(m.library_export_downloaded());
            } catch {
              setMessage(m.profile_showdraft_download_error());
            }
          }}
        >
          {m.profile_showdraft_download()}
        </Button>
        <input
          type="file"
          hidden
          accept=".json,application/json"
          ref={input}
          onChange={(event) => {
            const source = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (source) void read(source);
          }}
        />
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={reading}
          onClick={() => input.current?.click()}
        >
          {m.profile_showdraft_open()}
        </Button>
      </div>
      <div role="status" className="empty:hidden">
        {reading ? m.settings_profile_loading() : message}
      </div>
      {file && (
        <div className="grid min-w-0 gap-2 border-b pb-4">
          {!sameLinks(file.saved, saved.links) && (
            <p role="status" className="font-medium">
              {m.profile_showdraft_conflict()}
            </p>
          )}
          <LinkList
            title={m.profile_showdraft_file()}
            links={file.links}
            action={(i) => (
              <Button
                type="button"
                className="ui-control"
                variant={selected === i ? 'default' : 'outline'}
                aria-pressed={selected === i}
                aria-label={m.profile_showdraft_choose({ number: i + 1 })}
                onClick={() => select(selected === i ? undefined : i)}
              >
                {m.concept_tagged_works_choose()}
              </Button>
            )}
          />
          <div>
            <Button type="button" variant="outline" className="ui-control" onClick={() => useLinks(file.links)}>
              {m.profile_showdraft_all()}
            </Button>
          </div>
        </div>
      )}
      {!savedOrder && !choice && <LinkList title={m.profile_showdraft_saved()} links={saved.links} />}
      <div ref={destination} tabIndex={-1} className="min-w-0 space-y-3 focus:outline-none">
        {choice && selected !== undefined && (
          <p role="status" className="border-s-2 ps-3 wrap-anywhere">
            <span className="block font-medium">
              {m.settings_profile_link_named_row({ number: selected + 1, label: choice.label })}
            </span>
            <bdi dir="ltr" className="block text-muted-foreground">
              {choice.url}
            </bdi>
            {working.length === 5
              ? m.settings_profile_links_limit()
              : m.profile_showdraft_place({ number: selected + 1 })}
          </p>
        )}
        <LinkList
          title={savedOrder ? m.profile_showdraft_saved() : m.settings_profile_preview_draft()}
          links={working}
          action={(i) =>
            choice ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                aria-label={m.profile_showdraft_replace({ number: i + 1 })}
                onClick={() => useLinks(working.map((link, at) => (i === at ? choice : link)))}
              >
                {m.catalogue_terms_replace()}
              </Button>
            ) : null
          }
        />
        {choice && working.length < 5 && (
          <div>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => useLinks([...working, choice])}
            >
              {m.settings_profile_add_link()}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        {editing && !savedOrder && (
          <Button variant="outline" type="button" className="ui-control" onClick={() => useLinks(saved.links)}>
            {m.profile_showdraft_discard()}
          </Button>
        )}
        {changed && (
          <Button variant="outline" type="button" className="ui-control" onClick={() => useLinks(draft.links)}>
            {m.collection_discovery_restart()}
          </Button>
        )}
        <Button
          className="ui-control ms-auto"
          type="button"
          disabled={!changed || reading || !!choice}
          onClick={() => apply(working)}
        >
          {m.profile_showdraft_apply()}
        </Button>
      </div>
    </div>
  );
}
