import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const video = 'rezics:galleryVideo';
const license = 'rezics:softwareLicense';
const value = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
const references = [{ parts: [value('schema:url', 'https://observatory.example/license')] }];

function input(type: string, property: string, content: string, sources = references) {
  return {
    type,
    labels: { en: 'Synthetic subject' },
    statements: { [property]: [{ ...value(property, content), references: sources }] },
  };
}

test('the catalogue admits external Gallery videos on the supported Subject types', () => {
  for (const type of ['schema:VideoGame', 'schema:Movie', 'schema:SoftwareApplication']) {
    expect(checkSubjectInput(input(type, video, 'https://youtu.be/M7lc1UVf-VE'), bundledRelease).violations).toEqual(
      [],
    );
  }
  for (const url of ['http://video.example/v', 'https://reader:key@video.example/v']) {
    expect(checkSubjectInput(input('schema:VideoGame', video, url), bundledRelease).violations).toContainEqual({
      pointer: '/statements/rezics:galleryVideo/0/value/content',
      code: 'invalid_format',
    });
    expect(checkStatementInput(value(video, url), bundledRelease).violations).toContainEqual({
      pointer: '/statement/value/content',
      code: 'invalid_format',
    });
  }
});

test('a native Software license declaration keeps a citation to its source', () => {
  for (const type of ['schema:SoftwareApplication', 'rezics:SoftwareRelease']) {
    expect(checkSubjectInput(input(type, license, 'MIT'), bundledRelease).violations).toEqual([]);
    expect(checkSubjectInput(input(type, license, 'MIT', []), bundledRelease).violations).toContainEqual({
      pointer: '/statements/rezics:softwareLicense/0/references',
      code: 'required',
    });
  }
});

test('game links use typed HTTPS facts in subject creation and candidate corrections', () => {
  for (const id of ['rezics:gamePlayUrl', 'schema:downloadUrl', 'rezics:gameStoreUrl']) {
    const url = 'https://games.example/edition?platform=pc#v1';
    expect(checkStatementInput({ ...value(id, url), references }, bundledRelease).violations).toEqual([]);
    for (const type of ['schema:VideoGame', 'wd:Q689445', 'wd:Q20631656'])
      expect(checkSubjectInput(input(type, id, url), bundledRelease).violations).toEqual([]);
    expect(checkSubjectInput(input('wd:Q209163', id, url), bundledRelease).violations).toContainEqual({
      pointer: `/statements/${id}`,
      code: 'unsupported',
    });
    for (const unsafe of [
      'http://games.example/x',
      'https://user@games.example',
      'https:///invalid',
      'https://games.example\\bad',
    ]) {
      expect(checkStatementInput(value(id, unsafe), bundledRelease).violations).toContainEqual({
        pointer: '/statement/value/content',
        code: 'invalid_format',
      });
    }
  }
});
