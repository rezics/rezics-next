import type { Assert, Equal } from './assert.ts';
import type { ClientKernel } from '../../src/kernel/http/kernel.ts';
import type {
  KernelClient,
  SourceClassificationBatchInput,
  SourceClassificationBatch,
  SourceClassificationPutInput,
  SourceClassificationPutResult,
  SourceClassificationClearInput,
  SourceClassificationClearResult,
  ClassificationBallotOwnPage,
  ClassificationBallotOwnPageItem,
  ClassificationBallotOwnPageQuery,
} from '../../src/index.ts';

type Mounted = ClientKernel['~Routes']['v1']['me']['classification-assessments']['get'];
type MountedPage = Mounted['response'][200];
export type OwnAssessment = [
  Assert<Equal<ClassificationBallotOwnPageQuery, Mounted['query']>>,
  Assert<Equal<ClassificationBallotOwnPage, MountedPage>>,
  Assert<Equal<ClassificationBallotOwnPageItem, MountedPage['items'][number]>>,
];

type Methods = ClientKernel['~Routes']['v1']['subjects'][':id']['source-classifications'];
type ClientMethods = ReturnType<KernelClient['subjects']>['source-classifications'];
type Read = Methods['$read']['post'];
type Put = Methods['$put']['post'];
type Clear = Methods['$clear']['post'];
type PublicRead = ClientMethods['$read']['post'];
type PublicPut = ClientMethods['$put']['post'];
type PublicClear = ClientMethods['$clear']['post'];

export type Classification = [
  Assert<Equal<SourceClassificationBatchInput, Read['body']>>,
  Assert<Equal<SourceClassificationBatch, Read['response'][200]>>,
  Assert<Equal<SourceClassificationPutInput, Put['body']>>,
  Assert<Equal<SourceClassificationPutResult, Put['response'][200]>>,
  Assert<Equal<SourceClassificationClearInput, Clear['body']>>,
  Assert<Equal<SourceClassificationClearResult, Clear['response'][200]>>,
  Assert<Equal<Parameters<PublicRead>[0], SourceClassificationBatchInput>>,
  Assert<Equal<NonNullable<Awaited<ReturnType<PublicRead>>['data']>, SourceClassificationBatch>>,
  Assert<Equal<Parameters<PublicPut>[0], SourceClassificationPutInput>>,
  Assert<Equal<NonNullable<Awaited<ReturnType<PublicPut>>['data']>, SourceClassificationPutResult>>,
  Assert<Equal<Parameters<PublicClear>[0], SourceClassificationClearInput>>,
  Assert<Equal<NonNullable<Awaited<ReturnType<PublicClear>>['data']>, SourceClassificationClearResult>>,
  Assert<Equal<SourceClassificationPutResult['state'], 'published' | 'cleared'>>,
  Assert<Equal<SourceClassificationClearResult['state'], 'published' | 'cleared'>>,
];
