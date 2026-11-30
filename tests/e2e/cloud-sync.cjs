// Cloud sync check against the Firebase emulators (no real project needed).
//   firebase emulators:start --only auth,firestore --project demo-room
//   VITE_FIREBASE_EMULATOR=1 VITE_FIREBASE_CONFIG='{"apiKey":"demo","authDomain":"demo-room.firebaseapp.com","projectId":"demo-room","appId":"1:1:web:1"}' npx vite build --outDir dist-emu
//   serve dist-emu, then: URL=http://localhost:4190/ node tests/e2e/cloud-sync.cjs
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4190/';
const EMAIL = 'ryan.test@example.com';

function assert(c, msg) {
  if (!c) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
}
const items = (page) => page.evaluate(() => {
  const s = window.__roomStore.getState();
  return s.doc.layouts.find((l) => l.id === s.doc.activeLayoutId).items;
});
const layoutNames = (page) => page.evaluate(() => window.__roomStore.getState().doc.layouts.map((l) => l.name));

async function signIn(page) {
  // The real button opens Google's popup, which needs Google's servers; with the emulator we sign in directly.
  await page.getByRole('button', { name: /Cloud: Sign in to save/ }).click();
  await page.getByRole('button', { name: 'Sign in with Google' }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.waitForFunction(() => typeof window.__cloudTestSignIn === 'function', null, { timeout: 15000 });
  await page.evaluate((email) => window.__cloudTestSignIn(email), EMAIL);
  await page.waitForFunction(() => document.querySelector('[aria-label^="Cloud: "]')?.getAttribute('aria-label') !== 'Cloud: Sign in to save', null, { timeout: 15000 });
}

(async () => {
  // start from an empty emulator
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-room/databases/(default)/documents', { method: 'DELETE' });
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-room/accounts', { method: 'DELETE' });
  const browser = await chromium.launch();
  const errors = [];
  // Phone: sign in, make a Christmas layout with a tree
  const phoneCtx = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await phoneCtx.newPage();
  phone.on('pageerror', (e) => errors.push('phone: ' + e.message));
  await phone.goto(URL);
  await phone.waitForTimeout(500);
  await signIn(phone);
  assert(true, 'phone signed in');
  await phone.getByRole('button', { name: /Layout: Current/ }).click();
  await phone.getByRole('button', { name: 'Christmas', exact: true }).click();
  await phone.getByRole('button', { name: 'Add', exact: true }).click();
  await phone.getByRole('button', { name: /Christmas tree 7.5 ft/ }).click();
  await phone.waitForFunction(() => document.querySelector('[aria-label^="Cloud: "]')?.getAttribute('aria-label') === 'Cloud: Saved', null, { timeout: 15000 });
  assert(true, 'phone changes saved to the cloud');

  // Laptop: fresh browser, sign in with the same account, should get the phone's plan
  const lapCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const lap = await lapCtx.newPage();
  lap.on('pageerror', (e) => errors.push('laptop: ' + e.message));
  await lap.goto(URL);
  await lap.waitForTimeout(500);
  await signIn(lap);
  await lap.waitForFunction(() => window.__roomStore.getState().doc.layouts.length === 2, null, { timeout: 15000 });
  assert((await layoutNames(lap)).includes('Christmas'), 'laptop loaded the Christmas layout from the cloud');
  assert((await items(lap)).some((i) => i.category === 'tree'), 'laptop sees the tree');

  // Laptop edits; phone updates live
  await lap.evaluate(() => {
    const s = window.__roomStore.getState();
    s.change((d) => {
      const lay = d.layouts.find((l) => l.id === d.activeLayoutId);
      lay.items.find((i) => i.category === 'tree').x += 60;
      lay.name = 'Christmas (laptop)';
    });
  });
  await phone.waitForFunction(() => window.__roomStore.getState().doc.layouts.some((l) => l.name === 'Christmas (laptop)'), null, { timeout: 15000 });
  assert(true, 'phone picked up the laptop change live');

  // Reload phone: still there (cloud + local)
  await phone.reload();
  await phone.waitForTimeout(1500);
  assert((await layoutNames(phone)).includes('Christmas (laptop)'), 'phone keeps it after reload');
  assert(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
  await browser.close();
  console.log('\ncloud sync passed');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
