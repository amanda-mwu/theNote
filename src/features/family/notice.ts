/**
 * The direct notice to parents (docs/CHILD_SAFETY.md, COPPA 312.4(c)). Its version is stored with the
 * consent: change the version whenever a word changes. A lawyer has to approve the text before
 * accounts for 12-year-olds are opened.
 */
export const NOTICE_VERSION = '2026-12-3';

export const NOTICE: readonly { title: string; text: string }[] = [
  {
    title: 'Why we ask you first',
    text: 'The Note is a private app for letters between people who know each other. At 12, a child can only use it with a parent’s or guardian’s permission. We use your own email and account to ask you. We collect nothing from your child, and open no account, until you say yes.',
  },
  {
    title: 'What we would collect',
    text: 'Your child’s email address, the name and picture they choose, their age group, the date it changes (which shows the month and year of birth), the age range the phone’s app store shares, if it does, the letters and answers they write, the people they connect with, their settings and stamps, reports they make, and sign-in details such as device type, times and internet address. We don’t collect their exact birthday, location, contacts or photos.',
  },
  {
    title: 'What we use it for',
    text: 'Only to run the app and keep it safe. There are no ads, no tracking, and we don’t sell anything about your child.',
  },
  {
    title: 'Who sees it',
    text: 'The people you approve see your child’s name, picture and the letters written to them. They could copy a letter. The companies that store our data and send sign-in codes handle it for us. We look at a letter only when someone reports it, or if the law requires it. Letters are encrypted, but not end-to-end.',
  },
  {
    title: 'What you can do, any time',
    text: 'Approve or remove each person, pause sending, get a copy of what we collected from your child, take back your permission, or delete the account. You can’t read letters in your child’s mailbox. The copy includes what your child wrote, so please tell them.',
  },
  {
    title: 'If you say no, or change your mind',
    text: 'If you don’t finish within 30 days, we delete what you entered. If you take back permission, your child loses access at once. We wait 30 days in case you change your mind, then delete their information. For 12 months we keep a scrambled form of their email address, only so that nobody can use it to get around the age rules. We keep a small record of your permission for up to 3 years. At 13, your controls end and the account becomes a teen account.',
  },
];
