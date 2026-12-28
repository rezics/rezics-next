import { fromMarkdownWithTasks, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits as limits } from '../studio/hosted-import-archive';
import { admitMemoBody } from './memo-import-text';

// Run only after the ordinary Markdown admission. The second projection can
// split one mixed list into several blocks. Check its own final size too.
export function memoTasks(markdown: string) {
  if (!/\[[xX \t]\]/u.test(markdown)) return;
  const result = fromMarkdownWithTasks(markdown, 'text');
  if (!result.total && !result.orderedMarkers) return;
  let nodes = 0;
  function count(node: DocumentNode) {
    nodes += 1 + (node.marks?.length ?? 0);
    node.content?.forEach(count);
  }
  count(result.body.doc);
  if (nodes > limits.documentNodes) throw new RangeError();
  admitMemoBody(result.body, 0);
  return result;
}

// documentText does not carry completion or nesting. A path also distinguishes
// which of two identical paragraphs was checked. Ignore unit IDs on a new copy.
export function taskLayout(body: DocumentSnapshot) {
  const tasks: string[] = [];
  function visit(node: DocumentNode, path: string) {
    if (node.type === 'taskItem') tasks.push(path + (node.attrs?.checked ? '+' : '-'));
    node.content?.forEach((child, index) => visit(child, path + '/' + index));
  }
  visit(body.doc, '');
  return tasks.join(',');
}
