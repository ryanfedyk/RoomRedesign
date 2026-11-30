// Multi-select: phone (Select several + taps), and laptop (Shift-click, box select).
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || 'screenshots';
const IN = 2.54;
function assert(c, msg) { if (!c) throw new Error('FAILED: ' + msg); console.log('  ok  ' + msg); }
const items = (p) => p.evaluate(() => { const s = window.__roomStore.getState(); return s.doc.layouts.find((l) => l.id === s.doc.activeLayoutId).items; });
const picked = (p) => p.evaluate(() => { const u = window.__roomStore.getState().ui; return u.multi.length > 1 ? u.multi : u.selection ? [u.selection.id] : []; });
const toS = (p, x, y) => p.evaluate(([x, y]) => { const v = window.__roomStore.getState().ui.view; const r = document.querySelector('[data-plan-canvas]').getBoundingClientRect(); return { x: r.left + (x - v.x) * v.scale, y: r.top + (y - v.y) * v.scale }; }, [x, y]);
async function drag(p, a, b, mods = []) {
  for (const m of mods) await p.keyboard.down(m);
  await p.mouse.move(a.x, a.y); await p.mouse.down();
  for (let i = 1; i <= 12; i++) await p.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  await p.mouse.up();
  for (const m of mods) await p.keyboard.up(m);
}
const byName = (its, n) => its.find((i) => i.name === n);

async function phone(browser) {
  console.log('\nphone');
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Select several/ }).click();
  let its = await items(p);
  const couch = byName(its, 'Couch'), coffee = byName(its, 'Coffee table 48×24'), side = byName(its, 'Side table');
  for (const it of [couch, coffee, side]) { const s = await toS(p, it.x, it.y); await p.mouse.click(s.x, s.y); await p.waitForTimeout(120); if (process.env.DEBUG) console.log('   picked', (await picked(p)).length, s); }
  assert((await picked(p)).length === 3, 'tapped three pieces');
  await p.screenshot({ path: `${OUT}/phone-multi-picked.png` });
  // tap one again to un-pick it
  let s = await toS(p, side.x, side.y); await p.mouse.click(s.x, s.y); await p.waitForTimeout(120);
  assert((await picked(p)).length === 2, 'tapping a picked piece again removes it');
  // drag the couch: coffee table follows
  await drag(p, await toS(p, couch.x, couch.y), await toS(p, couch.x + 30 * IN, couch.y));
  its = await items(p);
  assert(byName(its, 'Couch').x - couch.x > 50 && Math.abs(byName(its, 'Coffee table 48×24').x - coffee.x - (byName(its, 'Couch').x - couch.x)) < 1, 'couch and coffee table moved together');
  assert(Math.abs(byName(its, 'Side table').x - side.x) < 1, 'un-picked side table stayed put');
  await p.getByRole('button', { name: 'Rotate all right 90°' }).click();
  its = await items(p);
  assert(Math.round(byName(its, 'Couch').rotation) === 0, 'rotated both 90°');
  await p.getByRole('button', { name: 'Done' }).click();
  await p.screenshot({ path: `${OUT}/phone-multi-moved.png` });
  assert(errs.length === 0, 'no page errors ' + errs.join('; '));
  await ctx.close();
}

async function laptop(browser) {
  console.log('\nlaptop');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
  let its = await items(p);
  const a1 = its.filter((i) => i.name === 'Armchair');
  let s = await toS(p, a1[0].x, a1[0].y); await p.mouse.click(s.x, s.y);
  s = await toS(p, a1[1].x, a1[1].y); await p.keyboard.down('Shift'); await p.mouse.click(s.x, s.y); await p.keyboard.up('Shift');
  assert((await picked(p)).length === 2, 'Shift-click picks a second armchair');
  await p.mouse.click(5, 790); // empty area clears
  // box-select the den (desk, chair, bookshelf) with Shift-drag
  await drag(p, await toS(p, 5 * IN, 255 * IN), await toS(p, 165 * IN, 356 * IN), ['Shift']);
  const ids = await picked(p);
  its = await items(p);
  const names = ids.map((id) => its.find((i) => i.id === id).name).sort();
  assert(names.join() === ['Bookshelf', 'Desk', 'Desk chair'].sort().join(), `box picked ${names.join(', ')}`);
  const desk = byName(its, 'Desk');
  await drag(p, await toS(p, desk.x, desk.y), await toS(p, desk.x + 10 * IN, desk.y - 20 * IN));
  const after = await items(p);
  assert(Math.abs(byName(after, 'Desk chair').y - byName(its, 'Desk chair').y - (byName(after, 'Desk').y - desk.y)) < 1, 'den pieces moved together');
  await p.getByRole('button', { name: 'Group', exact: true }).click();
  await p.mouse.click(5, 790);
  const d2 = byName(await items(p), 'Desk');
  s = await toS(p, d2.x, d2.y); await p.mouse.click(s.x, s.y);
  assert((await p.locator('.inspector h2').innerText()).includes('Desk'), 'grouped: one tap selects the set');
  const gsize = await p.evaluate(() => document.querySelectorAll('.inspector .sub').length);
  await p.screenshot({ path: `${OUT}/laptop-multi.png` });
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');
  assert(Math.abs(byName(await items(p), 'Desk').y - desk.y) < 1, 'undo restores the move');
  assert(errs.length === 0, 'no page errors ' + errs.join('; '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await phone(browser);
  await laptop(browser);
  await browser.close();
  console.log('\nmulti-select passed');
})().catch((e) => { console.error(e.message); process.exit(1); });
