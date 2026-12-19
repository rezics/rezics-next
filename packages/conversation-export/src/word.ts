import type { DocumentNode } from '@rezics/document';
import { zipSync } from 'fflate';
import { type Presentation, xml } from './presentation.ts';

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const types =
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '</Types>';
const relationships =
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="document" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>';
const mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
const bold = '<w:b/>';
const small = '<w:color w:val="485B67"/><w:sz w:val="19"/>';
const formatting = new Map(
  Object.entries({
    bold,
    code: mono,
    italic: '<w:i/>',
    strike: '<w:strike/>',
    underline: '<w:u w:val="single"/>',
    superscript: '<w:vertAlign w:val="superscript"/>',
    subscript: '<w:vertAlign w:val="subscript"/>',
  }),
);
function run(value: string, style = '') {
  const content = xml(value).replace(/\r\n?|\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
  return '<w:r><w:rPr>' + style + '</w:rPr><w:t xml:space="preserve">' + content + '</w:t></w:r>';
}
function paragraph(content: string, style = '') {
  return '<w:p><w:pPr>' + style + '<w:spacing w:after="140"/></w:pPr>' + content + '</w:p>';
}
function heading(text: string, size: number) {
  return paragraph(run(text, bold + '<w:sz w:val="' + size + '"/>'), '<w:keepNext/>');
}
function inline(node: DocumentNode, emphasis = false): string {
  if (node.type === 'hardBreak') return '<w:r><w:br/></w:r>';
  if (node.type === 'footnoteReference') return run('[' + String(node.attrs?.label) + ']');
  if (node.type === 'ruby')
    return node.content!.map((child) => inline(child, emphasis)).join('') + run(' (' + String(node.attrs?.rt) + ')');
  const marks = node.marks ?? [];
  const style =
    (emphasis && !marks.some((mark) => mark.type === 'bold') ? bold : '') +
    marks.map((mark) => formatting.get(mark.type) ?? '').join('');
  const url = marks.find((mark) => mark.type === 'link')?.attrs?.href;
  return run(node.text ?? '', style) + (url ? run(' (' + String(url) + ')', small) : '');
}

const borders =
  '<w:tblBorders>' +
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((edge) => '<w:' + edge + ' w:val="single" w:sz="4" w:color="C1CED5"/>')
    .join('') +
  '</w:tblBorders>';

function block(node: DocumentNode, prefix = '', depth = 0): string {
  const { type, attrs, content = [] } = node;
  const indent = '<w:ind w:left="' + depth * 320 + '"/>';
  switch (type) {
    case 'codeBlock':
      return (
        (attrs?.language ? paragraph(run(String(attrs.language), small), '<w:keepNext/>') : '') +
        paragraph(
          run(prefix + content.map((child) => child.text ?? '').join(''), mono),
          '<w:shd w:fill="EFF3F5"/>' + indent,
        )
      );
    case 'paragraph':
    case 'heading':
      return paragraph(
        (prefix ? run(prefix) : '') + content.map((child) => inline(child, type === 'heading')).join(''),
        (type === 'heading' ? '<w:keepNext/>' : '') + indent,
      );
    case 'horizontalRule':
      return paragraph(run('—'));
    case 'footnoteDefinition':
      return content.map((child, i) => block(child, i ? '' : '[' + String(attrs?.label) + '] ', depth)).join('');
    case 'blockquote':
      return content.map((child) => block(child, '› ', depth + 1)).join('');
    case 'orderedList':
    case 'bulletList':
    case 'taskList':
      return content
        .map((item, i) => {
          const marker =
            type === 'orderedList'
              ? Number(attrs?.start ?? 1) + i + '. '
              : type === 'taskList'
                ? item.attrs?.checked
                  ? '☑ '
                  : '☐ '
                : '• ';
          return item.content?.map((child, j) => block(child, j ? '' : marker, depth + 1)).join('') ?? '';
        })
        .join('');
    case 'table': {
      const cells = content[0]?.content ?? [];
      const grid = cells.map(() => '<w:gridCol/>').join('');
      return (
        '<w:tbl><w:tblPr><w:tblW w:type="pct" w:w="5000"/>' +
        borders +
        '</w:tblPr><w:tblGrid>' +
        grid +
        '</w:tblGrid>' +
        content.map((row) => block(row)).join('') +
        '</w:tbl>'
      );
    }
    case 'tableRow':
      return '<w:tr>' + content.map((cell) => block(cell)).join('') + '</w:tr>';
    case 'tableCell':
    case 'tableHeader':
      return (
        '<w:tc><w:tcPr><w:gridSpan w:val="' +
        Number(attrs?.colspan ?? 1) +
        '"/>' +
        (type === 'tableHeader' ? '<w:shd w:fill="E5EEF3"/>' : '') +
        '</w:tcPr>' +
        content.map((child) => block(child)).join('') +
        (content.at(-1)?.type !== 'paragraph' ? '<w:p/>' : '') +
        '</w:tc>'
      );
    default:
      return content.map((child) => block(child)).join('');
  }
}

export function word(view: Presentation) {
  const body = [heading(view.title, 38)];
  if (view.info) body.push(paragraph(run(view.info, small)));
  if (view.description) body.push(paragraph(run(view.description)));
  for (const { speaker, details, edges, doc, links, activities } of view.messages) {
    body.push(heading(speaker.displayName, 28));
    body.push(
      paragraph(run([details, ...edges.map((edge) => edge.kind + ' ' + edge.id)].join(' · '), small), '<w:keepNext/>'),
    );
    body.push(block(doc));
    for (const activity of activities) body.push(paragraph(run(activity, small)));
    for (const item of links) body.push(paragraph(run(item.kind + ' · ' + item.title + ' · ' + item.url, small)));
  }
  const document =
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    body.join('') +
    '</w:body></w:document>';
  const encode = (part: string) => new TextEncoder().encode(declaration + part);
  return Uint8Array.from(
    zipSync(
      {
        '[Content_Types].xml': encode(types),
        '_rels/.rels': encode(relationships),
        'word/document.xml': encode(document),
      },
      { level: 4, mtime: new Date(2000, 0, 1) },
    ),
  );
}
