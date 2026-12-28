import { openProject } from '../../../apps/web/src/features/catalogue/cite/project.ts';
import { localBytes } from '../../local-file.ts';

const [project, question, ...extra] = process.argv.slice(2);
if (!project || !question?.trim() || question.length > 600 || /[\p{Cc}\p{Cf}]/u.test(question) || extra.length)
  throw new Error('Supply one Cite project and a single listening question.');
const { chapters, citations } = await openProject(await localBytes(project, 32768));
if (chapters || citations.length !== 2 || citations.some(({ location, review }) => !location || review))
  throw new Error('Save a project with exactly two reviewed recording locations.');
const lines = citations.map(({ id, revision, location }, i) =>
  [i === 0 ? 'A' : 'B', location, 'https://rezics.com/subjects/' + id, 'Cited revision ' + revision].join(' · '),
);
console.log([question, '', ...lines].join('\n'));
