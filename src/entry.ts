import 'expo-router/entry';
import { AppRegistry, Platform } from 'react-native';

import { app } from '@/state/app';

// Android wakes the app without a screen for this, a few times a day and only while a mailbox is on the home screen
// (modules/mailbox-widget/android). It has to be known before there is any screen, so it stands here and not in the root layout.
if (Platform.OS === 'android') AppRegistry.registerHeadlessTask('MailboxCheck', () => () => app().checkMail().catch(() => undefined));
