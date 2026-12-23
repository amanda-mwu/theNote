import { openBrowserAsync } from 'expo-web-browser';

import { config } from '@/data';

export type SitePage = 'terms' | 'privacy' | 'guidelines' | 'child-safety' | 'support' | 'delete-account';

/** Opens a page of the public site. False when this build has no site address or no browser could open it. */
export async function openSite(page: SitePage): Promise<boolean> {
  if (!config.siteUrl) return false;
  return openBrowserAsync(`${config.siteUrl}/${page}.html`).then(() => true, () => false);
}
