/** The iPhone widget in the native project (docs/WIDGET.md). Whether it builds shows only on a Mac: .github/workflows/widget-ios.yml. */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { MAILBOX_COLORS } from '@/domain/catalog';
import { MAILBOX_LINE, mailboxLabel, type Mail } from '@/domain/mailbox';

type Entry = Record<string, unknown> & { value: string };
type Section = Record<string, Record<string, unknown>>;
interface Project { hash: { project: { objects: Record<string, Section>; rootObject: string } }; parseSync(): Project; writeSync(): string }
interface Extension { targetName: string; bundleIdentifier: string; entitlements: object }
interface Built {
  ios: { entitlements: Record<string, unknown> };
  extra: { kept?: boolean; eas: { projectId?: string; build: { experimental: { ios: { appExtensions: Extension[] } } } } };
  mods: { ios: Record<'xcodeproj' | 'infoPlist' | 'dangerous', (config: object) => Promise<{ modResults: unknown }>> };
}
const { project: open } = jest.requireActual<{ project: (path: string) => Project }>('xcode');
const { default: plist } = jest.requireActual<{ default: { parse: (text: string) => Record<string, unknown> } }>('@expo/plist');
const plugin = jest.requireActual<(config: object) => Built>('../../plugins/mailbox-widget.js');

