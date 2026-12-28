// Writes apps-script/Generated.gs: the questions without their wording, and the same rules as the site.
import { readFileSync, writeFileSync } from 'node:fs';

import { content } from '../docs/content.js';

const at = (path) => new URL(`../${path}`, import.meta.url);

const plainQuestion = ({ label, body, hint, options, ends, ...rest }) => ({
  ...rest,
  ...(options && { options: options.map(({ value }) => ({ value })) }),
});
const plainForm = ({ phases, sections }) => ({ phases: phases.map(({ value }) => ({ value })), sections });
const plainSection = ({ showIf, questions }) => ({ ...(showIf && { showIf }), questions });
const map = (object, change) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)]));

export function generate() {
  const schema = {
    forms: map(content.forms, plainForm),
    sections: map(content.sections, plainSection),
    questions: map(content.questions, plainQuestion),
    columns: content.columns,
  };
  const rules = readFileSync(at('docs/rules.js'), 'utf8').replace(/^export /gm, '');
  return `// Made by \`npm run build\` from docs/content.js and docs/rules.js. Do not edit it here.\n\nconst SCHEMA = ${JSON.stringify(schema, null, 2)};\n\n${rules}`;
}

if (process.argv[1] === new URL(import.meta.url).pathname) writeFileSync(at('apps-script/Generated.gs'), generate());
