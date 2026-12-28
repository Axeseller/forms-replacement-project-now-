// Draws the form, one section at a time. No framework: a section is small, so it is redrawn whole.
import { content } from './content.js';
import { problems, problemWith, visibleAnswers, visibleSections } from './rules.js';
import { send } from './send.js';
import { loadDraft, loadLanguage, saveDraft, saveLanguage } from './storage.js';
import { ui } from './ui.js';

const params = new URLSearchParams(location.search);
const main = document.querySelector('main');
const formName = document.body.dataset.form; // before, after, or nothing on the first page
const form = content.forms[formName];
const isDraft = JSON.stringify(content).includes('"pending":true');

let language = [params.get('lang'), loadLanguage(), navigator.language.slice(0, 2)].find((one) => one in ui) ?? 'en';
let phase = null;
let draft = null;
let sending = false;
/** Name of a message under `failed`, after a try that did not work. */
let failure = null;

const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);
const words = () => ui[language];
const say = (text) => text[language];

/** Makes an element. Text always goes in as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

// ── State ────────────────────────────────────────────────────────────────────

const emptyDraft = () => ({ id: crypto.randomUUID(), answers: {}, step: 0, done: false });
const save = () => saveDraft(formName, phase, draft);
const steps = () => visibleSections(content, formName, phase, draft.answers);

function openPhase(value) {
  phase = value;
  draft = loadDraft(formName, phase) ?? emptyDraft();
}

function setAnswer(id, value) {
  draft.answers[id] = value;
  save();
}

/** Moves to a section, and gives the phone's back button something to go back to. */
function goTo(step, { push = true } = {}) {
  draft.step = Math.max(0, Math.min(step, steps().length - 1));
  failure = null;
  save();
  if (push) history.pushState({ step: draft.step }, '');
  render();
  focusHeading();
}

function focusHeading() {
  scrollTo(0, 0);
  main.querySelector('h1')?.focus({ preventScroll: true });
}

// ── Questions ────────────────────────────────────────────────────────────────

const paragraphs = (text) => say(text).split('\n\n').map((part) => h('p', {}, part));

function describe(id, question, problem) {
  const notes = [];
  if (question.hint) notes.push(h('p', { class: 'hint', id: `${id}-hint` }, say(question.hint)));
  const limit = question.notMoreThan && draft.answers[question.notMoreThan];
  notes.push(
    h('p', { class: 'problem', id: `${id}-problem`, 'aria-live': 'polite' }, problem ? fill(words().problems[problem], { limit }) : ''),
  );
  return { notes, describedBy: `${question.hint ? `${id}-hint ` : ''}${id}-problem` };
}

/** Clears the red text as soon as the answer is right, without drawing the section again. */
function settle(id) {
  const box = main.querySelector(`[data-question="${id}"]`);
  if (!box.classList.contains('wrong') || problemWith(content.questions[id], draft.answers[id], draft.answers)) return;
  box.classList.remove('wrong');
  box.querySelector('.problem').textContent = '';
  box.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
}

function choices(id, question, invalid, describedBy) {
  const many = question.type === 'multi';
  const chosen = [].concat(draft.answers[id] ?? []);
  const change = (value, checked) => {
    if (!many) setAnswer(id, value);
    else {
      const now = new Set(draft.answers[id] ?? []);
      checked ? now.add(value) : now.delete(value);
      // In the order of the list, so the Sheet always reads the same.
      setAnswer(id, question.options.map((option) => option.value).filter((option) => now.has(option)));
    }
    settle(id);
  };
  return h(
    'div',
    { class: question.layout === 'row' ? 'choices row' : 'choices' },
    question.options.map((option) =>
      h(
        'label',
        { class: 'choice' },
        h('input', {
          type: many ? 'checkbox' : 'radio',
          name: id,
          value: option.value,
          checked: chosen.includes(option.value),
          'aria-invalid': invalid,
          'aria-describedby': describedBy,
          onchange: (event) => change(option.value, event.target.checked),
        }),
        h('span', {}, say(option.label)),
      ),
    ),
  );
}

