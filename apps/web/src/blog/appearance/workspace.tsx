import { useState } from 'react';
import { Value } from 'typebox/value';
import { Eye, SlidersHorizontal, Undo2 } from 'lucide-react';
import { parseBlogTheme, type BlogThemeSettings, type PublisherPage } from '@rezics/blog';
import type { BlogClient } from '@rezics/client/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { Composition } from './composition';
import { ThemePreview } from './preview';
import { StyleFields, ThemeChanges } from './style-fields';
import { Transfer } from './transfer';

export type BlogAppearanceProps = {
  page: PublisherPage;
  client: BlogClient;
  disabled?: boolean;
  onSave: (theme: BlogThemeSettings) => Promise<void>;
};

function prepare({ name, links, ...fields }: BlogThemeSettings) {
  try {
    return parseBlogTheme({
      ...fields,
      ...(name?.trim() && { name: name.trim() }),
      links: links.map(({ label, href }) => ({ label: label.trim(), href })),
    });
  } catch {
    return null;
  }
}

type Draft = {
  base: BlogThemeSettings;
  fields: BlogThemeSettings;
  preview: BlogThemeSettings;
  valid: boolean;
};

function Designer({ page, client, onSave, disabled }: BlogAppearanceProps) {
  const [draft, setDraft] = useState<Draft>();
  const [previous, setPrevious] = useState<BlogThemeSettings>();
  const [busy, setBusy] = useState<'save' | 'import'>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const theme = draft?.fields ?? page.theme;
  const valid = draft?.valid ?? true;
  const preview = draft?.preview ?? page.theme;
  const dirty = !!draft && (!valid || !Value.Equal(preview, page.theme));
  const conflict = dirty && !busy && !Value.Equal(draft.base, page.theme);
  const locked = !!busy || !!disabled;

  function reset() {
    setDraft(undefined);
    setPrevious(undefined);
    setError('');
    setSaved(false);
  }
  const { requestDiscard } = useAuthoringDeparture(dirty, busy === 'save', page.id, reset, undefined, undefined, {
    title: m.blog_appearance_leave(),
    unsaved: m.blog_appearance_unsaved(),
    pending: m.blog_appearance_pending(),
  });

  function change(fields: BlogThemeSettings, replace = false) {
    const parsed = prepare(fields);
    setPrevious(replace && !Value.Equal(fields, theme) ? theme : undefined);
    setError('');
    setSaved(false);
    setDraft({
      base: dirty ? draft.base : page.theme,
      fields,
      valid: !!parsed,
      preview: parsed ?? preview,
    });
  }

  async function apply() {
    if (!dirty || !valid || locked) return;
    setBusy('save');
    setError('');
    try {
      await onSave(preview);
      reset();
      setSaved(true);
    } catch {
      // The desk presents the write failure. Keep the draft available for retry or export.
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section className="@container/appearance min-w-0 space-y-4">
      <div className="top-[var(--shell-header-height,0px)] z-10 flex min-w-0 flex-wrap items-center gap-2 bg-background py-1 [@media(min-height:32rem)]:sticky">
        <h2
          className={
            'me-auto text-lg font-semibold tracking-tight ' + (dirty || previous ? '@max-lg/appearance:sr-only' : '')
          }
        >
          {m.blog_appearance_title()}
        </h2>
        <Button
          type="button"
          variant="outline"
          className="me-auto @3xl/appearance:hidden"
          onClick={() => setShowPreview(!showPreview)}
        >
          {showPreview ? <SlidersHorizontal aria-hidden /> : <Eye aria-hidden />}
          {showPreview ? m.blog_appearance_edit() : m.blog_appearance_preview()}
        </Button>
        {previous && (
          <Button
            type="button"
            variant="ghost"
            className="ui-touch-target px-2"
            disabled={locked}
            title={m.editor_undo()}
            onClick={() => change(previous)}
          >
            <Undo2 aria-hidden />
            <span className="@max-lg/appearance:sr-only">{m.editor_undo()}</span>
          </Button>
        )}
        {dirty && (
          <Button type="button" variant="ghost" disabled={locked} onClick={() => requestDiscard(reset)}>
            {m.blog_appearance_revert()}
          </Button>
        )}
        <Button type="button" disabled={locked || !dirty || !valid} onClick={() => void apply()}>
          {busy === 'save' ? m.blog_appearance_saving() : m.blog_appearance_apply()}
        </Button>
      </div>
      {conflict && (
        <div className="grid min-w-0 gap-3">
          <p role="status" className="text-sm">
            {m.blog_appearance_conflict()}
          </p>
          <ThemeChanges current={page.theme} draft={theme} />
        </div>
      )}
      {saved && (
        <p role="status" className="text-sm">
          {m.blog_appearance_saved()}
        </p>
      )}
      {!valid && (
        <p role="status" className="text-sm text-destructive">
          {m.blog_appearance_invalid()}
        </p>
      )}
      <div className="grid min-w-0 items-start gap-6 @3xl/appearance:grid-cols-[21rem_minmax(0,1fr)]">
        <fieldset
          disabled={locked}
          className={'min-w-0 space-y-4 ' + (showPreview ? 'hidden @3xl/appearance:block' : '')}
        >
          <StyleFields theme={theme} change={change} />
          <Transfer
            theme={valid ? preview : null}
            open={(value) => change(value, true)}
            loading={(pending) => {
              if (pending) setSaved(false);
              setBusy(pending ? 'import' : undefined);
            }}
            error={setError}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Composition theme={theme} change={change} />
        </fieldset>
        <div
          className={
            'min-w-0 @3xl/appearance:sticky @3xl/appearance:top-[calc(var(--shell-header-height,0px)+4rem)] ' +
            (showPreview ? '' : 'hidden @3xl/appearance:block')
          }
        >
          <ThemePreview client={client} page={{ ...page, theme: preview }} />
        </div>
      </div>
    </section>
  );
}

export function BlogAppearance(props: BlogAppearanceProps) {
  return (
    <AuthoringDepartureBoundary>
      <Designer key={props.page.id} {...props} />
    </AuthoringDepartureBoundary>
  );
}
