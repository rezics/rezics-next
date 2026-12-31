import { parse as modules } from 'es-module-lexer/js';
import { defaultTreeAdapter as tree, serialize } from 'parse5';
import { type Assets, locations, unsupported, type Location } from './assets.ts';
import {
  base64,
  encoder,
  InteractiveWebError,
  MAX_INTERACTIVE_HASHES,
  MAX_INTERACTIVE_OUTPUT_BYTES,
  sha256,
} from './contract.ts';
import { attribute, documentTree, element, location, prepare, type Element } from './markup.ts';
import { styles } from './styles.ts';

export const editorMode = '{"version":1}';
// This constant is part of the approved document. Hosts accept it as a readiness hint only.
const ready =
  "addEventListener('DOMContentLoaded',()=>parent.postMessage({type:'rezics.interactive.ready',visit:window.name},'*'),{once:true})";

function textOf(node: Element) {
  return node.childNodes.map((child) => (tree.isTextNode(child) ? child.value : '')).join('');
}

function contentLocation(node: Element): Location {
  const start = node.sourceCodeLocation?.startTag;
  return start ? { path: 'index.html', line: start.endLine, column: start.endCol } : location(node);
}

function setText(node: Element, text: string) {
  node.childNodes = [];
  tree.insertText(node, text);
}

function inlinedStyle(assets: Assets, node: Element) {
  let at = node.tagName === 'link' ? location(node) : contentLocation(node),
    source = textOf(node);
  if (node.tagName === 'link') {
    const href = attribute(node, 'href');
    if (!href || attribute(node, 'rel')?.toLowerCase() !== 'stylesheet') {
      unsupported(at, 'Use a local stylesheet link.');
    }
    const file = assets.code(at, href, 'text/css');
    at = { path: file.path };
    source = file.text;
    node.tagName = node.nodeName = 'style';
    node.attrs = node.attrs.filter((a) => !['href', 'rel', 'crossorigin', 'as'].includes(a.name));
  }
  // Raw-text elements end at an HTML closing tag even inside a CSS string.
  const content = styles(assets, source, at).replace(/<(?=\/style)/gi, '\\3c ');
  setText(node, content);
  return content;
}

function prepareScript(assets: Assets, node: Element, deferred: Element[]) {
  const src = attribute(node, 'src'),
    type = attribute(node, 'type')?.trim().toLowerCase() ?? '';
  const json = type === 'application/json';
  let at = src === undefined ? contentLocation(node) : location(node);
  if (!json && !['', 'text/javascript', 'application/javascript', 'module'].includes(type)) {
    unsupported(at, 'Use built JavaScript or an application/json block.');
  }
  let text = textOf(node);
  if (src !== undefined) {
    if (text.trim()) unsupported(at, 'Use either a script file or inline JavaScript.');
    const file = assets.code(at, src, json ? 'application/json' : 'text/javascript');
    at = { path: file.path };
    text = file.text;
    // Classic inline scripts ignore defer. Keep the post-parse order by moving them together.
    if (!json && type !== 'module' && attribute(node, 'defer') !== undefined) {
      let parent = node.parentNode;
      while (parent && tree.isElementNode(parent)) parent = parent.parentNode;
      if (parent?.nodeName === '#document-fragment') unsupported(at, 'Keep deferred scripts outside HTML templates.');
      tree.detachNode(node);
      deferred.push(node);
    }
    node.attrs = node.attrs.filter((a) => !['src', 'defer', 'async', 'crossorigin', 'charset'].includes(a.name));
  }
  if (json) {
    if (text.length > 1024 * 1024 || encoder.encode(text).length > 1024 * 1024)
      throw new InteractiveWebError('limit_exceeded', at.path, 'Use at most 1 MiB of JSON.');
    try {
      JSON.parse(text);
    } catch {
      throw new InteractiveWebError('invalid_source', at.path, 'Provide valid JSON.', at.line, at.column);
    }
    setText(node, text.replaceAll('<', '\\u003c'));
    return;
  }
  try {
    const [imports] = modules(text);
    const dependency = imports.find((item) => item.d !== -2);
    if (dependency)
      unsupported(locations(text, at)(dependency.ss), 'Build an offline JavaScript bundle without module imports.');
  } catch (error) {
    if (error instanceof InteractiveWebError) throw error;
    throw new InteractiveWebError('invalid_source', at.path, 'Check the JavaScript module syntax.', at.line, at.column);
  }
  if (/<!--/i.test(text) && /<script[\s/>]/i.test(text)) {
    unsupported(at, 'Escape HTML comment and script delimiters in JavaScript strings.');
  }
  const content = text.replace(/<(?=\/script)/gi, '<\\');
  setText(node, content);
  return content;
}

async function hashes(texts: Set<string>) {
  const result = [];
  for (const text of texts) result.push(base64(await sha256(encoder.encode(text))));
  return result;
}

function validatePolicy(scripts: Set<string>, styles: Set<string>, at: Location) {
  if (scripts.size + styles.size > MAX_INTERACTIVE_HASHES) {
    throw new InteractiveWebError(
      'limit_exceeded',
      at.path,
      'Consolidate scripts and styles into at most 47 distinct blocks alongside the ready signal.',
      at.line,
      at.column,
    );
  }
}

export async function render(assets: Assets) {
  const html = assets.get('index.html')!.text!;
  const editor = assets.get('rezics-editor.json');
  if (!html.trim() && !(editor && assets.get('editor.js')?.text?.trim())) {
    throw new InteractiveWebError('invalid_entry', 'index.html', 'Provide HTML or a script that builds the page.');
  }
  const { document, elements, head, body } = documentTree(html);
  const notification = element('script');
  setText(notification, ready);
  if (head.childNodes[0]) tree.insertBefore(head, notification, head.childNodes[0]);
  else tree.appendChild(head, notification);
  if (editor) {
    if (editor.text !== editorMode)
      throw new InteractiveWebError('invalid_entry', editor.path, 'Use the supported editor source format.');
    const css = element('link', { rel: 'stylesheet', href: 'editor.css' });
    const js = element('script', { src: 'editor.js', defer: '' });
    tree.appendChild(head, css);
    tree.appendChild(body, js);
    elements.push(css, js);
  }
  const deferred: Element[] = [];
  const scriptBlocks = new Set([ready]),
    styleBlocks = new Set<string>();
  let blocks = 0;
  for (const node of elements) {
    prepare(assets, node, styleBlocks);
    if (['script', 'style', 'link'].includes(node.tagName) && ++blocks > 128) {
      throw new InteractiveWebError('limit_exceeded', 'index.html', 'Use at most 128 script or stylesheet elements.');
    }
    if (node.tagName === 'style' || node.tagName === 'link') styleBlocks.add(inlinedStyle(assets, node));
    if (node.tagName === 'script') {
      const content = prepareScript(assets, node, deferred);
      if (content !== undefined) scriptBlocks.add(content);
    }
    validatePolicy(scriptBlocks, styleBlocks, location(node));
  }
  for (const node of deferred) tree.appendChild(body, node);
  const doctype = document.childNodes.some((node) => tree.isDocumentTypeNode(node)) ? '' : '<!DOCTYPE html>';
  const output = encoder.encode(doctype + serialize(document));
  if (output.length > MAX_INTERACTIVE_OUTPUT_BYTES) {
    throw new InteractiveWebError('limit_exceeded', 'index.html', 'Reduce the runnable document to 16 MiB.');
  }
  return { output, scriptHashes: await hashes(scriptBlocks), styleHashes: await hashes(styleBlocks) };
}
