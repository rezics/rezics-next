import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useState } from 'react';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import { Dialog, field } from './common';
import { removeWorkflow, saveWorkflow, type Workflow, type Workspace } from './library';

export function Workflows({
  space,
  questions,
  load,
  busy,
}: {
  space: Workspace;
  questions: string[];
  load: (questions: string[]) => void;
  busy: boolean;
}) {
  const [editing, edit] = useState<Workflow | 'new'>();
  const close = () => edit(undefined);
  return (
    <>
      <div className="actions workflows">
        {space.workflows?.map((workflow) => (
          <div className="workflow" key={workflow.id}>
            <Button
              variant="outline"
              className="ui-control"
              disabled={busy}
              onClick={() => load([...workflow.questions])}
            >
              <bdi>{workflow.name}</bdi>
              <small>{workflow.questions.length}</small>
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              aria-label={'Remove ' + workflow.name}
              disabled={busy}
              onClick={() => edit(workflow)}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          className="ui-control"
          disabled={busy || questions.some((q) => !q.trim())}
          onClick={() => edit('new')}
        >
          <BookmarkPlus />
          Save workflow
        </Button>
      </div>
      {editing === 'new' && (
        <Dialog
          title="Save questions"
          close={close}
          label="Save to workspace"
          save={(data) => saveWorkflow(space.id, field(data, 'name'), questions)}
        >
          <Label className="grid min-w-0 gap-2 leading-snug">
            Name
            <Input name="name" required maxLength={80} autoComplete="off" />
          </Label>
          <p>
            These questions and their name will be stored as plain text in <bdi>{space.name}</bdi> on this device. Leave
            out private details. Page selections, excerpts and answers are discarded when you leave Agents.
          </p>
          <ol>
            {questions.map((q, i) => (
              <li key={i}>
                <bdi>{q}</bdi>
              </li>
            ))}
          </ol>
        </Dialog>
      )}
      {editing && editing !== 'new' && (
        <Dialog
          title="Remove workflow?"
          close={close}
          label="Remove"
          danger
          save={() => removeWorkflow(space.id, editing.id)}
        >
          <p>
            Remove <bdi>{editing.name}</bdi> from <bdi>{space.name}</bdi>? Questions already open for editing stay in
            place.
          </p>
        </Dialog>
      )}
    </>
  );
}
