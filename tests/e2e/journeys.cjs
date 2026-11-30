// End-to-end run of both hero journeys on a phone-sized and a desktop screen.
// Usage: npm run build && npx vite preview --port 4173 & node tests/e2e/journeys.cjs
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || 'screenshots';

async function toScreen(page, x, y) {
  return page.evaluate(([x, y]) => {
    const v = window.__roomStore.getState().ui.view;
    const r = document.querySelector('[data-plan-canvas]').getBoundingClientRect();
    return { x: r.left + (x - v.x) * v.scale, y: r.top + (y - v.y) * v.scale };
  }, [x, y]);
}
async function items(page) {
  return page.evaluate(() => {
    const s = window.__roomStore.getState();
    return s.doc.layouts.find((l) => l.id === s.doc.activeLayoutId).items;
  });
}
async function drag(page, from, to) {
  await page.waitForTimeout(250); // let the view settle (it pans to keep the selection visible)
  if (from.world && to.world) await showBoth(page, from, to);
  if (from.world) from = await toScreen(page, from.x, from.y);
  if (to.world) to = await toScreen(page, to.x, to.y);
  if (process.env.E2E_DEBUG) {
    const hit = await page.evaluate(([x, y]) => {
      const e = document.elementFromPoint(x, y);
      const s = window.__roomStore.getState();
      return { el: e ? e.tagName + ' ' + (e.getAttribute('class') || '') + ' ' + (e.getAttribute('data-id') || '') : null, view: s.ui.view, sel: s.ui.selection, toast: s.ui.toast };
    }, [from.x, from.y]);
    console.log('    drag from', Math.round(from.x), Math.round(from.y), 'to', Math.round(to.x), Math.round(to.y), JSON.stringify(hit));
  }
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12);
  await page.mouse.up();
}
// Like a person would: scroll the plan so both ends of a drag are on screen, clear of the bars and panel.
async function showBoth(page, a, b) {
  await page.evaluate(([a, b]) => {
    const st = window.__roomStore.getState();
    const v = st.ui.view;
    const r = document.querySelector('[data-plan-canvas]').getBoundingClientRect();
    const panel = document.querySelector('.inspector');
    const pr = panel ? panel.getBoundingClientRect() : null;
    const bottom = pr && pr.left - r.left < 40 ? pr.top : r.bottom;
    const top = r.top + 70; // room for the mode bar and messages
    const sy = (y) => r.top + (y - v.y) * v.scale;
    const lo = Math.min(sy(a.y), sy(b.y));
    const hi = Math.max(sy(a.y), sy(b.y));
    if (lo >= top && hi <= bottom - 30) return;
    const mid = (lo + hi) / 2;
    const target = (top + bottom - 30) / 2;
    st.setUI({ view: { ...v, y: v.y + (mid - target) / v.scale } });
  }, [a, b]);
  await page.waitForTimeout(50);
}
const W = (x, y) => ({ x, y, world: true });
function assert(c, msg) {
  if (!c) throw new Error('FAILED: ' + msg);
  console.log('  ok  ' + msg);
}

