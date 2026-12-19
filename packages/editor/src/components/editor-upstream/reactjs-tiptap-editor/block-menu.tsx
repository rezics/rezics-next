'use client';

// The adopted slash command groups also supply the explicit block picker. See README.md and LICENSE.
import { Button } from '@rezics/ui/shadcn/button';
import { Command, CommandInput, CommandList } from '@rezics/ui/shadcn/command';
import type { Editor } from '@tiptap/core';
import {
  cloneElement,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactElement,
} from 'react';
import type { EditorCommand } from '../../editor-commands.ts';
import { editorCommandLabel, type RichTextEditorLabels } from '../../editor-labels.ts';
import { Menu, dismissMenuForNavigation } from '@rezics/ui/menu';
import { blockCommandIcons, CommandListItems, filterCommandGroups } from './command-list.tsx';
import { productControlLabels } from './control-labels.ts';
import { observeCommandActiveDescendants } from '../../editor-command-aria.ts';

interface BlockMenuProps {
  editor: Editor;
  labels: RichTextEditorLabels;
  title: string;
  trigger: ReactElement;
  commands: readonly EditorCommand[];
  insertion?: boolean;
  selectedBlock?: string | undefined;
  isCurrent: () => boolean;
  onSelect: (command: EditorCommand) => void;
  onOpenChange: (open: boolean) => void;
}

function BlockMenuContent({
  editor,
  labels,
  title,
  commands,
  insertion,
  selectedBlock,
  isCurrent,
  onSelect,
  onOpenChange,
}: BlockMenuProps) {
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const admitted = useRef({ doc: editor.state.doc, selection: editor.state.selection });
  const latestOpenChange = useRef(onOpenChange);
  latestOpenChange.current = onOpenChange;
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const choices = filterCommandGroups(commands, labels, query).flatMap((group) => group.commands);
  useLayoutEffect(() => {
    const host = root.current;
    const stopObserving = host && !insertion ? observeCommandActiveDescendants(host) : undefined;
    latestOpenChange.current(true);
    return () => {
      stopObserving?.();
      const document = host?.ownerDocument;
      const heldFocus = host?.contains(document?.activeElement ?? null);
      latestOpenChange.current(false);
      // An automatic toolbar can disappear before Menu restores its trigger. Respect any outside focus.
      if (heldFocus && document)
        requestAnimationFrame(() => {
          if (current.current() && !editor.isDestroyed && editor.isEditable && document.activeElement === document.body)
            editor.view.focus();
        });
    };
  }, [editor, insertion]);

  function select(command: EditorCommand) {
    if (!isCurrent() || editor.isDestroyed || !editor.isEditable || editor.view.composing) return;
    if (editor.state.doc !== admitted.current.doc || !editor.state.selection.eq(admitted.current.selection)) return;
    dismissMenuForNavigation(root.current);
    onSelect(command);
  }

  // Insertion offers at most three choices. Keep the keyboard closed until an action needs text.
  if (insertion)
    return (
      <div ref={root} className="grid w-56 max-w-full gap-1">
        {commands.map((command) => {
          const Icon = blockCommandIcons[command.id as keyof typeof blockCommandIcons];
          return (
            <Button
              key={command.id}
              type="button"
              variant="ghost"
              className="h-auto min-h-10 min-w-0 justify-start text-start whitespace-normal pointer-coarse:min-h-11"
              onClick={() => select(command)}
            >
              {Icon ? <Icon aria-hidden="true" /> : null}
              {editorCommandLabel(labels, command.label)}
            </Button>
          );
        })}
      </div>
    );

  return (
    <Command
      ref={root}
      shouldFilter={false}
      loop
      label={labels.searchBlocks ?? productControlLabels.searchBlocks}
      className="w-72 max-w-full"
      onKeyDownCapture={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) event.stopPropagation();
      }}
    >
      <CommandInput
        aria-label={labels.searchBlocks ?? productControlLabels.searchBlocks}
        placeholder={labels.searchBlocks ?? productControlLabels.searchBlocks}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList label={title}>
        {choices.length ? (
          <CommandListItems
            commands={choices}
            labels={labels}
            selectedBlock={selectedBlock}
            onSelect={select}
          />
        ) : (
          <p className="p-3 text-sm text-muted-foreground">{labels.slashEmpty}</p>
        )}
      </CommandList>
    </Command>
  );
}

/** Public responsive Menu owns focus and touch presentation; REZICS retires a changed command target. */
export function BlockMenu(props: BlockMenuProps) {
  const [revision, setRevision] = useState(0);
  const scope = useMemo(() => ({}), [props.editor]);
  useLayoutEffect(() => {
    const retire = ({ transaction }: { transaction: import('@tiptap/pm/state').Transaction }) => {
      if (transaction.docChanged) setRevision((value) => value + 1);
    };
    const retireSelection = () => setRevision((value) => value + 1);
    props.editor.on('transaction', retire);
    props.editor.on('selectionUpdate', retireSelection);
    return () => {
      props.editor.off('transaction', retire);
      props.editor.off('selectionUpdate', retireSelection);
    };
  }, [props.editor]);

  const trigger = props.trigger as ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>;
  return (
    <Menu
      key={revision}
      title={props.title}
      trigger={cloneElement(trigger, {
        onKeyDown: (event) => {
          trigger.props.onKeyDown?.(event);
          if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229 || !props.isCurrent())
            return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.click();
          }
        },
      })}
      closeOnNavigation
      navigationScope={scope}
      content={<BlockMenuContent {...props} />}
    />
  );
}
