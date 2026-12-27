import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { SubjectRead } from '@rezics/client';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { coverSrc } from '../../media/cover-src';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Snak = Statement['qualifiers'][number];
type Documents = NonNullable<SubjectRead['documents']>;
type Cover = NonNullable<SubjectRead['summary']>['cover'];
type Term = [english: string, simplified: string, traditional: string, japanese?: string];

export function term([en, simplified, traditional, ja]: Term) {
  return { en, 'zh-Hans': simplified, 'zh-Hant': traditional, ...(ja && { ja }) };
}

export const appearanceRoles: Term[] = [
  ['main', '主角', '主角', '主人公'],
  ['primary', '主要角色', '主要角色', '主要キャラクター'],
  ['side', '配角', '配角', '脇役'],
];

export const ageInYears = (years: number) => ({ amount: '+' + years, unit: 'http://www.wikidata.org/entity/Q577' });

type Profile = {
  subject: Subject;
  portrait: number;
  name: Term;
  summary: Term;
  biography: Term;
  alias?: Term;
  birthday?: string;
  height?: number;
  gender?: Term;
  bloodType?: string;
  traits: Term[];
  spoilerTrait?: Term;
};

/** The directory, linked concept pages and full profiles read the same authored catalogue entries. */
export function characterProfiles(
  id: (n: number) => string,
  concept: (n: number, name: string) => Subject,
  statement: (property: string, value: unknown, qualifiers?: Snak[]) => Statement,
  spoiler: (level: number) => Snak,
  profiles: Profile[],
) {
  const concepts = new Map<string, Subject>();
  const portraits = new Map<string, Cover>();
  const documents = new Map<string, Documents[string]>();
  const bySubject = new Map<string, Documents>();
  function linked(property: string, label: Term, qualifiers?: Snak[]) {
    let target = concepts.get(label[0]);
    if (!target) {
      target = concept(6000 + concepts.size, label[0]);
      target.labels = term(label);
      concepts.set(label[0], target);
    }
    return statement(property, target.id, qualifiers);
  }
  for (const profile of profiles) {
    const { subject, birthday, height, bloodType, gender, traits, spoilerTrait, alias } = profile;
    const media = id(profile.portrait);
    portraits.set(subject.id, {
      media,
      width: 320,
      height: 320,
      placeholder: { thumbhash: '', color: '#355670' },
      variants: [{ format: 'webp', width: 320 }],
      focalPoint: { x: 0.5, y: 0.5 },
      credit: {
        rightsHolder: 'REZICS character showcase',
        license: 'Unspecified',
        obligations: [],
        via: { name: 'Original character illustration', url: coverSrc(media, 'webp', 320) },
      },
    });
    subject.labels = term(profile.name);
    subject.descriptions = term(profile.summary);
    if (alias) subject.aliases = Object.fromEntries(Object.entries(term(alias)).map(([lang, name]) => [lang, [name]]));
    const facts = subject.statements;
    if (birthday) facts['rezics:characterBirthday'] = [statement('rezics:characterBirthday', birthday)];
    if (height)
      facts['schema:height'] = [
        statement('schema:height', { amount: '+' + height, unit: 'http://www.wikidata.org/entity/Q174728' }),
      ];
    if (gender) facts['schema:gender'] = [linked('schema:gender', gender)];
    if (bloodType) facts['wdt:P1853'] = [linked('wdt:P1853', [bloodType, bloodType, bloodType])];
    facts['schema:keywords'] = traits.map((trait) => linked('schema:keywords', trait));
    if (spoilerTrait) facts['schema:keywords'].push(linked('schema:keywords', spoilerTrait, [spoiler(2)]));

    const readings: Documents = {};
    facts['schema:abstract'] = Object.entries(term(profile.biography)).map(([language, text]) => {
      const document = id(7000 + documents.size);
      let block = 8000 + documents.size * 10;
      const body = fromPlainText(text, 'text', () => id(block++));
      const digest = bytesToHex(sha256(utf8ToBytes(serializeDocument(body))));
      const bio = statement('schema:abstract', { language, document, digest });
      const reading: Documents[string] = {
        id: document,
        subjectId: subject.id,
        candidateId: bio.id,
        revision: 1,
        origin: 'account',
        author: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
        licence: 'CC0-1.0',
        language,
        digest,
        availability: 'available',
        body,
      };
      documents.set(document, reading);
      readings[bio.id] = reading;
      return bio;
    });
    bySubject.set(subject.id, readings);
  }
  return { concepts: [...concepts.values()], portraits, documents, bySubject };
}
