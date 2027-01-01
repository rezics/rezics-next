'use client';

// Adapted from SlashCommandNodeView.tsx and renderCommandListDefault.ts at the revision in README.md (MIT).
import { CommandGroup, CommandItem } from '@rezics/ui/shadcn/command';
import {
  Bold,
  Code,
  Code2,
  Eraser,
  EyeOff,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  ImageUp,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  Underline,
  Undo2,
} from 'lucide-react';
import type { EditorCommand } from '../../editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from '../../editor-labels.ts';
import { productControlLabels } from './control-labels.ts';

export const commandIcons = {
  paragraph: Pilcrow,
  heading1: Heading1,
  heading2: Heading2,
  heading3: Heading3,
  heading4: Heading4,
  heading5: Heading5,
  heading6: Heading6,
  bulletList: List,
  orderedList: ListOrdered,
  taskList: ListTodo,
  blockquote: Quote,
  codeBlock: Code2,
  image: ImageUp,
  table: Table,
  horizontalRule: Minus,
  link: Link,
  bold: Bold,
  italic: Italic,
  underline: Underline,
  strike: Strikethrough,
  superscript: Superscript,
  subscript: Subscript,
  spoiler: EyeOff,
  code: Code,
  clearFormatting: Eraser,
  undo: Undo2,
  redo: Redo2,
};
const insertIds = new Set(['image', 'table', 'horizontalRule', 'link']);

/** Keep the product's format/insert groups; the caller supplies only schema-admitted commands. */
export function commandGroups(commands: readonly EditorCommand[]) {
  return [
    { name: 'blockFormat' as const, commands: commands.filter((command) => !insertIds.has(command.id)) },
    { name: 'blockInsert' as const, commands: commands.filter((command) => insertIds.has(command.id)) },
  ].filter((group) => group.commands.length > 0);
}

/** Labels and aliases are filtered within each upstream group, without a shared command store. */
export function filterCommandGroups(commands: readonly EditorCommand[], labels: RichTextEditorLabels, query: string) {
  const needle = query.toLowerCase().trim();
  return commandGroups(commands)
    .map((group) => ({
      ...group,
      commands: group.commands.filter((command) =>
        [editorCommandLabel(labels, command.label), ...(command.keywords ?? [])].some((word) =>
          word.toLowerCase().includes(needle),
        ),
      ),
    }))
    .filter((group) => group.commands.length > 0);
}

export function CommandListItems({
  commands,
  labels,
  selectedBlock,
  onSelect,
}: {
  commands: readonly EditorCommand[];
  labels: RichTextEditorLabels;
  selectedBlock?: string | undefined;
  onSelect: (command: EditorCommand) => void;
}) {
  return commandGroups(commands).map((group) => (
    <CommandGroup key={group.name} heading={labels[group.name] ?? productControlLabels[group.name]}>
      {group.commands.map((command) => {
        const Icon = commandIcons[command.id as keyof typeof commandIcons];
        return (
          <CommandItem
            key={command.id}
            value={command.id}
            data-checked={command.id === selectedBlock}
            className="whitespace-normal text-start"
            onSelect={() => onSelect(command)}
          >
            {Icon ? <Icon aria-hidden="true" /> : null}
            <span className="min-w-0 flex-1 break-words">{editorCommandLabel(labels, command.label)}</span>
          </CommandItem>
        );
      })}
    </CommandGroup>
  ));
}
