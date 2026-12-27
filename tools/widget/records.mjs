// The records for the pictures of the widget, written by the app's own code (src/domain/mailbox.ts): NAME, a tab, the record. An empty record:
// nobody is signed in. Neighbours always look different, so a widget that was not drawn again is noticed.
//   node tools/widget/records.mjs light|dark|all
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

// The sources leave out ".ts", which Node does not guess.
registerHooks({
  resolve: (name, context, next) => next(/^\.\.?\/[^.]+$/.test(name) && /\/src\//.test(context.parentURL ?? '') ? `${name}.ts` : name, context),
});
const { mailboxRecord } = await import('../../src/domain/mailbox.ts');
const { MAILBOX_COLORS } = await import('../../src/domain/catalog.ts');

/** Notes, questions, answers, several. */
const MAIL = {
  empty: [false, false, false, false], note: [true, false, false, false], notes: [true, false, false, true],
  question: [false, true, false, false], questions: [false, true, false, true], answer: [false, false, true, false], answers: [false, false, true, true],
  'note-question': [true, true, false, true], 'note-answer': [true, false, true, true], 'question-answer': [false, true, true, true], everything: [true, true, true, true],
};
const record = (mail, color = 'forest', look = 'system') => {
  const [notes, questions, answers, several] = MAIL[mail];
  return mailboxRecord({ notes, questions, answers, several }, color, look);
};

export function records(which) {
  const colors = MAILBOX_COLORS.map(({ id }) => id);
  if (which === 'all') return Object.keys(MAIL).flatMap((mail) => colors.flatMap((color) => ['system', 'light', 'dark'].map((look) => [`${mail}-${color}-${look}`, record(mail, color, look)])));
  const other = which === 'dark' ? 'light' : 'dark';
  return [
    ...Object.keys(MAIL).map((mail) => [mail, record(mail)]),
    ...colors.filter((id) => id !== 'forest').map((id) => [`everything-${id.replace('_', '-')}`, record('everything', id)]),
    [`note-${other}-by-choice`, record('note', 'forest', other)],
    ['signed-out', ''],
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const line of records(process.argv[2])) console.log(line.join('\t'));
