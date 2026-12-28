// What the browser remembers. Answers stay in sessionStorage: they survive a reload, and go away with
// the tab, because they include health information and phones and computers get shared.
// Some browsers refuse storage. The form then still works, but a reload starts over.

function read(store, key) {
  try {
    return JSON.parse(window[store].getItem(key));
  } catch {
    return null;
  }
}

function write(store, key, value) {
  try {
    if (value === null) window[store].removeItem(key);
    else window[store].setItem(key, JSON.stringify(value));
  } catch {
    // Nothing to do: see above.
  }
}

const draftKey = (form, phase) => `projectnow:${form}:${phase}`;

export const loadDraft = (form, phase) => read('sessionStorage', draftKey(form, phase));
export const saveDraft = (form, phase, draft) => write('sessionStorage', draftKey(form, phase), draft);

export const loadLanguage = () => read('localStorage', 'projectnow:language');
export const saveLanguage = (language) => write('localStorage', 'projectnow:language', language);