async function run(name, ctxOpts) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  console.log(`\n${name}`);
  const IN = 2.54;

  // ---- Journey 1: Christmas tree ----
  await page.getByRole('button', { name: /Layout: Current/ }).click();
  await page.getByRole('button', { name: 'Christmas', exact: true }).click();
  assert((await page.getByRole('button', { name: /Layout: Christmas/ }).count()) === 1, 'duplicated Current into a Christmas layout');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /Christmas tree 7.5 ft/ }).click();
  let its = await items(page);
  const tree = its.find((i) => i.category === 'tree');
  assert(tree, 'added a 7.5 ft tree');
  // drag the tree next to the fireplace: should warn about heat
  let from = W(tree.x, tree.y);
  let to = W(60 * IN, 75 * IN);
  await drag(page, from, to);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}-j1-tree-near-fire.png` });
  let pill = await page.locator('.pill.warn, .pill.ok').innerText();
  assert(/to check/.test(pill), `warns when the tree is near the fireplace (${pill.trim()})`);
  // move the couch toward the dining area, then put the tree in the corner by the patio door
  its = await items(page);
  const couch = its.find((i) => i.name === 'Couch');
  await drag(page, W(couch.x, couch.y), W(couch.x + 20 * IN, couch.y + 10 * IN));
  its = await items(page);
  const t2 = its.find((i) => i.category === 'tree');
  await drag(page, W(t2.x, t2.y), W(205 * IN, 50 * IN));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}-j1-tree-placed.png` });
  its = await items(page);
  const t3 = its.find((i) => i.category === 'tree');
  assert(Math.abs(t3.x - t2.x) > 50, 'tree moved by dragging');
  await page.getByRole('button', { name: /Compare/ }).first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${name}-j1-compare.png` });
  const moves = await page.locator('.move-list li').allInnerTexts();
  assert(moves.some((m) => /Christmas tree/.test(m)) && moves.some((m) => /Couch: move/.test(m)), `move list: ${moves.join(' | ')}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  // ---- Journey 2: smaller kitchen table ----
  await page.getByRole('button', { name: /Layout: Christmas/ }).click();
  await page.getByRole('button', { name: /Current/ }).first().click();
  await page.getByRole('button', { name: /Layout: Current/ }).click();
  await page.getByRole('button', { name: 'Smaller table', exact: true }).click();
  its = await items(page);
  const table = its.find((i) => i.name === 'Kitchen table');
  const tp = await toScreen(page, table.x, table.y);
  await page.mouse.click(tp.x, tp.y);
  await page.getByRole('button', { name: /Swap/ }).click();
  await page.getByRole('button', { name: /Round table 42 in/ }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/${name}-j2-swapped.png` });
  its = await items(page);
  const t = its.find((i) => i.name === 'Kitchen table');
  const chairs = its.filter((i) => i.groupId === t.groupId && i.category === 'chair');
  assert(t.shape === 'circle' && Math.round(t.w / IN) === 42, 'table is now a 42 in round');
  assert(chairs.length === 4, `chairs re-spaced to ${chairs.length}`);
  const ghost = await page.evaluate(() => window.__roomStore.getState().ui.ghost);
  assert(ghost && ghost.freed > 0, `freed floor shown: ${ghost && ghost.label}`);
  // drag the group and check chairs follow
  const before = chairs[0];
  await drag(page, W(t.x, t.y), W(t.x - 20 * IN, t.y));
  its = await items(page);
  const moved = its.find((i) => i.id === before.id);
  assert(Math.abs(moved.x - before.x) > 30, 'chairs move with the table');
  // undo / redo
  await page.getByRole('button', { name: 'Undo' }).click();
  its = await items(page);
  assert(Math.abs(its.find((i) => i.id === before.id).x - before.x) < 1, 'undo puts the group back');
  await page.getByRole('button', { name: 'Redo' }).click();

  // walls mode + measure
  await page.getByRole('button', { name: 'Walls' }).click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT}/${name}-walls.png` });
  await page.getByRole('button', { name: 'Measure' }).click();
  let mp = await toScreen(page, 3 * IN, 200 * IN);
  await page.mouse.click(mp.x, mp.y);
  mp = await toScreen(page, 517 * IN, 200 * IN);
  await page.mouse.click(mp.x, mp.y);
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT}/${name}-measure.png` });
  const label = await page.locator('svg text').filter({ hasText: /ft/ }).last().innerHTML();
  assert(/42 ft 10 in|43 ft/.test(label), `measured the room: ${label}`);

  // persistence
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => window.__roomStore.getState().doc.layouts.length);
  assert(n === 3, 'layouts survive a reload');
  await page.getByRole('button', { name: /Export/ }).first().click();
  await page.waitForSelector('.export-img');
  await page.screenshot({ path: `${OUT}/${name}-export.png` });

  assert(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join('; ') : ''));
  await browser.close();
}

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  await run('phone', { ...devices['Pixel 7'] });
  await run('desktop', { viewport: { width: 1280, height: 800 } });
  console.log('\nall journeys passed');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
