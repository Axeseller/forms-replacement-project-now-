// Runs the real Code.gs against a small stand-in for Google (scripts/fake-google.mjs).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { content } from '../docs/content.js';
import { fakeGoogle } from '../scripts/fake-google.mjs';
import { adult, submission } from './answers.mjs';

let google;
beforeEach(() => {
  google = fakeGoogle();
  google.setup();
});

test('answers land under their own column', () => {
  assert.equal(google.post(submission({ language: 'es', answers: { ...adult, email: 'Test@Example.com' } })), '{"result":"ok"}');
  assert.equal(google.post(submission({ form: 'after', phase: 'Day7', answers: { ...adult, F1: 'Text' } })), '{"result":"ok"}');
  const [first, second] = google.rows();
  assert.partialDeepStrictEqual(first, { language: 'es', phase: 'Baseline', email: 'test@example.com', age: 20, consent: 'yes', N1: 5, N2: 2.5, X1: 'no', F1: '' });
  assert.ok(Math.abs(Date.now() - first.timestamp.getTime()) < 5000);
  assert.partialDeepStrictEqual(second, { phase: 'Day7', F1: 'Text' });
  assert.deepEqual(google.header().slice(0, 3 + content.columns.length), ['timestamp', 'language', 'phase', ...content.columns]);
});

test('the same submission twice makes one row', () => {
  const one = submission();
  assert.equal(google.post(one), '{"result":"ok"}');
  assert.equal(google.post(one), '{"result":"ok"}');
  assert.equal(google.rows().length, 1);
});

test('text never becomes a formula, and stays as written', () => {
  for (const text of ['=IMPORTXML("https://x.co","//a")', '+1+1', '-2', '@x', "'quoted", '1/2']) {
    google.post(submission({ form: 'after', phase: 'Day7', answers: { ...adult, email: `a${text.length}@example.com`, F1: text } }));
    assert.equal(google.rows().at(-1).F1, text);
  }
  assert.ok(google.tab().cells.flat().every((cell) => cell.formula === ''));
});

test('the address never gives an answer back', () => {
  const one = submission({ answers: { ...adult, email: 'known@example.com' } });
  const first = google.post(one);
  assert.equal(google.post(submission({ answers: { ...adult, email: 'known@example.com' } })), first);
  assert.equal(google.get(), '{"result":"post_only"}');
  for (const body of ['', '{', '[]', '{"id":1}', submission({ answers: { ...adult, email: 'x' } })]) {
    assert.equal(google.post(body), '{"result":"invalid"}');
  }
  assert.ok(google.log.every((line) => !String(line).includes('@')));
});

test('refuses bots, very large bodies and floods', () => {
  assert.equal(google.post({ ...submission(), extra: 'x' }), '{"result":"invalid"}');
  assert.equal(google.post({ ...submission(), padding: 'x'.repeat(40_000) }), '{"result":"invalid"}');
  const results = Array.from({ length: 8 }, () => google.post(submission()));
  assert.deepEqual(results.slice(5), ['{"result":"ok"}', '{"result":"busy"}', '{"result":"busy"}']);
  for (let i = 0; i < 250; i++) google.post(submission({ answers: { ...adult, email: `p${i}@example.com` } }));
  assert.equal(google.rows().length, 200);
});

test('says busy or error, and saves nothing, when Google is in trouble', () => {
  google.state.locked = true;
  assert.equal(google.post(submission()), '{"result":"busy"}');
  google.state.locked = false;
  google.state.properties = {};
  assert.equal(google.post(submission()), '{"result":"error"}');
  assert.equal(google.rows().length, 0);
});

test('setup can run again without losing answers or columns', () => {
  google.post(submission());
  const before = google.rows();
  google.tab().getRange(1, google.tab().getLastColumn() + 1).setValues([['called']]);
  google.setup();
  assert.deepEqual(google.rows().map(({ called, ...row }) => row), before);
  assert.equal(google.header().at(-1), 'called');
  assert.equal(google.post(submission()), '{"result":"ok"}');
});

test('a yes on X1 is highlighted, once', () => {
  google.setup();
  const rules = google.tab().getConditionalFormatRules();
  const letter = String.fromCharCode(65 + google.header().indexOf('X1'));
  assert.deepEqual(rules.map((rule) => rule.formula), [`=$${letter}2="yes"`, `=$${letter}2="yes"`]);
});

test('makes room when the Sheet is full', () => {
  google.tab().maxRows = 1;
  assert.equal(google.post(submission()), '{"result":"ok"}');
});
