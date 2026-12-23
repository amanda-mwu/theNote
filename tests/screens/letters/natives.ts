import { useEffect } from 'react';

import { comeBack, holdAnimations, params, router } from '../people/natives';

// These screens may also send people elsewhere.
Object.assign(jest.requireMock<object>('expo-router'), {
  Redirect: ({ href }: { href: string }) => {
    useEffect(() => router.replace(href), [href]);
    return null;
  },
});

export { comeBack, holdAnimations, params, router };
