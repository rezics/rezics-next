// Run with the trusted local Library host in an interactive terminal.
import { resolve } from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';

export default async function visit(host) {
  if (!stdin.isTTY) throw new Error('Run this example in a terminal to review the folder and plan.');
  const terminal = createInterface({ input: stdin, output: stdout });
  const scope = 'local';
  async function command(name, argument) {
    const { value, partial } = await host.automate({ command: 'library-' + name, argument });
    if (partial) throw new Error(JSON.stringify(value));
    return value;
  }
  try {
    const selected = (await terminal.question('Which folder should Library look up? ')).trim();
    if (!selected) return;
    const location = { kind: 'folder', path: resolve(selected) };
    let cursor;
    let incomplete = false;
    do {
      const page = await command('identify', { scope, location, ...(cursor && { cursor }) });
      for (const ref of page.items) {
        const { item, link } = await command('read', { ref });
        console.log(JSON.stringify({ name: item.name, link }));
      }
      incomplete ||= page.incomplete;
      cursor = page.next;
    } while (cursor);
    if (incomplete) throw new Error('Some matches could not be checked. Retry before creating a project.');

    const name = (await terminal.question('Enter a new local project name, or press Enter to finish. ')).trim();
    if (!name) return;
    const {
      ids: [id, targetId, commandId],
    } = await command('ids', { count: 3 });
    const change = {
      scope,
      id,
      expectedRevision: 0,
      commandId,
      draft: { kind: 'project', name, targets: [{ id: targetId, kind: 'folder', name: 'Workspace' }] },
    };
    console.log(JSON.stringify(change, null, 2));
    if ((await terminal.question('Type save to create this definition. ')) !== 'save') return;
    const { revision } = await command('write', change);
    const ref = { scope, resourceId: id, targetId, revision };
    console.log((await command('read', { ref })).link);
    const plan = await command('plan', { edits: [{ action: 'bind', ref, location }] });
    console.log(JSON.stringify(plan, null, 2));
    if ((await terminal.question('Type bind to associate this folder. ')) !== 'bind') return;
    const { planId } = plan;
    try {
      await command('apply', { planId });
    } finally {
      console.log(JSON.stringify((await host.automate({ command: 'library-inspect', argument: { planId } })).value));
    }
    console.log(JSON.stringify(await command('resolve', { ref }), null, 2));
  } finally {
    terminal.close();
  }
}
