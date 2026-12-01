import { compile } from '@inlang/paraglide-js';
import { paraglideFileSystem } from '../../../scripts/paraglide-filesystem.ts';
import options from '../project.inlang/paraglide.config';

await compile({ project: './project.inlang', fs: paraglideFileSystem('./project.inlang'), ...options });
