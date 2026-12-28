// A small stand-in for Google, to run the real Code.gs on a computer. It knows only what Code.gs uses.
// It copies two habits of Sheets that matter here: "=" starts a formula, and a leading apostrophe is hidden.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = (name) => readFileSync(new URL(`../apps-script/${name}`, import.meta.url), 'utf8');

class Sheet {
  cells = [];
  rules = [];
  maxRows = 1000;
  getMaxRows = () => this.maxRows;
  insertRowsAfter = (_row, count) => (this.maxRows += count);
  setFrozenRows() {}
  used = (row) => row?.some((cell) => cell.value !== '') ?? false;
  getLastRow = () => this.cells.findLastIndex(this.used) + 1;
  getLastColumn = () => Math.max(0, ...this.cells.map((row) => row.findLastIndex((cell) => cell.value !== '') + 1));
  getConditionalFormatRules = () => this.rules;
  setConditionalFormatRules = (rules) => (this.rules = rules);
  getRange(row, column, rows = 1, columns = 1) {
    if (row + rows - 1 > this.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    const each = (read) => Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => read(row - 1 + r, column - 1 + c)));
    const cell = (r, c) => this.cells[r]?.[c] ?? { value: '', formula: '' };
    const set = (r, c, input) => {
      this.cells[r] ??= [];
      for (let i = 0; i <= c; i++) this.cells[r][i] ??= { value: '', formula: '' };
      const isFormula = typeof input === 'string' && /^[=+]/.test(input);
      this.cells[r][c] = { value: typeof input === 'string' ? input.replace(/^'/, '') : input, formula: isFormula ? input : '' };
    };
    return {
      getValues: () => each((r, c) => cell(r, c).value),
      getFormulas: () => each((r, c) => cell(r, c).formula),
      setValues: (values) => void each((r, c) => set(r, c, values[r - row + 1][c - column + 1])),
      clearContent: () => void each((r, c) => set(r, c, '')),
      getA1Notation: () => `${String.fromCharCode(64 + column)}${row}`,
      createTextFinder: (text) => ({
        matchEntireCell: () => ({ findNext: () => (each((r, c) => cell(r, c).value).flat().includes(text) ? {} : null) }),
      }),
    };
  }
}

class RuleBuilder {
  whenFormulaSatisfied(formula) { this.formula = formula; return this; }
  setBackground(color) { this.color = color; return this; }
  setBold(bold) { this.bold = bold; return this; }
  setRanges() { return this; }
  build() { return { ...this, getBooleanCondition: () => ({ getCriteriaValues: () => [this.formula] }) }; }
}

export function fakeGoogle({ schema } = {}) {
  const tabs = {};
  const cache = new Map();
  const log = [];
  const state = { locked: false, properties: { SHEET_ID: 'test-sheet' } };
  const file = {
    getSheetByName: (name) => tabs[name] ?? null,
    insertSheet: (name) => (tabs[name] = new Sheet()),
  };
  const context = vm.createContext({
    console: { error: (message) => log.push(message) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => state.properties[name] ?? null }) },
    SpreadsheetApp: { openById: () => file, flush() {}, newConditionalFormatRule: () => new RuleBuilder() },
    CacheService: { getScriptCache: () => ({ get: (key) => cache.get(key) ?? null, put: (key, value) => cache.set(key, value) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !state.locked, releaseLock() {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_algorithm, text) => createHash('sha256').update(text).digest(),
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ setMimeType: () => ({ text }) }) },
  });
  let generated = source('Generated.gs');
  if (schema) generated = generated.replace(/const SCHEMA = [\s\S]*?\n};\n/, () => `const SCHEMA = ${JSON.stringify(schema)};\n`);
  vm.runInContext(`${generated}\n${source('Code.gs')}`, context);

  const run = (code) => vm.runInContext(code, context);
  return {
    state,
    log,
    cache,
    file,
    setup: () => run('setup()'),
    /** Sends a body the way a visitor's browser would, and gives back the whole answer as text. */
    post: (body) => {
      context.input = { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } };
      return run('doPost(input)').text;
    },
    get: () => run('doGet()').text,
    /** The rows under the header, as objects. */
    rows: () => {
      const [header, ...rows] = (tabs.Answers?.cells ?? []).filter((row) => row?.some((cell) => cell.value !== ''));
      return rows.map((row) => Object.fromEntries(header.map((name, index) => [name.value, row[index]?.value ?? ''])));
    },
    header: () => tabs.Answers.cells[0].map((cell) => cell.value),
    tab: () => tabs.Answers,
  };
}
