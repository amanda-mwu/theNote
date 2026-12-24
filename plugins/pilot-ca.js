const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

// Without <certificates src="system"/>: this app talks to the pilot server and to nobody else.
const RULES = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="@raw/pilot_ca" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

/** The home pilot's app: trusts only the certificate authority of its own server and never speaks without encryption. */
module.exports = (config, { certificate }) => {
  const withFiles = withDangerousMod(config, ['android', (project) => {
    const res = join(project.modRequest.platformProjectRoot, 'app/src/main/res');
    for (const [folder, name, text] of [['raw', 'pilot_ca.pem', certificate], ['xml', 'pilot_network.xml', RULES]]) {
      mkdirSync(join(res, folder), { recursive: true });
      writeFileSync(join(res, folder, name), text);
    }
    return project;
  }]);
  return withAndroidManifest(withFiles, (project) => {
    const application = project.modResults.manifest.application?.[0];
    const name = 'android:networkSecurityConfig';
    // Someone else's rules would win or lose silently. Better no app than one that trusts too much.
    if (!application || application.$[name]) throw new Error('pilot-ca: the Android manifest looks different, look at plugins/pilot-ca.js');
    application.$[name] = '@xml/pilot_network';
    return project;
  });
};
