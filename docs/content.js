// Everything people read or answer lives in this file: wording, question IDs, scales, sections and
// column order. After changing it, run `npm run build`, so the Google script knows the same questions.
//
// DRAFT. The questions document was not available when this was written. Whatever still has to come
// from it is marked with pending(). While one pending() is left, the site shows a draft notice.
// How to add a question is in README.md, "Change the questions".

/** Stands in for wording we do not have yet. */
const pending = (what) => ({
  en: `[${what}: exact wording pending]`,
  es: `[${what}: falta el texto exacto]`,
  pending: true,
});

const YES_NO = [
  { value: 'yes', label: { en: 'Yes', es: 'Sí' } },
  { value: 'no', label: { en: 'No', es: 'No' } },
];

const UNDER_18 = { question: 'age', lessThan: 18 };

/** Which sections each form has, in order. `phases` are the values of the phase column. */
const forms = {
  before: {
    title: { en: 'Before', es: 'Antes' },
    phases: [{ value: 'Baseline', label: { en: 'Before the Challenge', es: 'Antes del Reto' } }],
    sections: ['about', 'parent', 'consent', 'phone', 'checkin'],
  },
  after: {
    title: { en: 'After', es: 'Después' },
    phases: [
      { value: 'Day7', label: { en: 'Day 7', es: 'Día 7' } },
      { value: 'Day14', label: { en: 'Day 14', es: 'Día 14' } },
    ],
    sections: ['about', 'parent', 'consent', 'phone', 'day7', 'checkin'],
  },
};

const sections = {
  about: { title: { en: 'About you', es: 'Sobre ti' }, questions: ['email', 'age'] },
  parent: { title: pending('Parental consent title'), showIf: UNDER_18, questions: ['parent_consent'] },
  consent: { title: pending('Consent title'), questions: ['consent'] },
  phone: { title: pending('N section title'), questions: ['N1', 'N2'] },
  day7: { title: pending('F section title'), showIf: { phase: 'Day7' }, questions: ['F1'] },
  checkin: { title: pending('X section title'), questions: ['X1'] },
};

// Types: email, number, text, longtext, choice, multi, consent.
const questions = {
  email: { type: 'email', required: true, label: { en: 'Email', es: 'Correo electrónico' } },
  age: { type: 'number', required: true, integer: true, min: 1, max: 120, label: pending('Age question') },
  parent_consent: { type: 'consent', required: true, body: pending('Parental consent text'), label: pending('Parental consent box') },
  consent: { type: 'consent', required: true, body: pending('Consent text'), label: pending('Consent box') },
  N1: { type: 'number', required: true, min: 0, label: pending('N1') },
  N2: { type: 'number', required: true, min: 0, notMoreThan: 'N1', label: pending('N2') },
  F1: { type: 'longtext', required: true, label: pending('F1') },
  // followUp: a "yes" is highlighted in the Sheet, because the team follows up personally.
  X1: { type: 'choice', required: true, options: YES_NO, followUp: 'yes', label: pending('X1') },
};

/** Question columns in the Sheet, in the order of the column map. Timestamp, language and phase come first. */
const columns = ['email', 'age', 'parent_consent', 'consent', 'N1', 'N2', 'F1', 'X1'];

/** Shown after submitting. Project Now has to verify the phone number before launch. */
const support = {
  title: pending('Support note title'),
  body: pending('Support note text and phone number'),
};

export const content = { forms, sections, questions, columns, support };
