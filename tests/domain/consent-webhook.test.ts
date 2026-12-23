import { createHmac } from 'node:crypto';

import { verifySignature } from '../../supabase/functions/consent-webhook/verify';

const sign = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest('hex');

describe('consent webhook signature', () => {
  const body = '{"consent_id":"x","granted":true}';
  it('accepts the right signature', async () => {
    expect(await verifySignature('s3cret', body, sign('s3cret', body))).toBe(true);
  });
  it.each([
    ['missing', null],
    ['empty', ''],
    ['not hex', 'z'.repeat(64)],
    ['made with another secret', sign('other', body)],
    ['for another body', sign('s3cret', body.replace('true', 'false'))],
    ['cut short', sign('s3cret', body).slice(0, 62)],
  ])('rejects a signature that is %s', async (_, signature) => {
    expect(await verifySignature('s3cret', body, signature)).toBe(false);
  });
});
