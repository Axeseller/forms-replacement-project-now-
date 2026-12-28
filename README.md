# Project Now forms

The Before and After forms of the Challenge, in English and Spanish. A static site on GitHub Pages. Each
submission becomes one row in a private Google Sheet, through a small Google Apps Script.

**This is a draft.** The questions document was not available when it was built. Every text that must come from
it reads `[...: exact wording pending]`, and the site shows a draft notice until all of them are replaced.

| Page | Phase in the Sheet | Address, once Pages is on |
| --- | --- | --- |
| Before | Baseline | `https://axeseller.github.io/forms-replacement-project-now-/before/` |
| After, Day 7 | Day7 | `https://axeseller.github.io/forms-replacement-project-now-/after/?day=7` |
| After, Day 14 | Day14 | `https://axeseller.github.io/forms-replacement-project-now-/after/?day=14` |

Without `?day=`, After asks which day it is. Add `lang=es` or `lang=en` to choose the language in a link.

## How it works

```
docs/            the site, exactly as GitHub Pages serves it. There is no build step.
  content.js     every question, ID, scale, section and column. This is the file to edit.
  rules.js       what is required, what shows when, what is valid.
  app.js         draws one section at a time and sends the answers.
  config.js      the address of the Google script.
apps-script/     the Google script.
  Code.gs        checks a submission and adds a row.
  Generated.gs   made from content.js and rules.js by `npm run build`.
```

The rules run twice: in the browser to help the person, and in the script because anyone can send data straight
to a public address. Both run the same `rules.js`, so they cannot drift apart.

## Set up the Sheet and the script

Do this signed in as the Project Now Google account. It owns the answers.

1. Make a new Google Sheet. Keep it private. Copy its ID: the long part of its address between `/d/` and `/edit`.
2. Open https://script.google.com and make a new project.
3. In Project Settings, turn on "Show appsscript.json". Then copy the three files of `apps-script/` into the project:
   `Code.gs`, `Generated.gs` and `appsscript.json`.
4. In Project Settings, Script Properties, add `SHEET_ID` with the ID from step 1. Never put it in this repository.
5. In the editor choose the function `setup` and press Run. Google asks for permission to edit your Sheets. The Sheet
   now has a tab called `Answers` with one column per question.
6. Deploy, New deployment, Web app. Execute as **Me**, access **Anyone**. Copy the address that ends in `/exec`.
7. Put that address in `docs/config.js`. It is not a secret: it only accepts answers.

After a later change to the script, use Deploy, Manage deployments, Edit, **New version**. That keeps the address.

## Turn on GitHub Pages

Settings, Pages, Deploy from a branch, `main`, folder `/docs`.

**Your own domain.** In the same place, fill in Custom domain, for example `form.example.com`. At your domain provider
add a `CNAME` record from `form` to `axeseller.github.io`. When GitHub has checked it, turn on Enforce HTTPS. Nothing in
the code changes: all paths are relative. Old links to `github.io` forward to the new address.

## Before launch

- [ ] The exact wording is in, and the draft notice is gone.
- [ ] Project Now has verified the phone number in the support note.
- [ ] Both forms were filled in on a real phone, in both languages, and the answers are in the right columns.
- [ ] An answer of `=1+1` in a text question shows up in the Sheet as text.
- [ ] A test "yes" on X1 colors its row.
- [ ] With the phone in airplane mode, sending shows an error and keeps the answers.
- [ ] The test rows are deleted from the Sheet.

## Change the questions

Everything is in `docs/content.js`. A question looks like this:

```js
Q1: {
  type: 'choice',            // email, number, text, longtext, choice, multi, consent
  required: true,
  label: { en: 'The question', es: 'La pregunta' },
  hint: { en: 'Optional help', es: 'Ayuda opcional' },
  options: [{ value: '1', label: { en: 'Never', es: 'Nunca' } }],
  layout: 'row',             // optional: a short scale side by side
  showIf: { phase: 'Day7' }, // optional, also { question: 'age', lessThan: 18 } or { question: 'Q0', equals: 'yes' }
},
```

`value` is what the Sheet stores, so it is the same in both languages. Add the ID to a section and to `columns`, in the
order of the tracker's column map. Then:

1. `npm run build`, which updates `apps-script/Generated.gs`.
2. `npm test`. It fails if a translation, a column or the build is missing.
3. Copy `Generated.gs` into the Google project, run `setup` again and deploy a new version. `setup` never removes a
   column or an answer.

## Good to know

- **Answers in the browser** last until they are sent or the tab is closed. They use `sessionStorage` on purpose:
  they include health information, and people share phones.
- **No duplicates:** each submission has a random ID, in the last column. A second try with the same ID adds nothing.
- **Limits:** at most 200 submissions every 10 minutes, and 6 per email. Google does not tell a script who is calling, so
  there is no limit per visitor. Someone determined can still send invented answers that look right.
- **The script never says** whether an email answered before. If someone fills in a form twice, there are two rows.
- **Scoring** and who can take part are not in this repository. They stay in the tracker.
- **Exports:** the protection against formulas is for Google Sheets. In a CSV opened with Excel, a text that starts with
  `=` can run again. Copy between Sheets instead.

## Work on it

`npm run dev` opens the site with the real script and a pretend Sheet in memory. `npm install` and `npm test` run
the checks. `test/phone.html` shows the pages at the width of a phone.
