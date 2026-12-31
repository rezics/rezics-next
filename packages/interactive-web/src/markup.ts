import { defaultTreeAdapter as tree, ErrorCodes, html, parse, type DefaultTreeAdapterTypes as Nodes } from 'parse5';
import { InteractiveWebError } from './contract.ts';
import { unsupported, type Assets, type Location } from './assets.ts';
import { styles } from './styles.ts';

export type Element = Nodes.Element;

const forbidden = new Set([
  'applet',
  'base',
  'embed',
  'form',
  'frame',
  'frameset',
  'iframe',
  'object',
  'portal',
  'fencedframe',
  'foreignobject',
  'plaintext',
]);
const forbiddenAttributes = new Set([
  'action',
  'formaction',
  'http-equiv',
  'srcdoc',
  'srcset',
  'imagesrcset',
  'manifest',
  'ping',
  'archive',
  'attributionsrc',
  'nonce',
  'integrity',
]);

const svgPaint = new Set([
  'fill',
  'stroke',
  'filter',
  'clip-path',
  'color-profile',
  'cursor',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
]);

function limit(): never {
  throw new InteractiveWebError('limit_exceeded', 'index.html', 'Reduce HTML nesting, markup or attributes.');
}

export function documentTree(source: string) {
  let nodes = 0,
    depth = 0;
  const document = parse<Nodes.DefaultTreeAdapterMap>(source, {
    sourceCodeLocationInfo: true,
    treeAdapter: {
      ...tree,
      createElement(tagName, namespaceURI, attributes) {
        if (++nodes > 32768 || attributes.length > 128) limit();
        return tree.createElement(tagName, namespaceURI, attributes);
      },
      createCommentNode(data) {
        if (++nodes > 32768) limit();
        return tree.createCommentNode(data);
      },
      onItemPush() {
        if (++depth > 128) limit();
      },
      onItemPop() {
        depth--;
      },
    },
    onParseError(error) {
      if (error.code !== ErrorCodes.missingDoctype) {
        throw new InteractiveWebError(
          'invalid_source',
          'index.html',
          'Check HTML (' + error.code + ').',
          error.startLine,
          error.startCol,
        );
      }
    },
  });
  const elements: Element[] = [];
  function add(node: Nodes.ParentNode, depth: number) {
    if (depth > 128) limit();
    for (const child of node.childNodes) {
      if (!tree.isElementNode(child)) continue;
      elements.push(child);
      const template = child.tagName === 'template' && child.namespaceURI === html.NS.HTML;
      add(template ? tree.getTemplateContent(child as Nodes.Template) : child, depth + 1);
    }
  }
  add(document, 0);
  const head = elements.find((e) => e.tagName === 'head');
  const body = elements.find((e) => e.tagName === 'body');
  if (!head || !body)
    throw new InteractiveWebError('invalid_entry', 'index.html', 'Provide a valid HTML document or fragment.');
  return { document, elements, head, body };
}

export function element(tag: string, attributes: Record<string, string> = {}) {
  return tree.createElement(
    tag,
    html.NS.HTML,
    Object.entries(attributes).map(([name, value]) => ({ name, value })),
  );
}

export function attribute(node: Element, name: string) {
  return node.attrs.find((item) => item.name === name)?.value;
}

export function location(node: Element): Location {
  const source = node.sourceCodeLocation;
  return source ? { path: 'index.html', line: source.startLine, column: source.startCol } : { path: 'index.html' };
}

function media(node: Element, name: string) {
  if (name === 'poster' || name === 'background') return ['image/'];
  if (name === 'href' && node.namespaceURI === html.NS.SVG && node.tagName === 'image') return ['image/'];
  if (name !== 'src') return;
  switch (node.tagName) {
    case 'input':
    case 'img':
      return ['image/'];
    case 'audio':
      return ['audio/'];
    case 'video':
      return ['video/'];
    case 'track':
      return ['text/vtt'];
    case 'source': {
      const parent = node.parentNode;
      if (parent && tree.isElementNode(parent)) {
        if (parent.tagName === 'audio') return ['audio/'];
        if (parent.tagName === 'video') return ['video/'];
      }
    }
  }
}

/** Restrict declared resources to the offline profile. The renderer enforces isolation at execution. */
export function prepare(assets: Assets, node: Element, styleBlocks: Set<string>) {
  const at = location(node);
  const tag = node.tagName.toLowerCase();
  if (forbidden.has(tag) || (node.namespaceURI !== html.NS.HTML && ['script', 'style', 'link'].includes(tag))) {
    unsupported(at, 'Remove the unsupported ' + node.tagName + ' element.');
  }
  for (const attr of node.attrs) {
    const name = attr.name.toLowerCase();
    if (name.startsWith('on') || forbiddenAttributes.has(name)) {
      unsupported(at, 'Remove the ' + attr.name + ' attribute. Register events in JavaScript.');
    }
    if (name === 'style') {
      attr.value = styles(assets, attr.value.replace(/\r\n?/g, '\n'), at);
      styleBlocks.add(attr.value);
    } else if (node.namespaceURI === html.NS.SVG && svgPaint.has(name)) {
      attr.value = styles(assets, attr.value, at);
    } else if (name === 'src' || name === 'href' || name === 'poster' || name === 'background') {
      if ((name === 'src' && tag === 'script') || (name === 'href' && tag === 'link')) continue;
      if (name === 'href' && attr.value.startsWith('#')) continue;
      const types = media(node, name);
      if (!types) unsupported(at, 'Use a fragment link or a local asset for ' + attr.name + '.');
      attr.value = assets.dataURL(at, attr.value, types);
    }
  }
}
