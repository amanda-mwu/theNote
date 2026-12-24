const { withAppDelegate } = require('expo/config-plugins');

const START = `didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
`;
const LINES = `    // iOS keeps the server's replies in a file that is not encrypted: letters, addresses, tokens. Not here, and nothing from before stays.
    URLCache.shared.removeAllCachedResponses()
    URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0)

`;

/** iPhone: no copy of the server's replies on the phone. Every connection of React Native and Expo takes the shared cache that is set here. */
module.exports = (config) =>
  withAppDelegate(config, (delegate) => {
    const file = delegate.modResults;
    if (file.contents.includes('URLCache.shared =')) return delegate;
    // A new Expo version may write this file differently. Better no app than one that leaves letters lying open.
    if (file.language !== 'swift' || file.contents.split(START).length !== 2) throw new Error('no-reply-cache: AppDelegate looks different, look at plugins/no-reply-cache.js');
    file.contents = file.contents.replace(START, START + LINES);
    return delegate;
  });
