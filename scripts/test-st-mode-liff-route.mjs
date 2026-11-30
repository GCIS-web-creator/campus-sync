import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ST_MODE_LIFF_URL } from '../lib/st-mode/okinawa-st.ts';

test('Okinawa ST LIFF deep link has a matching route for both public endpoint bases', async () => {
  const standardRoute = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');
  const productionAlias = await readFile(new URL('../app/liff/production/st-mode/page.tsx', import.meta.url), 'utf8');

  assert.match(ST_MODE_LIFF_URL, /^https:\/\/liff\.line\.me\/2012791695-OIyf4BUb\/st-mode$/);
  assert.match(standardRoute, /OkinawaStudyTourPage/);
  assert.match(productionAlias, /from ['"]\.\.\/\.\.\/st-mode\/page['"]/);
});
