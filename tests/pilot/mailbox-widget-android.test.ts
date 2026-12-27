/** The Android widget (docs/WIDGET.md): the settings that nothing on the screen shows. How it behaves was tried on a virtual phone (docs/QA_RESULTS.md). */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MAILBOX_COLORS } from '@/domain/catalog';
import { MAILBOX_LINE, mailboxLabel, type Mail } from '@/domain/mailbox';

const root = join(__dirname, '../..');
const home = join(root, 'modules/mailbox-widget/android');
const read = (path: string) => readFileSync(join(home, path), 'utf8');
const kotlin = (name: string) => read(`src/main/java/expo/modules/mailboxwidget/${name}.kt`);
const without = (text: string) => text.replace(/<!--[\s\S]*?-->/g, '');

it('no other app can speak to it, and the lock screen does not offer it', () => {
  const receivers = without(read('src/main/AndroidManifest.xml')).match(/<receiver[^>]*>/g)!;
  expect(receivers).toHaveLength(2);
  for (const receiver of receivers) expect(receiver).toContain('android:exported="false"');
  for (const size of ['small', 'medium']) {
    expect(read(`src/main/res/xml/mailbox_${size}.xml`)).toContain('android:widgetCategory="home_screen"');
    expect(read(`src/main/res/xml-v36/mailbox_${size}.xml`)).toContain('android:widgetCategory="home_screen|not_keyguard"');
    // What the list of widgets shows is never the state of the person.
    expect(read(`src/main/res/xml/mailbox_${size}.xml`)).toContain(`android:previewLayout="@layout/mailbox_${size}"`);
  }
  expect(kotlin('MailboxWidgets')).toContain('PendingIntent.FLAG_IMMUTABLE');
});

it('the record never leaves the phone, and the app asks for no new permission', () => {
  const store = kotlin('MailboxRecord');
  expect(store.match(/File\(context\.\w+/g)).toEqual(['File(context.noBackupFilesDir', 'File(context.noBackupFilesDir']);
  expect(readFileSync(join(root, 'app.config.ts'), 'utf8').split('blockedPermissions')[1]).toContain("'android.permission.FOREGROUND_SERVICE',");
});

it('the shrinker leaves alone what WorkManager makes by name; without that the app ends at its start', () => {
  expect(read('build.gradle')).toContain("consumerProguardFiles 'consumer-rules.pro'");
  for (const name of ['androidx.room.RoomDatabase', 'androidx.work.InputMerger', 'androidx.work.ListenableWorker']) {
    expect(read('consumer-rules.pro')).toMatch(new RegExp(`^-keep class \\* extends ${name.replaceAll('.', '\\.')} \\{ <init>\\(.*\\); \\}$`, 'm'));
  }
});

it('knows every word that the app writes, and no other', () => {
  const source = kotlin('MailboxRecord');
  const list = (name: string) => [...source.split(`val ${name} = setOf(`)[1]!.split(/"\s*\)/)[0]!.concat('"').matchAll(/"([^"]+)"/g)].map(([, word]) => word);
  const mails = Object.keys({
    empty: 0, note: 0, notes: 0, question: 0, questions: 0, answer: 0, answers: 0, note_question: 0, note_answer: 0, question_answer: 0, everything: 0,
  } satisfies Record<Mail, 0>) as Mail[];
  expect(list('MAIL')).toEqual(mails);
  expect(list('COLORS')).toEqual(MAILBOX_COLORS.map(({ id }) => id));
  expect(list('LOOKS')).toEqual(['system', 'light', 'dark']);
  expect(list('LINES').sort()).toEqual(Object.values(MAILBOX_LINE).sort());
  const label = new RegExp(`^${/Regex\("(.+)"\)/.exec(source)![1]}$`);
  for (const mail of mails) expect(mailboxLabel(mail)).toMatch(label);
});

it('has a picture for the day and one for the night', () => {
  const pictures = readdirSync(join(home, '../art/drawable-nodpi')).map((name) => name.replace('.webp', ''));
  for (const [folder, look] of [['values', 'light'], ['values-night', 'dark']] as const) {
    const all = [...read(`src/main/res/${folder}/mailbox_pictures.xml`).matchAll(/name="(\w+)"[^>]*>@drawable\/(\w+)</g)];
    expect(all).toHaveLength(pictures.length / 2);
    for (const [, name, picture] of all) {
      expect(picture).toBe(`${name}_${look}`);
      expect(pictures).toContain(picture);
    }
  }
});
