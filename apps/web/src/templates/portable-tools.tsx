import type { TemplateDefinition, TemplateProblem } from '@rezics/document/templates';
import { isTemplateDefinition, templateKind, templateProblem } from '@rezics/document/templates';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImportFileField } from '../features/import-review/file-field';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { TemplateFill } from './insert-fill';
import { previewTemplate } from './api';
import { kindNames } from './common';
import { parseDefinitionJson, templatePrompt } from './portable';
import { actionClass, templateFailure, useTemplateVisit } from './visit';

export function problemMessage(problem: TemplateProblem) {
  const descriptions = {
    size: m.tpl_gallery_large(),
    body: m.tpl_gallery_invalid(),
    field: m.tpl_gallery_invalid_field(),
    duplicate: m.tpl_gallery_duplicate(),
    missing: m.tpl_gallery_missing_field(),
    unused: m.tpl_gallery_unused(),
    position: m.tpl_gallery_position(),
    media: m.tpl_gallery_media(),
    link: m.tpl_gallery_link(),
  };
  return [descriptions[problem.code], problem.key].filter(Boolean).join(' · ');
}

function RemoteCheck({ definition }: { definition: TemplateDefinition }) {
  const visit = useTemplateVisit();
  const [status, show] = useState('');
  const [pending, set] = useState(false);
  const ref = useRef<AbortController | null>(null);
  useEffect(() => {
    show('');
    set(false);
    return () => {
      ref.current?.abort();
      ref.current = null;
    };
  }, [definition]);
  async function check() {
    if (ref.current || !visit.current()) return;
    const task = new AbortController();
    ref.current = task;
    set(true);
    show('');
    const current = () => ref.current === task && visit.current();
    try {
      const { kind } = await previewTemplate(definition, undefined, task.signal);
      if (current()) show(m.tpl_gallery_valid() + ' · ' + kindNames()[kind]);
    } catch (error) {
      if (current()) show(templateFailure(error));
    } finally {
      if (ref.current === task) {
        ref.current = null;
        set(false);
      }
    }
  }
  if (!visit.capabilities.kinds.includes(templateKind(definition)))
    return <p role="status">{m.tpl_gallery_disabled()}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button type="button" variant="outline" disabled={pending} className={actionClass} onClick={() => void check()}>
        {m.tpl_gallery_validate()}
      </Button>
      {pending || status ? <span role="status">{pending ? m.candidate_loading() : status}</span> : null}
    </div>
  );
}

