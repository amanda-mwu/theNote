const { createHash } = require('node:crypto');
const { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join, relative } = require('node:path');
const { default: plist } = require('@expo/plist');
const { withDangerousMod, withInfoPlist, withXcodeProject } = require('expo/config-plugins');

const TARGET = 'MailboxExtension';
const EMBED = 'Embed Foundation Extensions';
const GROUPS = 'com.apple.security.application-groups';
const HOME = dirname(require.resolve('../modules/mailbox-widget/expo-module.config.json'));
const PICTURES = 'art/drawable-nodpi';

const differs = (what) => new Error(`mailbox-widget: ${what}, look at plugins/mailbox-widget.js`);
/** The same thing gets the same number every time, so a second run changes nothing. */
const numberOf = (name) => createHash('sha256').update(`mailbox-widget ${name}`).digest('hex').slice(0, 24).toUpperCase();
const quoted = (text) => `"${text}"`;
const list = (folder, ending) => (existsSync(join(HOME, folder)) ? readdirSync(join(HOME, folder)).filter((name) => name.endsWith(ending)).sort() : []);

/** Adds the widget to the Xcode project: a program of its own (an "extension") that travels inside the app. Its files stay where they are. */
function addExtension(project, { ios, bundleId, version, build, team }) {
  const { objects, rootObject } = project.hash.project;
  const section = (isa) => (objects[isa] ??= {});
  const put = (isa, name, value, comment = name) => {
    const key = numberOf(`${isa} ${name}`);
    section(isa)[key] = { isa, ...value };
    section(isa)[`${key}_comment`] = comment;
    return { value: key, comment };
  };
  const once = (entries, entry) => { if (!entries.some(({ value }) => value === entry.value)) entries.push(entry); };

  const root = section('PBXProject')[rootObject];
  const main = section('PBXGroup')[root?.mainGroup], products = section('PBXGroup')[root?.productRefGroup];
  const apps = Object.values(section('PBXNativeTarget')).filter(({ productType }) => productType === quoted('com.apple.product-type.application'));
  const [app] = apps;
  if (!main || !products || !root.targets || !root.attributes?.TargetAttributes || apps.length !== 1 || !app.buildPhases || !app.dependencies) throw differs('the Xcode project looks different');
  const settings = (section('XCConfigurationList')[app.buildConfigurationList]?.buildConfigurations ?? []).map(({ value }) => section('XCBuildConfiguration')[value]);
  const oldest = Object.fromEntries(settings.map((each) => [each.name, each.buildSettings.IPHONEOS_DEPLOYMENT_TARGET]));
  if (Object.keys(oldest).sort().join() !== 'Debug,Release' || !oldest.Debug || !oldest.Release) throw differs('the build settings of the app look different');

  const file = (path, type) => {
    const name = path.split('/').pop();
    return put('PBXFileReference', name, { lastKnownFileType: type, name: quoted(name), path: quoted(path), sourceTree: quoted('<group>') });
  };
  const swift = list('ios-widget', '.swift');
  if (swift.length === 0) throw differs('the Swift files of the widget are missing');
  if (list(PICTURES, '.webp').length === 0) throw differs('the pictures of the mailbox are missing');
  const sources = swift.map((name) => file(`ios-widget/${name}`, 'sourcecode.swift'));
  // The folder as a whole: a new picture needs no change here.
  const resources = [file(PICTURES, 'folder'), file('ios-widget/PrivacyInfo.xcprivacy', 'text.xml')];
  const product = put('PBXFileReference', `${TARGET}.appex`, {
    explicitFileType: quoted('wrapper.app-extension'), includeInIndex: 0, path: `${TARGET}.appex`, sourceTree: 'BUILT_PRODUCTS_DIR',
  });
  once(products.children, product);
  once(main.children, put('PBXGroup', TARGET, {
    children: [...sources, ...resources], name: TARGET, path: quoted(relative(ios, HOME).replaceAll('\\', '/')), sourceTree: quoted('<group>'),
  }));

  const phase = (isa, name, files, { settings: how, ...more } = {}) => put(isa, `${TARGET} ${name}`, {
    buildActionMask: 2147483647,
    files: files.map(({ value, comment }) => put('PBXBuildFile', `${comment} in ${name}`, { fileRef: value, fileRef_comment: comment, ...(how && { settings: how }) })),
    runOnlyForDeploymentPostprocessing: 0,
    ...more,
  }, name);
  const configuration = (name, more) => put('XCBuildConfiguration', `${TARGET} ${name}`, {
    buildSettings: {
      APPLICATION_EXTENSION_API_ONLY: 'YES',
      CLANG_ENABLE_MODULES: 'YES',
      CODE_SIGN_ENTITLEMENTS: `${TARGET}/${TARGET}.entitlements`,
      CODE_SIGN_STYLE: 'Automatic',
      CURRENT_PROJECT_VERSION: quoted(build),
      ...(team && { DEVELOPMENT_TEAM: team }),
      GENERATE_INFOPLIST_FILE: 'NO',
      INFOPLIST_FILE: `${TARGET}/Info.plist`,
      IPHONEOS_DEPLOYMENT_TARGET: oldest[name],
      LD_RUNPATH_SEARCH_PATHS: ['"$(inherited)"', '"@executable_path/Frameworks"', '"@executable_path/../../Frameworks"'],
      MARKETING_VERSION: quoted(version),
      PRODUCT_BUNDLE_IDENTIFIER: quoted(bundleId),
      PRODUCT_NAME: quoted('$(TARGET_NAME)'),
      SKIP_INSTALL: 'YES',
      SWIFT_VERSION: '5.0',
      TARGETED_DEVICE_FAMILY: quoted('1,2'),
      ...more,
    },
    name,
  }, name);
  const listName = `Build configuration list for PBXNativeTarget "${TARGET}"`;
  const configurations = put('XCConfigurationList', TARGET, {
    buildConfigurations: [
      configuration('Debug', { SWIFT_OPTIMIZATION_LEVEL: quoted('-Onone') }),
      configuration('Release', { SWIFT_COMPILATION_MODE: 'wholemodule', SWIFT_OPTIMIZATION_LEVEL: quoted('-O') }),
    ],
    defaultConfigurationIsVisible: 0,
    defaultConfigurationName: 'Release',
  }, listName);
  const target = put('PBXNativeTarget', TARGET, {
    buildConfigurationList: configurations.value, buildConfigurationList_comment: listName,
    buildPhases: [phase('PBXSourcesBuildPhase', 'Sources', sources), phase('PBXFrameworksBuildPhase', 'Frameworks', []), phase('PBXResourcesBuildPhase', 'Resources', resources)],
    buildRules: [],
    dependencies: [],
    name: TARGET,
    productName: TARGET,
    productReference: product.value, productReference_comment: product.comment,
    productType: quoted('com.apple.product-type.app-extension'),
  });
  once(root.targets, target);
  root.attributes.TargetAttributes[target.value] = { LastSwiftMigration: 1250 };

  // The app carries it, and is built after it. Put in before the scripts of the app: behind them Xcode sometimes finds a circle and stops.
  const carry = phase('PBXCopyFilesBuildPhase', EMBED, [product], {
    dstPath: quoted(''), dstSubfolderSpec: 13, name: quoted(EMBED), settings: { ATTRIBUTES: ['RemoveHeadersOnCopy'] },
  });
  const after = app.buildPhases.findIndex(({ value }) => section('PBXResourcesBuildPhase')[value]);
  if (after < 0) throw differs('the app has no resources');
  if (!app.buildPhases.some(({ value }) => value === carry.value)) app.buildPhases.splice(after + 1, 0, carry);
  const proxy = put('PBXContainerItemProxy', TARGET, {
    containerPortal: rootObject, containerPortal_comment: 'Project object', proxyType: 1, remoteGlobalIDString: target.value, remoteInfo: TARGET,
  }, 'PBXContainerItemProxy');
  once(app.dependencies, put('PBXTargetDependency', TARGET, {
    target: target.value, target_comment: TARGET, targetProxy: proxy.value, targetProxy_comment: proxy.comment,
  }, 'PBXTargetDependency'));
}

