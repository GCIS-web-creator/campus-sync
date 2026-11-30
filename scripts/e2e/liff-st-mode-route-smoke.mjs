import assert from 'node:assert/strict';

const baseUrl = process.env.CAMPUSSYNC_SMOKE_BASE_URL || 'http://127.0.0.1:8787';
const routes = ['/liff/st-mode', '/liff/production/st-mode'];

for (const route of routes) {
  const response = await fetch(new URL(route, baseUrl), { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  const html = await response.text();

  assert.equal(response.status, 200, `${route} should return HTTP 200, got ${response.status}: ${html.slice(0, 300)}`);
  assert.match(html, /OKINAWA ST/, `${route} should render the Okinawa ST page`);
}

console.log('LIFF Okinawa ST routes: OK');