function ImportDefinition({ apply }: { apply: (definition: TemplateDefinition) => void }) {
  const [source, edit] = useState('');
  const [loading, load] = useState(false);
  const [failed, fail] = useState(false);
  const request = useRef(0);
  const visit = useTemplateVisit();
  const value = useMemo(() => parseDefinitionJson(source), [source]);
  const problem = useMemo(() => templateProblem(value), [value]);
  const [review, show] = useState(false);
  function replace(input: string) {
    request.current++;
    load(false);
    fail(false);
    show(false);
    edit(input);
  }
  return (
    <div className="grid min-w-0 gap-3 border-t pt-4">
      <ImportFileField
        label={m.tpl_gallery_import()}
        accept="application/json,.json"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file) return;
          replace('');
          if (file.size > 1024 * 1024) {
            fail(true);
            return;
          }
          load(true);
          const id = request.current;
          try {
            const text = await file.text();
            if (request.current === id && visit.current()) replace(text);
          } catch {
            if (request.current === id && visit.current()) {
              load(false);
              fail(true);
            }
          }
        }}
      />
      <label className="grid gap-1 text-sm">
        {m.tpl_gallery_paste()}
        <Textarea
          rows={5}
          className="max-h-72 font-mono"
          spellCheck={false}
          value={source}
          maxLength={1024 * 1024}
          onChange={(e) => replace(e.currentTarget.value)}
        />
      </label>
      {loading ? <p role="status">{m.candidate_loading()}</p> : null}
      {failed || (source && problem) ? (
        <p role="alert" className="text-sm text-destructive">
          {failed || !problem ? m.tpl_gallery_invalid() : problemMessage(problem)}
        </p>
      ) : null}
      {source && !problem ? (
        <Button
          type="button"
          className={actionClass + ' justify-self-start'}
          variant="outline"
          aria-expanded={review}
          onClick={() => show(!review)}
        >
          {m.authored_preview_step()}
        </Button>
      ) : null}
      {review && isTemplateDefinition(value) ? (
        <div className="space-y-3 rounded-lg bg-muted/40 p-3">
          <TemplateFill definition={value} onChange={noop} />
          <RemoteCheck definition={value} />
          <Button
            type="button"
            className={actionClass}
            onClick={() => {
              apply(value);
              replace('');
            }}
          >
            {m.tpl_gallery_replace()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function noop() {}

export function PortableTools({
  definition,
  language,
  apply,
  pending = false,
}: {
  definition: TemplateDefinition;
  language: string;
  pending?: boolean;
  apply?: ((next: TemplateDefinition) => void) | undefined;
}) {
  const { capabilities, current } = useTemplateVisit();
  const [request, setRequest] = useState('');
  const [message, say] = useState('');
  const [manual, setManual] = useState('');
  const [opened, open] = useState(false);
  const valid = useMemo(() => opened && isTemplateDefinition(definition), [opened, definition]) && !pending;
  const operation = useRef(0);
  useEffect(() => {
    operation.current++;
    setManual('');
    say('');
  }, [definition, language]);
  function download(schema: boolean) {
    if (!current()) return;
    try {
      const value = schema ? capabilities.schema : definition;
      const blob = new Blob([JSON.stringify(value)], { type: 'application/json' });
      downloadLocalBlob(blob, schema ? 'rezics-template.schema.json' : 'rezics-template.json');
      say('');
    } catch {
      say(m.tpl_gallery_download_failed());
    }
  }
  async function copy() {
    if (!current() || !valid) return;
    const id = ++operation.current;
    const prompt = templatePrompt(capabilities.schema, definition, language, request);
    setManual('');
    say('');
    try {
      await navigator.clipboard.writeText(prompt);
      if (id === operation.current && current()) say(m.tpl_gallery_copied());
    } catch {
      if (id === operation.current && current()) setManual(prompt);
    }
  }
  return (
    <details className="min-w-0 space-y-3" onToggle={(event) => open(event.currentTarget.open)}>
      <NativeDisclosureSummary className="cursor-pointer py-2 font-medium">
        {m.tpl_gallery_ai()}
      </NativeDisclosureSummary>
      {opened ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={!valid}
              onClick={() => download(false)}
            >
              {m.tpl_gallery_export()}
            </Button>
            <Button type="button" variant="outline" className={actionClass} onClick={() => download(true)}>
              {m.tpl_gallery_schema()}
            </Button>
          </div>
          {valid && capabilities.mode === 'active' ? <RemoteCheck definition={definition} /> : null}
          <label className="grid gap-2 text-sm">
            {m.tpl_gallery_request()}
            <Textarea
              value={request}
              maxLength={2000}
              rows={2}
              onChange={(e) => {
                operation.current++;
                setRequest(e.currentTarget.value);
                say('');
                setManual('');
              }}
            />
          </label>
          <p className="text-sm leading-6 text-muted-foreground">{m.tpl_gallery_warning()}</p>
          <Button type="button" className={actionClass} disabled={!valid} onClick={() => void copy()}>
            {m.tpl_gallery_copy()}
          </Button>
          {message ? (
            <p role="status" className="text-sm">
              {message}
            </p>
          ) : null}
          {manual ? (
            <Textarea
              aria-label={m.tpl_gallery_copy()}
              value={manual}
              readOnly
              onFocus={(e) => e.target.select()}
              rows={5}
              className="max-h-64"
            />
          ) : null}
          {apply ? <ImportDefinition apply={apply} /> : null}
        </>
      ) : null}
    </details>
  );
}
