// The rules of the form, without any screen code. The site uses them to guide people, and the Google
// script runs the same file again, because anyone can send data straight to a public address.
// `npm run build` copies this file into apps-script/Generated.gs.

const MAX_LENGTH = { email: 254, text: 300, longtext: 3000 };
const EMAIL = /^[A-Za-z0-9][^\s@,;<>()"']*@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);

function applies(rule, phase, answers) {
  if (!rule) return true;
  if (rule.phase) return rule.phase === phase;
  const value = answers[rule.question];
  if (isEmpty(value)) return false;
  if ('lessThan' in rule) return Number(value) < rule.lessThan;
  return [].concat(value).includes(rule.equals);
}

/** The sections this person sees, each with the questions they see. */
export function visibleSections(content, form, phase, answers) {
  return content.forms[form].sections
    .filter((id) => applies(content.sections[id].showIf, phase, answers))
    .map((id) => ({
      id,
      questions: content.sections[id].questions.filter((q) => applies(content.questions[q].showIf, phase, answers)),
    }))
    .filter((section) => section.questions.length > 0);
}

/** What is wrong with one answer, as the name of a message, or null. */
export function problemWith(question, value, answers) {
  if (isEmpty(value)) return question.required ? 'required' : null;
  switch (question.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'number';
      if (question.integer && !Number.isInteger(value)) return 'integer';
      if (question.min !== undefined && value < question.min) return 'tooLow';
      if (question.max !== undefined && value > question.max) return 'tooHigh';
      const limit = question.notMoreThan && answers[question.notMoreThan];
      return typeof limit === 'number' && value > limit ? 'moreThan' : null;
    }
    case 'choice':
      return question.options.some((option) => option.value === value) ? null : 'option';
    case 'multi': {
      if (!Array.isArray(value) || new Set(value).size !== value.length) return 'option';
      return value.every((one) => question.options.some((option) => option.value === one)) ? null : 'option';
    }
    case 'consent':
      return value === 'yes' ? null : 'required';
    default:
      if (typeof value !== 'string') return 'text';
      if (value.length > MAX_LENGTH[question.type]) return 'tooLong';
      return question.type === 'email' && !EMAIL.test(value) ? 'email' : null;
  }
}

/** Problems by question ID. Hidden questions are not checked. */
export function problems(content, form, phase, answers) {
  const found = {};
  for (const section of visibleSections(content, form, phase, answers)) {
    for (const id of section.questions) {
      const problem = problemWith(content.questions[id], answers[id], answers);
      if (problem) found[id] = problem;
    }
  }
  return found;
}

/** Only the answers this person can see. An answer to a question that disappeared is left out. */
export function visibleAnswers(content, form, phase, answers) {
  const kept = {};
  for (const section of visibleSections(content, form, phase, answers)) {
    for (const id of section.questions) if (!isEmpty(answers[id])) kept[id] = answers[id];
  }
  return kept;
}

/** True only for a submission that this site could have sent. */
export function isValidSubmission(content, submission) {
  if (typeof submission !== 'object' || submission === null) return false;
  const { id, form, phase, language, answers } = submission;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return false;
  if (language !== 'en' && language !== 'es') return false;
  if (form !== 'before' && form !== 'after') return false;
  if (!content.forms[form].phases.some((one) => one.value === phase)) return false;
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) return false;
  if (Object.keys(problems(content, form, phase, answers)).length > 0) return false;
  const expected = visibleAnswers(content, form, phase, answers);
  return Object.keys(answers).every((key) => Object.prototype.hasOwnProperty.call(expected, key));
}
