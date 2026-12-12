import { expect, spyOn, test } from 'bun:test';
import { downloadLocalBlob } from '../src/shell/local-download';
import { renderedDocument } from './support/rendered-document';

test('a local download always removes its link and releases its URL after the browser gets the click', () => {
  const document = renderedDocument('');
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const timeout = Object.getOwnPropertyDescriptor(globalThis, 'setTimeout')!;
  const releases: Array<() => void> = [];
  const click = spyOn(document.defaultView!.HTMLAnchorElement.prototype, 'click');
  const create = spyOn(URL, 'createObjectURL').mockReturnValue('blob:local-file');
  const revoke = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  try {
    Object.defineProperty(globalThis, 'document', { value: document, configurable: true });
    Object.defineProperty(globalThis, 'setTimeout', {
      value: (release: () => void) => releases.push(release),
      configurable: true,
    });
    const blob = new Blob(['reading']);
    click
      .mockImplementationOnce(function (this: HTMLAnchorElement) {
        expect(this.isConnected).toBe(true);
        expect(this.href).toBe('blob:local-file');
        expect(this.download).toBe('reading.txt');
      })
      .mockImplementationOnce(() => {
        throw new Error('Download refused');
      });
    downloadLocalBlob(blob, 'reading.txt');
    expect(create).toHaveBeenCalledWith(blob);
    expect(() => downloadLocalBlob(blob, 'reading.txt')).toThrow('Download refused');
    expect(document.querySelector('a')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    for (const release of releases) release();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenCalledWith('blob:local-file');
  } finally {
    Object.defineProperty(globalThis, 'setTimeout', timeout);
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
    click.mockRestore();
    create.mockRestore();
    revoke.mockRestore();
  }
});
