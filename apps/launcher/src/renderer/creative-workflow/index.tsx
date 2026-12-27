import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Check, Copy, FileJson, FolderSearch, FolderTree, Search, Workflow as WorkflowIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { compareFolder, filename, type Inventory, readWorkflow, type Workflow } from './references';
import { workflowText } from './file';
import './workflow.css';

function* relativePaths(files: FileList) {
  for (const file of files) yield file.webkitRelativePath;
}

function CopyPaths({ paths }: { paths: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(paths);
      setState('copied');
    } catch {
      setState('manual');
    }
  }
  return (
    <>
      <Button variant="ghost" size="sm" className="ui-control-sm" type="button" onClick={copy}>
        {state === 'copied' ? <Check /> : <Copy />}
        <span aria-live="polite">{state === 'copied' ? 'Paths copied' : 'Copy paths to check'}</span>
      </Button>
      {state === 'manual' && (
        <label className="workflow-manual">
          Select and copy the paths manually
          <textarea readOnly value={paths} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </>
  );
}

function ModelList({
  references,
  inventory,
  grouped,
}: {
  grouped: boolean;
  references: Workflow['references'];
  inventory: Inventory | undefined;
}) {
  const rows = references.map(({ path, source }) => ({
    path,
    source,
    match: inventory?.exact.get(path),
    alternatives: inventory?.byName.get(filename(path)),
  }));
  const missing = rows.filter((row) => !row.match);
  const paths = missing.map((row) => row.path).join('\n');
  const total = rows.length;
  return (
    <>
      <div className="section-heading">
        <p role="status">
          {grouped ? (
            <strong>
              {!inventory
                ? 'Referenced models'
                : missing.length
                  ? missing.length + ' to check'
                  : 'All listed paths found'}
            </strong>
          ) : inventory ? (
            <>
              <strong>
                {total - missing.length} of {total} found
              </strong>{' '}
              in <bdi>{inventory.name}</bdi>
            </>
          ) : (
            <strong>
              {total} model {total === 1 ? 'reference' : 'references'}
            </strong>
          )}
        </p>
        {inventory && paths && <CopyPaths key={paths} paths={paths} />}
      </div>
      <ul>
        {rows
          .sort((a, b) => Number(!!a.match) - Number(!!b.match))
          .map(({ path, source, match, alternatives }) => {
            const Icon = match ? Check : !inventory ? FileJson : alternatives ? FolderTree : Search;
            const local = match ?? path;
            const split = local.lastIndexOf('/') + 1;
            const issue = inventory && !match;
            return (
              <li key={path} data-result={issue ? 'check' : match ? 'found' : 'unchecked'}>
                <Icon aria-hidden="true" size={17} />
                <div>
                  <div className="workflow-location">
                    <strong>
                      <bdi>{local.slice(split)}</bdi>
                    </strong>
                    {issue && <span>{alternatives ? 'Different location' : 'Not found here'}</span>}
                    {match && <span className="workflow-found">Found</span>}
                  </div>
                  <div className="workflow-path">
                    {issue && 'Expected in '}
                    <bdi>{local.slice(0, split)}</bdi>
                    {source === 'declared' && ' · Declared in workflow'}
                  </div>
                  {issue &&
                    alternatives?.map((other) => (
                      <p key={other}>
                        Same name at <bdi>{other}</bdi>
                      </p>
                    ))}
                </div>
              </li>
            );
          })}
      </ul>
    </>
  );
}

type Inspection = Workflow & { file: string; error?: string };

async function inspectFile(file: File): Promise<Inspection> {
  try {
    const content = await workflowText(file);
    return { file: file.name, ...readWorkflow(content) };
  } catch (reason) {
    return {
      file: file.name,
      references: [],
      incomplete: false,
      error: reason instanceof Error ? reason.message : 'Could not read this workflow.',
    };
  }
}

function choiceSummary(item: Inspection, inventory: Inventory | undefined) {
  if (item.error) return 'Unreadable workflow';
  const count = item.references.length;
  if (!count) return 'No known models';
  if (!inventory) return count === 1 ? '1 reference' : count + ' references';
  return item.references.filter(({ path }) => inventory.exact.has(path)).length + ' of ' + count + ' found';
}

export function WorkflowInspector() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="ghost" size="sm" className="ui-control-sm" />}>
        <WorkflowIcon />
        ComfyUI workflows
      </DialogTrigger>
      <DialogContent className="library-dialog workflow-dialog">
        <InspectionPanel />
      </DialogContent>
    </Dialog>
  );
}