const INPUT_ATTRIBUTES = {
  email: { type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false' },
  // Not type="number": there a comma or a stray letter reads as empty, and scrolling changes the value.
  number: { type: 'text', autocomplete: 'off', inputmode: 'decimal' },
  text: { type: 'text', autocomplete: 'off' },
  longtext: { rows: 4, autocomplete: 'off' },
};

/** "2,5" is how many people here write it. What is not a number stays text, and the rules refuse it. */
function parseNumber(text) {
  const clean = text.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : text.trim();
}

function field(id, question, invalid, describedBy) {
  const isLong = question.type === 'longtext';
  const value = draft.answers[id] ?? '';
  const input = h(isLong ? 'textarea' : 'input', {
    ...INPUT_ATTRIBUTES[question.type],
    id,
    name: id,
    value: isLong ? undefined : value,
    'aria-invalid': invalid,
    'aria-describedby': describedBy,
    'aria-required': question.required,
    oninput: ({ target }) => {
      setAnswer(id, question.type === 'number' ? parseNumber(target.value) : question.type === 'email' ? target.value.trim() : target.value);
      settle(id);
    },
  });
  if (isLong) input.value = value;
  return input;
}

function drawQuestion(id, problem) {
  const question = content.questions[id];
  const { notes, describedBy } = describe(id, question, problem);
  const invalid = problem ? 'true' : undefined;
  const optional = !question.required && h('span', { class: 'optional' }, ` ${words().optional}`);
  const attributes = { class: `question${problem ? ' wrong' : ''}`, 'data-question': id };

  if (question.type === 'consent') {
    const box = h('input', {
      type: 'checkbox',
      name: id,
      value: 'yes',
      checked: draft.answers[id] === 'yes',
      'aria-invalid': invalid,
      'aria-describedby': describedBy,
      onchange: ({ target }) => {
        setAnswer(id, target.checked ? 'yes' : '');
        settle(id);
      },
    });
    return h(
      'div',
      attributes,
      question.body && h('div', { class: 'terms' }, paragraphs(question.body)),
      h('label', { class: 'choice' }, box, h('span', {}, say(question.label))),
      notes,
    );
  }
  if (question.type === 'choice' || question.type === 'multi') {
    return h('fieldset', attributes, h('legend', {}, say(question.label), optional), choices(id, question, invalid, describedBy), notes);
  }
  return h('div', attributes, h('label', { for: id }, say(question.label), optional), field(id, question, invalid, describedBy), notes);
}

// ── Screens ──────────────────────────────────────────────────────────────────

/** The sun rises over the horizon as the sections go by. Only the last screen uses `dawn`. */
function moveSun(share) {
  document.documentElement.style.setProperty('--rise', String(share));
  document.body.classList.toggle('dawn', share === 1);
}

const heading = (text) => h('h1', { tabindex: '-1' }, text);

function drawHome() {
  moveSun(0.35);
  const link = (name) =>
    h('a', { class: 'button quiet', href: `${name}/?lang=${language}` }, say(content.forms[name].title));
  return [heading(words().homeTitle), h('p', { class: 'lede' }, words().homeBody), h('nav', { class: 'actions' }, link('before'), link('after'))];
}

function drawPhaseChoice() {
  moveSun(0);
  const choose = (value) => {
    openPhase(value);
    // In the address too, so a reload comes back to this check-in.
    const next = new URLSearchParams(location.search);
    next.set('day', value.replace('Day', ''));
    history.pushState({ step: draft.step }, '', `?${next}`);
    render();
    focusHeading();
  };
  return [
    heading(words().chooseTitle),
    h('p', { class: 'lede' }, words().chooseBody),
    h('div', { class: 'actions' }, form.phases.map((one) => h('button', { type: 'button', class: 'button quiet', onclick: () => choose(one.value) }, say(one.label)))),
  ];
}

function drawDone() {
  moveSun(1);
  const again = () => {
    draft = emptyDraft();
    goTo(0);
  };
  return [
    heading(words().doneTitle),
    h('p', { class: 'lede' }, words().doneBody),
    h('section', { class: 'support' }, h('h2', {}, say(content.support.title)), paragraphs(content.support.body)),
    h('button', { type: 'button', class: 'link', onclick: again }, words().again),
  ];
}

function drawSection(found = {}) {
  const all = steps();
  draft.step = Math.min(draft.step, all.length - 1);
  const section = all[draft.step];
  const last = draft.step === all.length - 1;
  moveSun(draft.step / all.length);
  const label = sending ? words().sending : !last ? words().next : failure ? words().retry : words().submit;

  return [
    h('p', { class: 'eyebrow' }, `${say(form.phases.length > 1 ? form.phases.find(({ value }) => value === phase).label : form.title)} · ${fill(words().progress, { step: draft.step + 1, total: all.length })}`),
    heading(say(content.sections[section.id].title)),
    content.sections[section.id].intro && paragraphs(content.sections[section.id].intro),
    h(
      'form',
      { novalidate: true, onsubmit: (event) => submitSection(event, section, last) },
      section.questions.map((id) => drawQuestion(id, found[id])),
      // People never see this field. Bots that fill in every field give themselves away.
      h('div', { class: 'extra', 'aria-hidden': 'true' }, h('input', { name: 'extra', tabindex: '-1', autocomplete: 'off' })),
      h('div', { class: 'failure', role: 'alert' }, failure ? words().failed[failure] : ''),
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'submit', class: 'button', 'aria-disabled': sending ? 'true' : undefined }, label),
        draft.step > 0 && h('button', { type: 'button', class: 'link', onclick: () => !sending && goTo(draft.step - 1) }, words().back),
      ),
    ),
  ];
}