/**
 * iPhone: the mailbox on the home screen (docs/WIDGET.md). It and the app share one small folder and one entry of the Keychain, nothing else.
 * `server` and `publicKey`: whom the widget asks while the app is closed; without them it never asks. `cleartext`: the address may be http.
 * `minutes`: another time between two looks, for tests.
 */
module.exports = (config, { server, publicKey, cleartext = false, minutes } = {}) => {
  if (server && !server.startsWith('https://') && !cleartext) throw differs('the address of the server is not encrypted');
  const own = config.ios?.bundleIdentifier;
  if (!own) throw differs('the app has no bundle identifier');
  const bundleId = `${own}.mailbox`, group = `group.${own}`;
  const version = config.version ?? '1.0', build = config.ios.buildNumber ?? '1';

  const entitlements = { ...config.ios.entitlements };
  entitlements[GROUPS] = [...new Set([...(entitlements[GROUPS] ?? []), group])];
  // Here EAS looks for the programs it has to sign besides the app.
  const eas = config.extra?.eas, experimental = eas?.build?.experimental;
  const appExtensions = [
    ...(experimental?.ios?.appExtensions ?? []).filter(({ targetName }) => targetName !== TARGET),
    { targetName: TARGET, bundleIdentifier: bundleId, entitlements: { [GROUPS]: [group] } },
  ];
  const withNames = {
    ...config,
    ios: { ...config.ios, entitlements },
    extra: { ...config.extra, eas: { ...eas, build: { ...eas?.build, experimental: { ...experimental, ios: { ...experimental?.ios, appExtensions } } } } },
  };

  const withInfo = withInfoPlist(withNames, (info) => {
    info.modResults.MailboxAppGroup = group;
    return info;
  });
  const withFiles = withDangerousMod(withInfo, ['ios', (project) => {
    const folder = join(project.modRequest.platformProjectRoot, TARGET);
    const info = plist.parse(readFileSync(join(HOME, 'ios-widget/Info.plist'), 'utf8'));
    // Apple takes an extension only with the version of its app.
    Object.assign(info, { CFBundleDisplayName: config.name, CFBundleShortVersionString: version, CFBundleVersion: build, MailboxAppGroup: group });
    if (server && publicKey) Object.assign(info, { MailboxServer: server, MailboxPublicKey: publicKey });
    if (cleartext) info.NSAppTransportSecurity = { NSAllowsLocalNetworking: true };
    if (minutes) info.MailboxLookMinutes = minutes;
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'Info.plist'), plist.build(info));
    writeFileSync(join(folder, `${TARGET}.entitlements`), plist.build({ [GROUPS]: [group] }));
    return project;
  }]);
  return withXcodeProject(withFiles, (project) => {
    addExtension(project.modResults, { ios: project.modRequest.platformProjectRoot, bundleId, version, build, team: config.ios.appleTeamId });
    return project;
  });
};
