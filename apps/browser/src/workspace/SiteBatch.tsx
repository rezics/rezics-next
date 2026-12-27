import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { Dialog } from './common';
import { siteUrl, siteLabel } from './library';
import { createWorkspaceTab, TabAlreadyOpened } from './tabMembership';
import { edit, readLibrary, workspace, type Library, type Workspace } from './store';

const openLimit = 16;

// Never save live tab titles or query strings as part of a batch. The dialog
// reviews a fixed list of destinations, independent of subsequent navigation.
function tabLinks(tabs: chrome.tabs.Tab[]) {
  const links = new Set<string>();
  for (const tab of tabs) {
    if (!tab.url || tab.pendingUrl || tab.incognito || !/^https?:\/\//i.test(tab.url)) continue;
    try {
      const url = siteUrl(tab.url);
      const link = url.origin + url.pathname;
      if (link.length <= 4096) links.add(link);
    } catch {
      // Addresses containing sign-in details cannot become workspace links.
    }
  }
  return links;
}

function pinned(space: Workspace) {
  return new Set(space.items.flatMap((item) => (item.kind === 'site' ? [item.url] : [])));
}

function batchLinks(space: Workspace, tabs: chrome.tabs.Tab[], save: boolean) {
  const saved = pinned(space);
  if (save) return [...tabLinks(tabs)].filter((url) => !saved.has(url));
  const open = new Set(tabs.flatMap((tab) => [tab.url, tab.pendingUrl]));
  return [...saved].filter((url) => !/[?#]/.test(url) && !open.has(url));
}

async function applyLinks(space: Workspace, links: string[], save: boolean) {
  const checked = links.map((link) => siteUrl(link).href);
  const self = await chrome.tabs.getCurrent();
  if (!self || self.incognito) throw new Error('Use a regular browser window.');
  const currentSpace = (data: Library) => {
    const current = workspace(data, space.id);
    if (data.current !== space.id || current.name !== space.name)
      throw new Error('The workspace changed. Review the links again.');
    return current;
  };
  if (save) {
    let count = 0;
    await edit((data) => {
      const current = currentSpace(data);
      const saved = pinned(current);
      for (const url of checked) {
        if (saved.has(url)) continue;
        current.items.push({ id: crypto.randomUUID(), kind: 'site', name: siteLabel(url).slice(0, 120), url });
        count++;
      }
      if (!count) return false;
    });
    return { count, failed: [] as string[], unassigned: 0 };
  }
  const tabs = await chrome.tabs.query({ windowId: self.windowId });
  const current = currentSpace(await readLibrary());
  const saved = pinned(current);
  if (checked.some((url) => !saved.has(url))) throw new Error('A pinned site changed. Review the links again.');
  const missing = new Set(batchLinks(current, tabs, false));
  let count = 0;
  const failed: string[] = [];
  let unassigned = 0;
  for (const url of checked) {
    if (!missing.has(url)) continue;
    try {
      await createWorkspaceTab(space.id, { windowId: self.windowId, url, active: false });
      count++;
    } catch (error) {
      if (error instanceof TabAlreadyOpened) unassigned++;
      else failed.push(url);
    }
  }
  return { count, failed, unassigned };
}

export function SiteBatch({ space, tabs, mode }: { space: Workspace; tabs: chrome.tabs.Tab[]; mode: 'save' | 'open' }) {
  const save = mode === 'save';
  const [review, setReview] = useState<{ space: Workspace; links: string[] }>();
  const [selected, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  if (!review && (save ? tabs.length : space.items.filter((item) => item.kind === 'site').length) < 2) return null;
  const title = save ? 'Save tabs' : 'Open sites';
  const links = review?.links ?? [];
  const limit = save ? links.length : Math.min(links.length, openLimit);
  return (
    <>
      <Button
        size="sm"
        className="ui-control-sm"
        variant="outline"
        onClick={() => {
          setNotice('');
          select([]);
          setReview({ space, links: batchLinks(space, tabs, save) });
        }}
      >
        {title}
      </Button>
      {notice && <small role="status">{notice}</small>}
      {review && (
        <Dialog
          title={title}
          close={() => {
            setReview(undefined);
            select([]);
          }}
          disabled={!selected.length}
          label={(save ? 'Save links' : 'Open tabs') + ' (' + selected.length + ')'}
          save={
            links.length
              ? async () => {
                  setBusy(true);
                  try {
                    const { count, failed, unassigned } = await applyLinks(
                      review.space,
                      links.filter((link) => selected.includes(link)),
                      save,
                    );
                    const warning = unassigned
                      ? 'Some tabs opened without a workspace. Check the browser tab strip.'
                      : '';
                    if (failed.length) {
                      setReview({ ...review, links: failed });
                      select(failed);
                      throw new Error(
                        [warning, 'Some tabs could not open. Only the remaining sites are selected for retry.']
                          .filter(Boolean)
                          .join(' '),
                      );
                    }
                    setNotice(
                      warning ||
                        (count
                          ? (save ? 'Saved ' : 'Opened ') + count + (count === 1 ? ' site' : ' sites')
                          : save
                            ? 'Already saved'
                            : 'Already open'),
                    );
                  } finally {
                    setBusy(false);
                  }
                }
              : undefined
          }
        >
          <p>
            {save ? 'Pin links in ' : 'Open background tabs from '}
            <bdi className="font-semibold">{review.space.name}</bdi>.
          </p>
          {save ? (
            <p>
              Choose public links only. Titles, queries and fragments are omitted. Your tabs stay open. To reopen a set
              together, use Home → Layouts → New layout.
            </p>
          ) : (
            <p>Only unopened links without queries or fragments are listed. Opening a tab contacts that site.</p>
          )}
          {!links.length ? (
            <p>{save ? 'No new web links to save.' : 'No more sites to open together.'}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span role="status">
                  {selected.length} of {links.length} selected
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm"
                  type="button"
                  disabled={busy}
                  onClick={() => select(selected.length ? [] : links.slice(0, limit))}
                >
                  {selected.length ? 'Clear selection' : limit < links.length ? 'Select first ' + limit : 'Select all'}
                </Button>
              </div>
              <div className="source-links">
                {links.map((link) => {
                  const active = selected.includes(link);
                  return (
                    <Label key={link} className="grid min-w-0 gap-2 leading-snug">
                      <Checkbox
                        checked={active}
                        disabled={busy || (!active && selected.length >= limit)}
                        onCheckedChange={(checked) =>
                          select(checked ? [...selected, link] : selected.filter((url) => url !== link))
                        }
                      />
                      <bdi dir="ltr" className="wrap-anywhere">
                        {link}
                      </bdi>
                    </Label>
                  );
                })}
              </div>
              {limit < links.length && <p>Open up to {limit} sites at a time.</p>}
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