function InspectionPanel() {
  const workflow = useRef<HTMLInputElement>(null);
  const directory = useRef<HTMLInputElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const readId = useRef(0);
  useEffect(
    () => () => {
      // Stop reading the remaining files when the inspector closes.
      ++readId.current;
    },
    [],
  );
  const [items, setItems] = useState<Inspection[]>([]);
  const [chosen, choose] = useState(0);
  const [inventory, setInventory] = useState<Inventory>();
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const result = items[chosen];
  const many = items.length > 1;
  const canCompare = items.some((item) => item.references.length > 0);

  function reset() {
    ++readId.current;
    setItems([]);
    choose(0);
    setInventory(undefined);
    setError('');
    setReading(false);
  }

  async function inspect(files: File[]) {
    if (files.length > 12) {
      setError('Choose up to 12 workflows together.');
      return;
    }
    reset();
    const id = readId.current;
    setReading(true);
    const next: Inspection[] = [];
    // Read sequentially to release each image buffer before opening the next.
    for (const file of files) {
      next.push(await inspectFile(file));
      if (id !== readId.current) return;
    }
    setItems(next);
    choose(
      Math.max(
        0,
        next.findIndex((item) => item.references.length > 0),
      ),
    );
    setReading(false);
  }

  function compare(files: FileList) {
    setError('');
    try {
      setInventory(
        compareFolder(
          items.flatMap((item) => item.references),
          relativePaths(files),
        ),
      );
    } catch {
      setInventory(undefined);
      setError('No files to compare. Choose the models folder containing your model subfolders.');
    }
  }

  return (
    <div className="workflow-inspector">
      <div className="section-heading">
        <DialogTitle>ComfyUI workflows</DialogTitle>
        <div className="actions">
          <Button
            type="button"
            className="ui-control"
            ref={open}
            variant="outline"
            onClick={() => workflow.current?.click()}
          >
            <FileJson />
            {result ? 'Change files' : 'Choose files'}
          </Button>
          {(result || reading) && (
            <Button
              type="button"
              className="ui-control"
              variant="ghost"
              onClick={() => {
                reset();
                open.current?.focus();
              }}
            >
              {reading ? 'Cancel' : 'Clear'}
            </Button>
          )}
        </div>
      </div>
      <input
        hidden
        type="file"
        multiple
        ref={workflow}
        accept=".json,.png,application/json,image/png"
        aria-label="Workflow JSON or PNG"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length) void inspect(files);
        }}
      />
      {!result && (
        <p className="muted" role="status">
          {reading
            ? 'Reading workflows…'
            : 'Compare the models used by up to 12 ComfyUI JSON or PNG files. Files stay on this device.'}
        </p>
      )}
      {result && (
        <div className="workflow-compare">
          <div>
            {!many ? (
              <h3>
                <bdi>{result.file}</bdi>
              </h3>
            ) : (
              inventory && (
                <h3>
                  Compared with <bdi>{inventory.name}</bdi>
                </h3>
              )
            )}
            {canCompare && (
              <p className="muted">
                {inventory ? (
                  'Select the folder again after changing files.'
                ) : (
                  <>
                    Select your <strong>models</strong> folder to compare file paths on this device.
                  </>
                )}
              </p>
            )}
          </div>
          {canCompare && (
            <Button type="button" className="ui-control" onClick={() => directory.current?.click()}>
              <FolderSearch />
              {inventory ? 'Choose folder' : 'Compare folder'}
            </Button>
          )}
          <input
            hidden
            type="file"
            ref={directory}
            multiple
            webkitdirectory=""
            aria-label="Models folder"
            onChange={(event) => {
              const files = event.currentTarget.files;
              if (files) compare(files);
              event.currentTarget.value = '';
            }}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {many && (
        <div className="workflow-choices" role="group" aria-label="Selected workflows">
          {items.map((item, i) => (
            <Button variant="ghost" type="button" key={i} aria-pressed={chosen === i} onClick={() => choose(i)}>
              <bdi>
                {items.some((it, j) => j !== i && it.file === item.file) ? i + 1 + '. ' : ''}
                {item.file}
              </bdi>
              <span>{choiceSummary(item, inventory)}</span>
            </Button>
          ))}
        </div>
      )}
      {result && (
        <div
          className="workflow-details"
          key={chosen}
          aria-label={many ? result.file : undefined}
          role={many ? 'group' : undefined}
        >
          {result.error ? (
            <p role="alert">{result.error}</p>
          ) : result.references.length ? (
            <ModelList grouped={many} references={result.references} inventory={inventory} />
          ) : (
            <p role="status">No model files identified. Check custom nodes and linked inputs in ComfyUI.</p>
          )}
          {result.incomplete && !!result.references.length && (
            <p role="status">Some loader inputs could not be resolved. Check their values in ComfyUI.</p>
          )}
          {!!result.references.length && (
            <p className="muted">Check custom nodes, extra model folders and compatibility in ComfyUI.</p>
          )}
        </div>
      )}
    </div>
  );
}
