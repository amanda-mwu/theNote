/** The same answers as site/support.html. */
export const QUESTIONS: readonly { topic: string; items: readonly { q: string; a: string }[] }[] = [
  {
    topic: 'Letters',
    items: [
      { q: 'Did they open my letter?', a: 'We won’t tell you, and we won’t tell them about you either. Everyone reads in their own time.' },
      {
        q: 'Can I take a letter back?',
        a: 'No. If you delete a letter, it leaves your own mailbox only. Deleting your whole account removes everything you wrote from both mailboxes.',
      },
      { q: 'A letter disappeared. Why?', a: 'If the person who wrote it deleted their account, their letters go with it.' },
    ],
  },
  {
    topic: 'People',
    items: [
      {
        q: 'How do I add someone?',
        a: 'Make an invitation and share its code, link or QR picture. It works once and lasts 7 days. You’ll be asked to accept before you’re connected.',
      },
      { q: 'Why don’t I have a Note ID?', a: 'Only adults have one. Teens connect by invitation, so strangers can’t look them up.' },
      {
        q: 'My request is still waiting. Did they say no?',
        a: 'It stays that way until the person accepts or it runs out after 30 days. We never say if someone said no.',
      },
      {
        q: 'Someone is bothering me',
        a: 'Block them from their page under People, and report the letter or the person. They aren’t told. If you’re young, tell an adult you trust too. It isn’t your fault.',
      },
    ],
  },
  {
    topic: 'Your account',
    items: [
      {
        q: 'My sign-in code didn’t arrive',
        a: 'Check your spam folder and the spelling of your email. Codes last 10 minutes. You can ask for a new one.',
      },
      {
        q: 'I can’t open my old mailbox anymore',
        a: 'If you made a recovery code in Settings, Account, choose “I can’t reach my old email” where you sign in. You’ll need the code and a new address. A new code starts to work after 7 days. Without a code we can’t open the account, because we can’t be sure it’s yours.',
      },
      {
        q: 'I lost my phone',
        a: 'Sign in on another phone with your email. Then open Settings, Account, Devices and sign out the lost one. Your letters will be there. Drafts stay on the old phone.',
      },
      {
        q: 'How do I delete my account?',
        a: 'In Settings, open Privacy and choose Delete account. Without the app, use the delete page on our website.',
      },
    ],
  },
];