const root = join(__dirname, '../..');
const home = join(root, 'modules/mailbox-widget');
const GROUPS = 'com.apple.security.application-groups';
const folder = mkdtempSync(join(tmpdir(), 'mailbox-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The Xcode project as this version of Expo writes it. */
const TEMPLATE = (() => {
  const all = gunzipSync(readFileSync(join(root, 'node_modules/expo/template.tgz'))).toString('utf8');
  const from = all.indexOf('// !$*UTF8*$!');
  return all.slice(from, all.indexOf('\0', from));
})();
const parse = (text: string) => {
  const file = join(folder, 'project.pbxproj');
  writeFileSync(file, text);
  return open(file).parseSync();
};
const configured = (id = 'dev.thenote.app.preview', more: object = {}) => plugin({ name: 'The Note (Preview)', slug: 'x', version: '0.1.0', ios: { bundleIdentifier: id }, ...more });
const run = async (text: string, config = configured()) => {
  const modRequest = { platformProjectRoot: join(root, 'ios'), nextMod: (c: unknown) => c };
  const { modResults } = await config.mods.ios.xcodeproj({ modRequest, modResults: parse(text) });
  return (modResults as Project).writeSync();
};
const read = (text: string) => {
  const { hash: { project: { objects, rootObject } } } = parse(text);
  const all = (isa: string) => Object.entries(objects[isa] ?? {}).filter(([key]) => !key.endsWith('_comment')).map(([key, value]) => ({ key, ...value }) as Record<string, unknown> & { key: string });
  const one = (isa: string, key: unknown) => all(isa).find((entry) => entry.key === key)!;
  const target = (name: string) => all('PBXNativeTarget').find((entry) => entry.name === name)!;
  const phase = (of: Record<string, unknown>, isa: string) => (of.buildPhases as Entry[]).map(({ value }) => one(isa, value)).filter(Boolean);
  const paths = (of: Record<string, unknown>) => (of.files as Entry[]).map(({ value }) => one('PBXFileReference', one('PBXBuildFile', value).fileRef).path);
  return { all, one, target, phase, paths, project: one('PBXProject', rootObject) };
};

it('adds a second program with the sources, the pictures and the privacy file, and the app carries it', async () => {
  const { all, one, target, phase, paths, project } = read(await run(TEMPLATE));
  const app = target('HelloWorld'), widget = target('MailboxExtension');
  expect(widget.productType).toBe('"com.apple.product-type.app-extension"');
  expect((project.targets as Entry[]).map(({ value }) => value)).toEqual([app.key, widget.key]);

  const swift = readdirSync(join(home, 'ios-widget')).filter((name) => name.endsWith('.swift')).sort();
  expect(swift).toContain('MailboxWidget.swift');
  expect(phase(widget, 'PBXSourcesBuildPhase').map(paths)).toEqual([swift.map((name) => `"ios-widget/${name}"`)]);
  expect(phase(widget, 'PBXResourcesBuildPhase').map(paths)).toEqual([['"art/drawable-nodpi"', '"ios-widget/PrivacyInfo.xcprivacy"']]);
  // Where these paths begin, seen from the folder ios.
  const group = all('PBXGroup').find((entry) => entry.name === 'MailboxExtension')!;
  expect(existsSync(join(root, 'ios', JSON.parse(group.path as string) as string, 'ios-widget/MailboxWidget.swift'))).toBe(true);
  expect((one('PBXGroup', project.mainGroup).children as Entry[]).some(({ value }) => value === group.key)).toBe(true);

  const [embed, ...more] = phase(app, 'PBXCopyFilesBuildPhase');
  expect(more).toEqual([]);
  expect(embed).toMatchObject({ dstSubfolderSpec: 13, name: '"Embed Foundation Extensions"' });
  expect(paths(embed!)).toEqual(['MailboxExtension.appex']);
  // Before the scripts of the app, behind its resources.
  const order = (app.buildPhases as Entry[]).map(({ value }) => value);
  expect(order.indexOf(embed!.key)).toBe(order.indexOf(phase(app, 'PBXResourcesBuildPhase')[0]!.key) + 1);
  // Built before the app.
  const [dependency] = app.dependencies as Entry[];
  const { target: first, targetProxy } = one('PBXTargetDependency', dependency!.value);
  expect(first).toBe(widget.key);
  expect(one('PBXContainerItemProxy', targetProxy).remoteGlobalIDString).toBe(widget.key);
});

it('builds it for the same phones as the app, with a name, a version and rights of its own', async () => {
  const { one, target } = read(await run(TEMPLATE));
  const settings = (name: string) => (one('XCConfigurationList', target(name).buildConfigurationList).buildConfigurations as Entry[])
    .map(({ value }) => one('XCBuildConfiguration', value).buildSettings as Record<string, unknown>);
  const widget = settings('MailboxExtension'), app = settings('HelloWorld');
  expect(widget).toHaveLength(2);
  widget.forEach((each, i) => {
    expect(each).toMatchObject({
      PRODUCT_BUNDLE_IDENTIFIER: '"dev.thenote.app.preview.mailbox"', INFOPLIST_FILE: 'MailboxExtension/Info.plist', APPLICATION_EXTENSION_API_ONLY: 'YES',
      CODE_SIGN_ENTITLEMENTS: 'MailboxExtension/MailboxExtension.entitlements', MARKETING_VERSION: '"0.1.0"', SKIP_INSTALL: 'YES',
    });
    expect(each.IPHONEOS_DEPLOYMENT_TARGET).toBe(app[i]!.IPHONEOS_DEPLOYMENT_TARGET);
  });
});

it('changes nothing more in a second run', async () => {
  const once = await run(TEMPLATE);
  expect(once).not.toBe(TEMPLATE);
  expect(await run(once)).toBe(once);
});

it('gives the app and the widget one folder to share, for each of the three apps, and tells EAS', async () => {
  for (const id of ['dev.thenote.app', 'dev.thenote.app.preview', 'dev.thenote.app.dev']) {
    const config = configured(id, { ios: { bundleIdentifier: id, entitlements: { other: true, [GROUPS]: ['group.older'] } }, extra: { kept: true, eas: { projectId: 'p' } } });
    const group = `group.${id}`;
    expect(config.ios.entitlements).toEqual({ other: true, [GROUPS]: ['group.older', group] });
    expect(config.extra).toMatchObject({ kept: true, eas: { projectId: 'p' } });
    const signed = [{ targetName: 'MailboxExtension', bundleIdentifier: `${id}.mailbox`, entitlements: { [GROUPS]: [group] } }];
    expect(config.extra.eas.build.experimental.ios.appExtensions).toEqual(signed);
    // Read again by somebody who starts from the finished configuration.
    expect(plugin(config).extra.eas.build.experimental.ios.appExtensions).toEqual(signed);

    const platformProjectRoot = join(folder, id);
    const modRequest = { platformProjectRoot, nextMod: (c: unknown) => c };
    expect((await config.mods.ios.infoPlist({ modRequest, modResults: { mine: 1 } })).modResults).toEqual({ mine: 1, MailboxAppGroup: group });
    await config.mods.ios.dangerous({ modRequest, modResults: null });
    const written = (name: string) => plist.parse(readFileSync(join(platformProjectRoot, 'MailboxExtension', name), 'utf8'));
    expect(written('MailboxExtension.entitlements')).toEqual({ [GROUPS]: [group] });
    expect(written('Info.plist')).toMatchObject({
      MailboxAppGroup: group, CFBundleShortVersionString: '0.1.0', CFBundleVersion: '1', CFBundleDisplayName: 'The Note (Preview)',
      CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)', NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
    });
  }
});

it('stops when the project looks different', async () => {
  for (const [part, other] of [
    ['productType = "com.apple.product-type.application"', 'productType = "com.apple.product-type.application.watchapp2"'],
    [/IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g, ''],
    ['13B07F8E1A680F5B00A75B9A /* Resources */,', ''],
    ['mainGroup = 83CBB9F61A601CBA00E9B192;', 'mainGroup = 83CBB9F61A601CBA00E9B193;'],
  ] as const) {
    const changed = TEMPLATE.replace(part, other);
    expect(changed).not.toBe(TEMPLATE);
    await expect(run(changed)).rejects.toThrow('look at plugins/mailbox-widget.js');
  }
  expect(() => plugin({ name: 'x', slug: 'x', ios: {} })).toThrow('look at plugins/mailbox-widget.js');
});

it('the widget knows the mail, the colors and the sentences of the app, and has a picture for each', () => {
  const swift = readFileSync(join(home, 'ios-widget/MailboxRecord.swift'), 'utf8');
  /** The texts of one list in Swift: `a, b = "c"` stands for a and c. */
  const values = (name: string) => [...new RegExp(`enum ${name}: String, CaseIterable \\{([^}]+)\\}`).exec(swift)![1]!.matchAll(/(\w+)(?: = "(\w+)")?(?=,|\s*\n)/g)]
    .map(([, word, text]) => text ?? word!);
  const mails = Object.keys({
    empty: 0, note: 0, notes: 0, question: 0, questions: 0, answer: 0, answers: 0, note_question: 0, note_answer: 0, question_answer: 0, everything: 0,
  } satisfies Record<Mail, 0>) as Mail[];
  expect(values('Mail')).toEqual(mails);
  const colors = MAILBOX_COLORS.map(({ id }) => id);
  expect([...values('Color')].sort()).toEqual([...colors].sort());
  for (const line of Object.values(MAILBOX_LINE)) expect(swift).toContain(`"${line}"`);
  for (const mail of mails) {
    expect(mailboxLabel(mail)).toMatch(/^Mailbox/);
    expect(mailboxLabel(mail).length).toBeLessThanOrEqual(80);
  }

  const names = ['light', 'dark'].flatMap((look) => [
    ...colors.flatMap((color) => ['closed', 'open'].map((door) => `mailbox_${color}_${door}_${look}.webp`)),
    ...mails.filter((mail) => mail !== 'empty').map((mail) => `mailbox_mail_${mail}_${look}.webp`),
  ]);
  expect(readdirSync(join(home, 'art/drawable-nodpi')).sort()).toEqual(names.sort());
});

it('the app and the widget look for the same file in the same place', () => {
  const [store, record] = [join(home, 'ios/MailboxStore.swift'), join(home, 'ios-widget/MailboxRecord.swift')].map((file) => readFileSync(file, 'utf8')) as [string, string];
  for (const file of [store, record]) expect(file).toContain('forInfoDictionaryKey: "MailboxAppGroup"');
  expect(store).toContain('"Library/Application Support"');
  expect(store).toContain('"mailbox.json"');
  expect(record).toContain('"Library/Application Support/mailbox.json"');
});
