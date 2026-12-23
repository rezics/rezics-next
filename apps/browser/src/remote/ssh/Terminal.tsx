import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './terminal.css';
import { BLOCK, decode, encode, type PaneProps } from '../host';

export default function Terminal({ host, ended }: PaneProps) {
  const pane = useRef<HTMLDivElement>(null);
  const current = useRef<XTerm | null>(null);
  const [warning, setWarning] = useState('');

  useEffect(() => {
    if (!pane.current) return;
    const term = new XTerm({
      cursorBlink: true,
      fontFamily: '"Cascadia Mono", "SFMono-Regular", Consolas, monospace',
      fontSize: 15,
      scrollback: 3000,
      logLevel: 'off',
      theme: { background: '#10171f', foreground: '#e7eef7', cursor: '#90e0cf' },
      // Server output cannot launch links or use the system clipboard.
      linkHandler: { activate() {} },
    });
    current.current = term;
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(pane.current);
    term.parser.registerOscHandler(52, () => true);
    term.parser.registerOscHandler(8, () => true);
    host.start<{ type: 'output'; data: string }>((message) => {
      if (message.type === 'output') term.write(decode(message.data), () => host.send({ type: 'rendered' }));
    });

    const input = (bytes: Uint8Array) => {
      if (bytes.length > BLOCK) {
        setWarning('Paste up to 32 KiB at a time. Nothing was sent.');
        return;
      }
      setWarning('');
      if (bytes.length) host.send({ type: 'input', data: encode(bytes) });
    };
    const utf8 = new TextEncoder();
    term.onData((text) => input(utf8.encode(text)));
    term.onBinary((data) => input(Uint8Array.from(data, (c) => c.charCodeAt(0))));
    term.onResize(({ rows, cols }) => host.send({ type: 'resize', rows, cols }));
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(pane.current);
    fit.fit();
    term.focus();
    return () => {
      observer.disconnect();
      current.current = null;
      term.dispose();
    };
  }, [host]);

  useEffect(() => {
    if (ended && current.current) current.current.options.disableStdin = true;
  }, [ended]);

  return (
    <>
      {warning && (
        <div className="remote-notice" role="alert">
          {warning}
        </div>
      )}
      <div className="remote-terminal" aria-label="SSH terminal" ref={pane} />
    </>
  );
}
