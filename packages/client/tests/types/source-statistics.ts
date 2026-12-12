import type { Assert, Equal } from './assert.ts';
import type {
  Kernel,
  SourceStatistic,
  SourceStatisticClearInput,
  SourceStatisticClearResult,
  SourceStatisticFigures,
  SourceStatisticListResponse,
  SourceStatisticWriteInput,
  SourceStatisticWriteResult,
} from '../../src/index.ts';

type Mounted = Kernel['~Routes']['v1']['subjects'][':id']['source-statistics'];
export type Routes = Assert<
  Equal<
    [
      SourceStatisticListResponse,
      SourceStatistic,
      SourceStatisticWriteInput,
      SourceStatisticWriteResult,
      SourceStatisticClearInput,
      SourceStatisticClearResult,
    ],
    [
      Mounted['get']['response'][200],
      Mounted['get']['response'][200][number],
      Mounted[':source']['put']['body'],
      Mounted[':source']['put']['response'][200],
      Mounted[':source']['$clear']['post']['body'],
      Mounted[':source']['$clear']['post']['response'][204],
    ]
  >
>;
export type Figures = Assert<
  Equal<[SourceStatistic['source'], SourceStatisticFigures['schemaVersion']], ['vndb' | 'bangumi', 1]>
>;
