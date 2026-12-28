// Opens the real pages in jsdom, a browser without a screen, and answers them as a person would.
// Submissions go through the real Code.gs. Looks and touch still need a real phone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

import { fakeGoogle } from '../scripts/fake-google.mjs';

// The tests need an address in config.js.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === './config.js' ? { url: 'data:text/javascript,export const ENDPOINT = "https://script.test/exec"', shortCircuit: true } : next(specifier, context),
});

let google;
let storage;
let network; // Replaces the connection when a test wants it to fail.
let loads = 0;
let page;

/** Opens a page. Storage carries over from the page before, as it does when a tab reloads. */
async function open(path, { language = 'en-US' } = {}) {
  const file = path.split('?')[0];
  const html = readFileSync(new URL(`../docs/${file}index.html`, import.meta.url), 'utf8');
  const { window } = new JSDOM(html, { url: `https://projectnow.test/forms/${path}` });
  for (const [area, entries] of Object.entries(storage)) for (const [key, value] of Object.entries(entries)) window[area].setItem(key, value);
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const names = ['window', 'document', 'location', 'history', 'navigator'];
  const values = { window, document: window.document, location: window.location, history: window.history, navigator: { language } };
  for (const name of names) Object.defineProperty(globalThis, name, { value: values[name], configurable: true });
  globalThis.scrollTo = () => {};
  globalThis.addEventListener = window.addEventListener.bind(window);
  globalThis.fetch = async (_url, { body }) => {
    if (network) return network(body);
    return new Response(google.post(body));
  };
  await import(`../docs/app.js?load=${++loads}`);
  page = window;
}

async function reload() {
  for (const area of Object.keys(storage)) storage[area] = Object.fromEntries(Object.entries(page[area]));
  await open(page.location.href.split('/forms/')[1]);
}

const $ = (selector) => page.document.querySelector(selector);
const text = (selector = 'main') => $(selector).textContent;
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

function write(name, value) {
  const input = $(`[name="${name}"]`);
  input.value = value;
  input.dispatchEvent(new page.Event('input', { bubbles: true }));
}
const pick = (name, value = 'yes') => $(`[name="${name}"][value="${value}"]`).click();
async function next() {
  $('button[type="submit"]').click();
  await settled();
}

async function answerUntilEnd({ age = '20', x1 = 'no' } = {}) {
  write('email', 'ana@example.com');
  write('age', age);
  await next();
  if (Number(age) < 18) {
    pick('parent_consent');
    await next();
  }
  pick('consent');
  await next();
  write('N1', '5');
  write('N2', '2,5');
  await next();
  if ($('[name="F1"]')) {
    write('F1', 'Something');
    await next();
  }
  pick('X1', x1);
}

beforeEach(() => {
  google = fakeGoogle();
  google.setup();
  storage = { sessionStorage: {}, localStorage: {} };
  network = null;
});

test('Before, from start to end', async () => {
  await open('before/');
  await answerUntilEnd({ x1: 'yes' });
  await next();
  assert.match(text(), /Your answers are in/);
  assert.match(text('.support'), /Support note/);
  assert.partialDeepStrictEqual(google.rows()[0], { language: 'en', phase: 'Baseline', email: 'ana@example.com', age: 20, N1: 5, N2: 2.5, X1: 'yes' });
  assert.doesNotMatch(JSON.stringify(Object.entries(page.sessionStorage)), /ana@/, 'answers are cleared');
});

test('After on Day 7 in Spanish asks F1, and Day 14 does not', async () => {
  await open('after/?day=7&lang=es');
  assert.equal(page.document.documentElement.lang, 'es');
  await answerUntilEnd();
  await next();
  assert.match(text(), /Ya tenemos tus respuestas/);
  await open('after/?day=14&lang=es');
  await answerUntilEnd();
  await next();
  assert.deepEqual(google.rows().map(({ phase, language, F1 }) => [phase, language, F1]), [['Day7', 'es', 'Something'], ['Day14', 'es', '']]);
});

test('After without a day in the link asks for it, and remembers it in the address', async () => {
  await open('after/');
  assert.match(text(), /Which day is it/);
  [...page.document.querySelectorAll('main button')].find((button) => button.textContent === 'Day 14').click();
  assert.match(page.location.search, /day=14/);
  await reload();
  assert.match(text(), /Day 14 · Section 1/);
});

test('under 18 sees parental consent first', async () => {
  await open('before/');
  write('email', 'ana@example.com');
  write('age', '16');
  await next();
  assert.ok($('[name="parent_consent"]'));
  await next();
  assert.match(text('.problem'), /needs an answer/, 'it cannot be skipped');
});

test('a reload keeps the section, the answers and the language', async () => {
  await open('before/');
  write('email', 'ana@example.com');
  write('age', '20');
  await next();
  pick('consent');
  await next();
  write('N1', '5');
  $('.languages [value="es"]').click();
  await reload();
  assert.equal($('[name="N1"]').value, '5');
  assert.match(text('.eyebrow'), /Sección 3/);
  page.document.querySelector('.actions .link').click();
  assert.equal($('[name="consent"]').checked, true);
});

test('N2 above N1 is explained and stops the form', async () => {
  await open('before/');
  write('email', 'ana@example.com');
  write('age', '20');
  await next();
  pick('consent');
  await next();
  write('N1', '3');
  write('N2', '4');
  await next();
  assert.match(text('#N2-problem'), /cannot be more than 3/);
  assert.equal($('[name="N2"]').getAttribute('aria-invalid'), 'true');
  write('N2', '3');
  assert.equal(text('#N2-problem'), '', 'the message goes away once it is right');
});

test('a failed submission keeps every answer, and trying again after a reload makes one row', async () => {
  await open('before/');
  await answerUntilEnd();
  // The worst case: the row was saved, but the reply got lost.
  network = async (body) => {
    google.post(body);
    throw new TypeError('Failed to fetch');
  };
  await next();
  assert.match(text('.failure'), /They are still here/);
  assert.equal(google.rows().length, 1);
  network = null;
  await reload();
  assert.equal($('[name="X1"][value="no"]').checked, true);
  await next();
  assert.match(text(), /Your answers are in/);
  assert.equal(google.rows().length, 1);
});

test('each kind of failure has its own words', async () => {
  await open('before/');
  await answerUntilEnd();
  for (const [body, words] of [['{"result":"busy"}', /Wait a minute/], ['{"result":"invalid"}', /could not accept/], ['{"result":"error"}', /on our side/], ['<html>', /connection/]]) {
    network = async () => new Response(body);
    await next();
    assert.match(text('.failure'), words);
  }
});

test('pressing send twice sends once', async () => {
  await open('before/');
  await answerUntilEnd();
  let sent = 0;
  network = (body) => new Promise((resolve) => setTimeout(() => resolve(new Response(google.post(body))), 5, sent++));
  $('button[type="submit"]').click();
  $('button[type="submit"]').click();
  await settled();
  assert.equal(sent, 1);
});

test('answers with markup stay text', async () => {
  await open('after/?day=7');
  await answerUntilEnd();
  page.document.querySelector('.actions .link').click();
  write('F1', '</textarea><img src=x>');
  await reload();
  assert.equal($('[name="F1"]').value, '</textarea><img src=x>');
  assert.equal($('main img'), null);
});
