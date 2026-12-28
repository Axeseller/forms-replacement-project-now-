import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { content } from '../docs/content.js';
import { isValidSubmission, problems, visibleAnswers, visibleSections } from '../docs/rules.js';
import { ui } from '../docs/ui.js';
import { generate } from '../scripts/build.mjs';
import { adult, minor, submission } from './answers.mjs';

const sectionsFor = (form, phase, answers) => visibleSections(content, form, phase, answers).map(({ id }) => id);

test('under 18, parental consent comes before the own consent', () => {
  assert.deepEqual(sectionsFor('before', 'Baseline', { age: 17 }).slice(0, 3), ['about', 'parent', 'consent']);
  assert.ok(!sectionsFor('before', 'Baseline', { age: 18 }).includes('parent'));
  assert.equal(isValidSubmission(content, submission({ answers: minor })), true);
  const { parent_consent, ...without } = minor;
  assert.equal(isValidSubmission(content, submission({ answers: without })), false);
});

test('consent is required', () => {
  assert.equal(problems(content, 'before', 'Baseline', { ...adult, consent: '' }).consent, 'required');
  assert.equal(problems(content, 'before', 'Baseline', { ...adult, consent: 'no' }).consent, 'required');
});

test('N2 cannot be more than N1', () => {
  assert.equal(problems(content, 'before', 'Baseline', { ...adult, N1: 3, N2: 4 }).N2, 'moreThan');
  assert.deepEqual(problems(content, 'before', 'Baseline', { ...adult, N1: 3, N2: 3 }), {});
});

test('F1 only belongs to Day 7', () => {
  assert.ok(sectionsFor('after', 'Day7', adult).includes('day7'));
  assert.ok(!sectionsFor('after', 'Day14', adult).includes('day7'));
  assert.ok(!sectionsFor('before', 'Baseline', adult).includes('day7'));
  assert.equal(isValidSubmission(content, submission({ form: 'after', phase: 'Day14', answers: { ...adult, F1: 'x' } })), false);
});

test('answers to questions that disappeared are not sent', () => {
  const changedAge = { ...minor, age: 20 };
  assert.ok(!('parent_consent' in visibleAnswers(content, 'before', 'Baseline', changedAge)));
});

test('refuses what the site could not have sent', () => {
  const good = submission();
  assert.equal(isValidSubmission(content, good), true);
  for (const change of [
    { id: 'short' }, { language: 'fr' }, { form: 'constructor' }, { phase: 'Day7' }, { answers: null }, { answers: [] },
    { answers: { ...adult, other: 'x' } }, { answers: { ...adult, email: 'no' } }, { answers: { ...adult, email: '=1+1@x.co' } },
    { answers: { ...adult, N1: '3' } }, { answers: { ...adult, age: 17.5 } }, { answers: { ...adult, X1: 'maybe' } },
    { answers: { ...adult, email: ['a@b.co'] } },
  ]) {
    assert.equal(isValidSubmission(content, { ...good, ...change }), false, JSON.stringify(change));
  }
  assert.equal(isValidSubmission(content, JSON.parse(JSON.stringify(good).replace('"age"', '"__proto__":{},"age"'))), false);
  assert.equal(isValidSubmission(content, null), false);
});

test('every question has one column, and every reference exists', () => {
  const used = Object.values(content.sections).flatMap((section) => section.questions);
  assert.deepEqual([...content.columns].sort(), Object.keys(content.questions).sort());
  assert.deepEqual([...used].sort(), Object.keys(content.questions).sort());
  for (const form of Object.values(content.forms)) for (const id of form.sections) assert.ok(content.sections[id], id);
});

test('everything exists in both languages', () => {
  const look = (value, path) => {
    if (typeof value !== 'object' || value === null) return;
    if ('en' in value || 'es' in value) assert.ok(value.en && value.es, path);
    else for (const [key, inner] of Object.entries(value)) look(inner, `${path}.${key}`);
  };
  look(content, 'content');
  const keys = (object) => Object.entries(object).flatMap(([key, value]) => (typeof value === 'object' ? keys(value).map((inner) => `${key}.${inner}`) : key));
  assert.deepEqual(keys(ui.en), keys(ui.es));
});

test('the Google script has the same questions and rules (npm run build)', () => {
  assert.equal(readFileSync(new URL('../apps-script/Generated.gs', import.meta.url), 'utf8'), generate());
});

test('people never read the old name', () => {
  assert.doesNotMatch(JSON.stringify([content, ui]), /\bILO\b/);
});
