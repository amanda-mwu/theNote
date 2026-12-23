import { useEffect } from 'react';

import { params, router } from '../people/natives';

// These screens also listen for the back button while they are in front, and may send people elsewhere.
Object.assign(jest.requireMock<object>('expo-router'), {
  useFocusEffect: useEffect,
  Redirect: ({ href }: { href: string }) => {
    useEffect(() => router.replace(href), [href]);
    return null;
  },
});

export { params, router };
