import { expect, spyOn, test } from 'bun:test';
import { downloadLocalBlob } from '../src/shell/local-download';
import { installDomGlobals } from './support/dom-globals';
import { renderedDocument } from './support/rendered-document';

test('a local download always removes its link and releases its URL after the browser gets the click', () => {
  const document = renderedDocument('');
  const releases: Array<() => void> = [];
  const click = spyOn(document.defaultView!.HTMLAnchorElement.prototype, 'click');
  const create = spyOn(URL, 'createObjectURL')
    .mockReturnValueOnce('blob:local-file')
    .mockReturnValueOnce('blob:refused');
  const revoke = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const restore = installDomGlobals(
    { document, setTimeout: (release: () => void) => releases.push(release) },
    { preserveWritability: true },
  );
  try {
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
    expect(revoke.mock.calls).toEqual([['blob:local-file'], ['blob:refused']]);
  } finally {
    restore();
    click.mockRestore();
    create.mockRestore();
    revoke.mockRestore();
  }
});