/** Draws the section again with its problems, and puts the cursor on the first one. */
function showProblems(found) {
  main.replaceChildren(...drawSection(found).flat().filter(Boolean));
  const first = main.querySelector('.wrong');
  first?.querySelector('input, textarea')?.focus({ preventScroll: true });
  first?.scrollIntoView({ block: 'center' });
}

async function submitSection(event, section, last) {
  event.preventDefault();
  if (sending) return;
  const extra = event.target.elements.extra.value;
  const found = problems(content, formName, phase, draft.answers);
  if (section.questions.some((id) => found[id])) return showProblems(found);
  if (!last) return goTo(draft.step + 1);

  // An earlier section can still have a problem, for example after a change to the age.
  const wrong = steps().findIndex(({ questions }) => questions.some((id) => found[id]));
  if (wrong !== -1) {
    goTo(wrong);
    return showProblems(found);
  }

  sending = true;
  failure = null;
  render();
  // The same id on every try, also after a reload: the script saves each id once.
  const result = await send({
    id: draft.id,
    form: formName,
    phase,
    language,
    answers: visibleAnswers(content, formName, phase, draft.answers),
    ...(extra && { extra }),
  });
  sending = false;
  if (result === 'ok') {
    draft = { ...emptyDraft(), done: true };
    save();
    render();
    focusHeading();
  } else {
    failure = result;
    render();
    main.querySelector('.failure').scrollIntoView({ block: 'center' });
  }
}

function render() {
  document.documentElement.lang = language;
  document.title = form ? fill(words().documentTitle, { form: say(form.title) }) : 'ProjectNow';
  document.querySelector('.draft').textContent = isDraft ? words().draft : '';
  document.querySelector('.languages').setAttribute('aria-label', words().language);
  document.querySelectorAll('.languages button').forEach((button) => button.setAttribute('aria-pressed', String(button.value === language)));

  const screen = !form ? drawHome() : !draft ? drawPhaseChoice() : draft.done ? drawDone() : drawSection();
  main.replaceChildren(...screen.flat().filter(Boolean));
  main.setAttribute('aria-busy', String(sending));
}

// ── Start ────────────────────────────────────────────────────────────────────

document.querySelectorAll('.languages button').forEach((button) =>
  button.addEventListener('click', () => {
    language = button.value;
    saveLanguage(language);
    render();
  }),
);

/** The After form takes its phase from the link (?day=7 or ?day=14), and otherwise asks. */
function phaseFromAddress() {
  if (form.phases.length === 1) return form.phases[0].value;
  const day = new URLSearchParams(location.search).get('day');
  return form.phases.find(({ value }) => value === `Day${day}`)?.value ?? null;
}

addEventListener('popstate', ({ state }) => {
  if (!form || sending || draft?.done) return;
  const wanted = phaseFromAddress();
  if (!wanted) {
    phase = null;
    draft = null;
    return render();
  }
  if (wanted !== phase) openPhase(wanted);
  goTo(state?.step ?? 0, { push: false });
});

if (form && phaseFromAddress()) {
  openPhase(phaseFromAddress());
  if (!history.state) history.replaceState({ step: draft.step }, '');
}
render();
