// Receives answers from the form and adds one row each to a private Sheet. Setup: README.md.
//
// This address is public. So it never returns an answer, never says whether someone answered before,
// and checks everything again with the rules in Generated.gs.

const TAB = 'Answers';
const FIRST_COLUMNS = ['timestamp', 'language', 'phase'];
/** Last, so the columns before it can be copied into the tracker. */
const ID_COLUMN = 'submission_id';
const ALL_COLUMNS = [...FIRST_COLUMNS, ...SCHEMA.columns, ID_COLUMN];

const MAX_BYTES = 30 * 1024;
const WINDOW_SECONDS = 10 * 60;
/** Room for a whole cohort answering at the same moment. */
const MAX_IN_WINDOW = 200;
const MAX_PER_EMAIL = 6;

function doPost(event) {
  try {
    return reply(receive(event));
  } catch (error) {
    // Only our own messages. An answer never goes into the log.
    console.error(error instanceof Refusal ? error.message : 'Could not save an answer.');
    return reply(error instanceof Refusal ? error.message : 'error');
  }
}

/** Opening the address in a browser shows this and nothing else. */
function doGet() {
  return reply('post_only');
}

class Refusal extends Error {}

const reply = (result) =>
  ContentService.createTextOutput(JSON.stringify({ result })).setMimeType(ContentService.MimeType.JSON);

function receive(event) {
  const body = event && event.postData ? event.postData.contents : '';
  if (!body || body.length > MAX_BYTES) throw new Refusal('invalid');

  let submission;
  try {
    submission = JSON.parse(body);
  } catch (error) {
    throw new Refusal('invalid');
  }
  // `extra` is a field people cannot see. Only a bot fills it in.
  if (!isValidSubmission(SCHEMA, submission) || submission.extra) throw new Refusal('invalid');

  // One at a time, so that two tries of the same answer cannot both be written.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20 * 1000)) throw new Refusal('busy');
  try {
    const sheet = openTab();
    const columns = columnNumbers(sheet);
    if (alreadySaved(sheet, columns[ID_COLUMN], submission.id)) return 'ok';
    limit(`email:${submission.answers.email.toLowerCase()}`, MAX_PER_EMAIL);
    limit('all', MAX_IN_WINDOW);
    addRow(sheet, columns, submission);
    return 'ok';
  } finally {
    lock.releaseLock();
  }
}

function openTab() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID is missing.');
  const sheet = SpreadsheetApp.openById(id).getSheetByName(TAB);
  if (!sheet) throw new Error('Run setup first.');
  return sheet;
}

/** Finds columns by their name, so the team can move them or add their own. */
function columnNumbers(sheet) {
  const width = sheet.getLastColumn();
  const names = width ? sheet.getRange(1, 1, 1, width).getValues()[0] : [];
  const numbers = {};
  for (const name of ALL_COLUMNS) {
    const index = names.indexOf(name);
    if (index === -1) throw new Error(`Column ${name} is missing. Run setup.`);
    numbers[name] = index + 1;
  }
  return numbers;
}

function alreadySaved(sheet, column, id) {
  const rows = sheet.getLastRow() - 1;
  if (rows < 1) return false;
  return sheet.getRange(2, column, rows, 1).createTextFinder(id).matchEntireCell(true).findNext() !== null;
}

/** Counts tries for ten minutes. Google does not tell a script who is calling, so there is no limit per visitor. */
function limit(key, most) {
  const cache = CacheService.getScriptCache();
  const digest = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key));
  const slot = `${Math.floor(Date.now() / 1000 / WINDOW_SECONDS)}:${digest}`;
  const count = Number(cache.get(slot) || 0) + 1;
  if (count > most) throw new Refusal('busy');
  cache.put(slot, String(count), WINDOW_SECONDS);
}

/**
 * Sheets reads a cell that starts with "=" as a formula, and turns "1/2" into a date. A leading
 * apostrophe marks text as text. Sheets hides it.
 */
const asCell = (value) => {
  if (value === undefined) return '';
  if (typeof value === 'number') return value;
  return `'${Array.isArray(value) ? value.join(', ') : value}`;
};

function addRow(sheet, columns, { id, language, phase, answers }) {
  const cells = Object.assign({}, answers, { language, phase, [ID_COLUMN]: id });
  cells.email = cells.email.toLowerCase();

  const row = Array(Math.max(...Object.values(columns))).fill('');
  for (const name of ALL_COLUMNS) row[columns[name] - 1] = asCell(cells[name]);
  row[columns.timestamp - 1] = new Date();

  if (sheet.getLastRow() >= sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), 500);
    highlightFollowUps(sheet);
  }
  const range = sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length);
  range.setValues([row]);
  SpreadsheetApp.flush();
  // Should never happen. If text did become a formula, it must not stay.
  if (range.getFormulas()[0].some(Boolean)) {
    range.clearContent();
    throw new Error('A cell became a formula.');
  }
}

/**
 * Run this by hand once, and again after the questions change. It makes the tab, its columns and the
 * highlight. It never removes or moves a column that is already there.
 */
function setup() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Add SHEET_ID in Project Settings, Script Properties.');
  const file = SpreadsheetApp.openById(id);
  const sheet = file.getSheetByName(TAB) || file.insertSheet(TAB);

  if (sheet.getLastRow() < 2) {
    // No answers yet, so the order of the column map can be written from scratch.
    if (sheet.getLastColumn()) sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
    sheet.getRange(1, 1, 1, ALL_COLUMNS.length).setValues([ALL_COLUMNS]);
  } else {
    const names = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const missing = ALL_COLUMNS.filter((name) => !names.includes(name));
    if (missing.length) sheet.getRange(1, names.length + 1, 1, missing.length).setValues([missing]);
  }
  sheet.setFrozenRows(1);
  highlightFollowUps(sheet);
}

/** Recognizes the rules made below, to leave the team's own ones alone. */
const isOurs = (rule) => {
  const condition = rule.getBooleanCondition();
  return Boolean(condition) && /^=\$[A-Z]+2="\w+"$/.test(String(condition.getCriteriaValues()[0]));
};

/** Colors the whole row, and the answer itself more strongly. */
function highlightFollowUps(sheet) {
  const columns = columnNumbers(sheet);
  const rules = sheet.getConditionalFormatRules().filter((rule) => !isOurs(rule));
  for (const [name, question] of Object.entries(SCHEMA.questions)) {
    if (!question.followUp) continue;
    const letter = sheet.getRange(1, columns[name]).getA1Notation().replace(/\d/g, '');
    const formula = `=$${letter}2="${question.followUp}"`;
    const rule = (range, color, bold) =>
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setBackground(color).setBold(bold).setRanges([range]).build();
    const rows = sheet.getMaxRows() - 1;
    rules.push(rule(sheet.getRange(2, columns[name], rows, 1), '#E2723B', true));
    rules.push(rule(sheet.getRange(2, 1, rows, sheet.getLastColumn()), '#FBE3D6', false));
  }
  sheet.setConditionalFormatRules(rules);
}
