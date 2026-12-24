const { withAppDelegate } = require('expo/config-plugins');

const START = `didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
`;
const LINES = `    // iOS keeps the server's replies in files that are not encrypted: letters, addresses, tokens. Not here. What an older version of the app
    // left goes first, as whole files and before iOS opens them: emptying the cache could leave the words in its database.
    let replies = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent(Bundle.main.bundleIdentifier ?? "")
    for name in ["Cache.db", "Cache.db-wal", "Cache.db-shm", "fsCachedData"] {
      try? FileManager.default.removeItem(at: replies.appendingPathComponent(name))
    }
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
