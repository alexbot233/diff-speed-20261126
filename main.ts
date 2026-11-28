import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// Set the flag before the solver module is loaded so its whole run is affected.
setFlagsFromString('--no-incremental-marking');

type Solver = { run: (input: unknown) => unknown };
const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as Solver;

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(inputDir, 'cases.json'), 'utf8')) as { id: string; input: unknown }[];
const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));

writeFileSync(join(outputDir, 'answers.json'), JSON.stringify(answers));
