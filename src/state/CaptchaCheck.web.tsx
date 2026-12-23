import { useEffect } from 'react';

import { captcha } from '@/data/captcha';

/** The browser preview has no web view. A build with a site key says so at once instead of waiting. */
export default function CaptchaCheck({ id }: { id: number; interactive: boolean }) {
  useEffect(() => captcha.fail(id), [id]);
  return null;
}
