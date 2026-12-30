import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { useEffect, useState } from 'react';
import { builtins, readTemplate, type ClipTemplate } from '@rezics/web-clipper';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { MousePointer2, Trash2 } from 'lucide-react';
import { useConversations } from '../conversation-services';
import { useCapture } from './services';

const blank: ClipTemplate = { version: 1, name: '', host: '', title: '', author: '', body: '' };
const prefix = 'clip-template:';
const examples = Object.fromEntries(builtins.map((template, index) => ['builtin-' + index, template]));

export function Templates({ tabId, preview }: { tabId?: number; preview: (value: ClipTemplate) => Promise<void> }) {
  const { download } = useConversations();
  const { pickField, listTemplates, saveTemplate, removeTemplate, selectTemplate } = useCapture();
  const [saved, setSaved] = useState<Record<string, ClipTemplate>>({});
  const [selected, select] = useState('');
  const [value, set] = useState<ClipTemplate>(blank);
  const [status, report] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, ask] = useState(false);
  const templates = { ...examples, ...saved };
  const editable = selected.startsWith(prefix);

  useEffect(() => {
    let active = true;
    void listTemplates()
      .then((items) => {
        const templates: Record<string, ClipTemplate> = {};
        for (const [key, value] of Object.entries(items))
          if (key.startsWith(prefix)) {
            try {
              templates[key] = readTemplate(value);
            } catch {
              if (active) report('Some saved templates could not be read.');
            }
          }
        if (active) setSaved(templates);
      })
      .catch(() => {
        if (active) report('Local templates unavailable. You can import a file instead.');
      });
    return () => {
      active = false;
    };
  }, [listTemplates]);

  async function run(action: () => Promise<void>) {
    report('');
    setBusy(true);
    ask(false);
    try {
      await action();
    } catch (error) {
      report(error instanceof Error ? error.message : 'Could not complete this action. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const template = readTemplate(value);
    const key = editable ? selected : prefix + crypto.randomUUID();
    await saveTemplate(key, template);
    setSaved({ ...saved, [key]: template });
    select(key);
    set(template);
    report('Template saved on this device.');
  }

  async function remove() {
    await removeTemplate(selected);
    const next = { ...saved };
    delete next[selected];
    setSaved(next);
    select('');
    set(blank);
    report('Template deleted.');
  }

  async function importFile(file: File) {
    if (file.size > 16_384) throw Error('Choose a template file up to 16 KB.');
    let input: unknown;
    try {
      input = JSON.parse(await file.text());
    } catch {
      throw Error('Choose a valid JSON template file.');
    }
    set(readTemplate(input));
    select('');
    report('Imported for review. Preview on the matching site or save a copy.');
  }

  async function pick(field: 'body' | 'title' | 'author') {
    report('Click the outlined element on the page. Press Escape to cancel.');
    const result = await pickField(tabId);
    if (value.host && value.host !== result.host) throw Error('This template belongs to a different host.');
    set({ ...value, host: result.host, [field]: result.selector });
    report('Selector ready. Preview the result before saving.');
  }
  return (
    <div className="stack">
      <ChoiceField
        label="Site template"
        value={selected}
        disabled={busy}
        items={[
          { value: '', label: 'New template' },
          ...Object.entries(templates).map(([value, item]) => ({ value, label: item.name + ' · ' + item.host })),
        ]}
        onValueChange={(key) => {
          select(key);
          set(templates[key] ?? blank);
          report('');
          ask(false);
        }}
      />
      <fieldset className="stack" disabled={busy}>
        <label className="field">
          Name
          <Input
            value={value.name}
            maxLength={64}
            placeholder="Reading notes"
            onChange={(e) => set({ ...value, name: e.currentTarget.value })}
          />
        </label>
        <label className="field">
          Exact hostname
          <Input
            value={value.host}
            maxLength={253}
            placeholder="en.wikipedia.org"
            onChange={(e) => set({ ...value, host: e.currentTarget.value })}
          />
        </label>
        <p className="clip-subtle">
          Pick a visible element on the page or enter its CSS selector. Each selector must match one element.
        </p>
        {(['body', 'title', 'author'] as const).map((field) => (
          <div className="stack gap-1" key={field}>
            <label htmlFor={'clip-' + field}>
              {field === 'body' ? 'Body' : field === 'title' ? 'Title (optional)' : 'Author (optional)'}
            </label>
            <div className="flex items-center gap-2">
              <Input
                id={'clip-' + field}
                placeholder={field === 'body' ? 'article' : 'Use page metadata'}
                maxLength={512}
                value={value[field]}
                onChange={(e) => set({ ...value, [field]: e.currentTarget.value })}
              />
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                aria-label={'Pick ' + field}
                onClick={() => void run(() => pick(field))}
              >
                <MousePointer2 aria-hidden />
                Pick
              </Button>
            </div>
          </div>
        ))}
        <div className="row">
          <Button className="ui-control" onClick={() => void run(() => preview(readTemplate(value)))}>
            Preview clip
          </Button>
          <Button className="ui-control" variant="outline" onClick={() => void run(save)}>
            {editable ? 'Update' : 'Save template'}
          </Button>
        </div>
        <DisclosureSection label="Import, export and manage">
          <div className="stack">
            <label className="field">
              Import template JSON
              <Input
                type="file"
                accept=".json,application/json"
                onClick={(e) => {
                  const file = selectTemplate();
                  if (!file) return;
                  e.preventDefault();
                  void run(() => importFile(file));
                }}
                onChange={(e) => {
                  const file = selectTemplate(e.currentTarget.files?.[0]);
                  e.currentTarget.value = '';
                  if (file) void run(() => importFile(file));
                }}
              />
            </label>
            <div className="row">
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                onClick={() =>
                  void run(async () => {
                    download(
                      'site-template.json',
                      new Blob([JSON.stringify(readTemplate(value), null, 2)], { type: 'application/json' }),
                    );
                  })
                }
              >
                Export JSON
              </Button>
              {editable && (
                <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => select('')}>
                  Make a copy
                </Button>
              )}
              {editable && (
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="destructive"
                  onClick={() => (confirm ? void run(remove) : ask(true))}
                >
                  <Trash2 aria-hidden />
                  {confirm ? 'Confirm delete' : 'Delete'}
                </Button>
              )}
            </div>
          </div>
        </DisclosureSection>
      </fieldset>
      {status && <p role="status">{status}</p>}
    </div>
  );
}
