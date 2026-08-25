// The "+" flow: a submission form (name, chain, optional note), not a
// bare-name pin drop. Two things matter here:
//
//   1. Local mode (what every other spec in this suite runs in) is
//      unchanged — it still adds the machine directly, and the chain
//      picked in the form is the chain the new machine actually gets.
//   2. Live mode queues the submission for review instead: the client must
//      never add a pin for its own unapproved submission. Since fixtures.js
//      deliberately stubs supabase-js empty so this suite can never reach
//      the real project, this file installs its own minimal, fully local
//      `window.supabase` fake — no network call it makes ever leaves the
//      page — just enough surface for app/api.js's connect()/pull()/
//      submitMachine() to run their live-mode code paths.
import { test as base, expect, gotoApp, expectLocalMode } from './fixtures.js';

const test = base;
test.use({ viewport: { width: 834, height: 1112 } });

function chip(page, label) {
  return page.locator('#chains button', { hasText: label }).first();
}

// The chain chips live inside the filter sheet, and the long tail sits
// behind "+ N cadeias" — so open both before reading a chip's count.
async function chainCount(page, label) {
  await page.click('#filterbtn');
  await expect(page.locator('#filters')).toBeVisible();
  const more = page.locator('#chains .more');
  if (await more.count()) await more.click();
  const n = Number(await chip(page, label).locator('em').textContent());
  // Escape rather than clicking the scrim: expanding the chain list makes
  // the sheet tall enough to cover the scrim's centre, so Playwright's
  // click lands on the sheet instead.
  await page.keyboard.press('Escape');
  await expect(page.locator('#filters')).toBeHidden();
  return n;
}

test.describe('add machine form — local mode', () => {
  test('collects name, chain and an optional note, and the chain sticks', async ({ page }) => {
    await gotoApp(page);
    await expectLocalMode(page);

    const beforeLidl = await chainCount(page, 'Lidl');
    expect(beforeLidl).toBeGreaterThan(0);

    await page.click('#add');
    await expect(page.locator('.addbar')).toBeVisible();
    await expect(page.locator('.crosshair')).toBeVisible();

    // The dropdown is built from app/config.js's CHAINS at boot, not
    // hand-typed markup — confirm it actually has the known chains plus
    // "Outra", not just whatever index.html happened to ship empty.
    const chainOptions = await page.$$eval('#add-chain option', (els) => els.map((e) => e.textContent));
    expect(chainOptions[0]).toBe('Outra');
    expect(chainOptions).toEqual(expect.arrayContaining(['Pingo Doce', 'Lidl', 'Continente', 'Coviran']));

    await page.fill('#add-name', 'Lidl Teste E2E');
    await page.selectOption('#add-chain', 'Lidl');
    await page.fill('#add-note', 'ao lado da entrada');
    await expect(page.locator('#add-town')).not.toHaveValue('');

    await expect(page.locator('#add-name')).toHaveValue('Lidl Teste E2E');
    await expect(page.locator('#add-chain')).toHaveValue('Lidl');
    await expect(page.locator('#add-note')).toHaveValue('ao lado da entrada');

    await page.click('#add-save');
    await page.waitForTimeout(600);

    // Local mode's own confirmation wording, unchanged from before this form
    // grew fields.
    await expect(page.locator('.toast')).toContainText('Máquina adicionada');
    await expect(page.locator('body')).not.toHaveClass(/adding/);

    // The chain picked in the form is the chain the machine actually got —
    // the Lidl chip's count goes up by exactly one.
    // Read from the chain chip's own count rather than by counting pins:
    // pins are capped at MAX_PINS, so a chain near the cap would hide the
    // +1 this test exists to prove.
    expect(await chainCount(page, 'Lidl')).toBe(beforeLidl + 1);
  });

  test('cancelling the form adds nothing', async ({ page }) => {
    await gotoApp(page);
    const before = await page.locator('.pin').count();

    await page.click('#add');
    await page.fill('#add-name', 'Não Vai Ficar');
    await page.click('#add-cancel');

    await expect(page.locator('body')).not.toHaveClass(/adding/);
    const after = await page.locator('.pin').count();
    expect(after).toBe(before);
  });
});

test.describe('add machine form — live mode (locally faked, never reaches Supabase)', () => {
  // Layers on top of fixtures.js's own `context` override (which already
  // stubs the CDN scripts and tile host) rather than replacing it — the
  // `{ context }` this destructures is that base fixture, not itself, which
  // is how Playwright fixture overriding composes.
  const liveTest = base.extend({
    context: async ({ context }, use) => {
      // Runs before app/main.js's module script, and before the (stubbed,
      // empty) supabase-js CDN tag — so this fake is what's still there by
      // the time connect() checks `window.supabase`.
      await context.addInitScript(() => {
        window.__rpcCalls = [];

        function query(data) {
          const q = {
            select: () => q,
            order: () => q,
            gte: () => q,
            eq: () => q,
            range: () => Promise.resolve({ data, error: null }),
          };
          return q;
        }

        const FAKE_MACHINES = [
          { id: 'fake-1', name: 'Pingo Doce Fixture 1', lat: 38.72, lng: -9.14, town: 'Lisboa', chain: 'Pingo Doce', source: 'osm' },
          { id: 'fake-2', name: 'Lidl Fixture 2', lat: 38.73, lng: -9.15, town: 'Lisboa', chain: 'Lidl', source: 'osm' },
          { id: 'fake-3', name: 'Continente Fixture 3', lat: 38.71, lng: -9.13, town: 'Lisboa', chain: 'Continente', source: 'osm' },
        ];

        window.supabase = {
          createClient: function () {
            return {
              from: function (table) {
                return query(table === 'machines' ? FAKE_MACHINES : []);
              },
              rpc: function (name, args) {
                window.__rpcCalls.push({ name, args });
                if (name === 'submit_machine') return Promise.resolve({ data: 'ok', error: null });
                return Promise.resolve({ data: 'ok', error: null });
              },
            };
          },
        };
      });
      await use(context);
    },
  });

  liveTest.use({ viewport: { width: 834, height: 1112 } });

  liveTest('a submission is sent for review and never adds a pin', async ({ page }) => {
    const realHits = [];
    page.on('request', (req) => {
      if (/supabase\.co/.test(req.url())) realHits.push(req.url());
    });

    await gotoApp(page, { waitMs: 1500 });

    // Confirms the fake actually took: this suite is "live" here, unlike
    // every other spec in it.
    await expect(page.locator('#mode')).toHaveText('em direto');

    const before = await page.locator('.pin').count();
    expect(before).toBe(3); // the three fixture machines, nothing more

    await page.click('#add');
    await page.fill('#add-name', 'Submissão Ao Vivo Teste');
    await page.selectOption('#add-chain', 'Continente');
    await page.fill('#add-town', 'Oeiras');
    await page.fill('#add-address', 'Av. Marginal 3');
    await page.fill('#add-note', 'perto da caixa');
    await page.click('#add-save');
    await page.waitForTimeout(600);

    await expect(page.locator('.toast')).toContainText('revisão');
    await expect(page.locator('body')).not.toHaveClass(/adding/);

    const after = await page.locator('.pin').count();
    expect(after, 'a pending submission must not add a pin').toBe(before);

    // The RPC actually carried the form's fields, and no fix was attached —
    // locate was never tapped in this test, and this flow must not prompt
    // for one on its own.
    const calls = await page.evaluate(() => window.__rpcCalls);
    const submit = calls.find((c) => c.name === 'submit_machine');
    expect(submit, 'expected a submit_machine RPC call').toBeTruthy();
    expect(submit.args.name).toBe('Submissão Ao Vivo Teste');
    expect(submit.args.chain).toBe('Continente');
    expect(submit.args.note).toBe('perto da caixa');
    // The two fields this form grew so the database stops guessing them.
    expect(submit.args.town).toBe('Oeiras');
    expect(submit.args.address).toBe('Av. Marginal 3');
    expect(submit.args.from_lat).toBeNull();
    expect(submit.args.from_lng).toBeNull();

    expect(realHits, realHits.join(' | ')).toEqual([]);
  });
});

test.describe('add machine form — concelho', () => {
  test('prefills the concelho from a machine nearby, and offers the known ones', async ({ page }) => {
    await gotoApp(page);
    await page.click('#add');

    // Opening the form over the seeded map should propose something rather
    // than leaving the person to type a concelho they are standing in.
    const suggested = await page.inputValue('#add-town');
    expect(suggested, 'expected a concelho prefilled from a nearby machine').not.toBe('');

    // The datalist is built from the map, not hardcoded in index.html.
    const options = await page.$$eval('#towns option', (els) => els.map((e) => e.value));
    expect(options.length).toBeGreaterThan(10);
    expect(options).toContain(suggested);
    expect(new Set(options).size, 'each concelho should appear once').toBe(options.length);
  });

  test('refuses to submit without a concelho, and says why', async ({ page }) => {
    await gotoApp(page);
    const before = await page.locator('.pin').count();

    await page.click('#add');
    await page.fill('#add-name', 'Sem Concelho Nenhum');
    await page.fill('#add-town', '');
    await page.click('#add-save');
    await page.waitForTimeout(400);

    await expect(page.locator('.toast')).toContainText('concelho');
    await expect(page.locator('body'), 'the form must stay open').toHaveClass(/adding/);
    expect(await page.locator('.pin').count()).toBe(before);
  });

  // The "nothing nearby, so suggest nothing" case — the Pampilhosa bug —
  // is covered by test/vectors/town-suggestion.json rather than here.
  // Reaching it in the browser would mean moving the map hundreds of km
  // from every seeded machine, and the only way to do that from a spec is
  // to expose the Leaflet instance on window. Test-only surface in the
  // shipped app is a worse trade than asserting the same rule where it
  // actually lives.
});

/* The circle you aim with.

   It went missing without anything failing: it was drawn at the map's
   geometric centre (`top:50%`), and when the form grew the concelho and
   address fields the panel became tall enough to cover that spot on a
   phone. The old assertion here — toBeVisible() on .crosshair — kept
   passing throughout, because Playwright's visibility check reads the CSS
   box and not what is painted on top of it. So these tests ask the
   question that actually matters: what is the topmost element on the
   circle's own pixels? */
test.describe('add machine form — the aiming circle', () => {
  const PHONES = [
    { name: 'small phone', width: 360, height: 640 },
    { name: 'phone with the browser chrome showing', width: 390, height: 720 },
    { name: 'full-height phone', width: 390, height: 844 },
    { name: 'phone in landscape', width: 844, height: 390 },
  ];

  for (const size of PHONES) {
    test.describe(size.name, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test('is not hidden behind the form', async ({ page }) => {
        await gotoApp(page);
        await page.click('#add');
        await expect(page.locator('.addbar')).toBeVisible();
        await expect(page.locator('.crosshair')).toBeVisible();

        const seen = await page.evaluate(() => {
          const ring = document.querySelector('.crosshair').getBoundingClientRect();
          const panel = document.querySelector('.addbar').getBoundingClientRect();
          const cx = ring.left + ring.width / 2;
          const cy = ring.top + ring.height / 2;
          // The centre and the four points of the ring itself: a circle
          // clipped by the panel's top edge still has a visible middle.
          const probes = [[cx, cy], [cx, ring.top + 2], [cx, ring.bottom - 2],
                          [ring.left + 2, cy], [ring.right - 2, cy]];
          return {
            onScreen: ring.top >= 0 && ring.bottom <= window.innerHeight,
            overlapsPanel: ring.bottom > panel.top && ring.top < panel.bottom,
            covered: probes
              .map(([x, y]) => document.elementFromPoint(x, y))
              .filter((el) => el && el.closest('.addbar'))
              .length,
          };
        });

        expect(seen.onScreen, 'the circle is within the viewport').toBe(true);
        expect(seen.overlapsPanel, 'the circle overlaps the form panel').toBe(false);
        expect(seen.covered, 'points of the circle painted over by the panel').toBe(0);
      });

      test('the form keeps itself and its buttons on screen', async ({ page }) => {
        await gotoApp(page);
        await page.click('#add');

        // Landscape is the case that broke this: unbounded, the panel grew
        // taller than the screen and ran off the top, taking the buttons
        // with it and covering every pixel of map.
        const panel = await page.locator('.addbar').boundingBox();
        expect(panel.y, 'the panel starts on screen').toBeGreaterThanOrEqual(0);
        expect(panel.y + panel.height,
               'the panel ends on screen').toBeLessThanOrEqual(size.height + 1);

        // Where it has to scroll to fit, the button row stays pinned to the
        // bottom of it rather than sinking below the fold.
        await expect(page.locator('#add-save')).toBeInViewport();
        await expect(page.locator('#add-cancel')).toBeInViewport();
        await page.click('#add-cancel');
        await expect(page.locator('body')).not.toHaveClass(/adding/);
      });
    });
  }

  test.describe('the coordinate it promises', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('the machine is stored where the circle was, not where the map centre was', async ({ page }) => {
      await gotoApp(page);

      // Above CLUSTER_BELOW_ZOOM, so the new machine draws as its own pin
      // rather than being folded into a counted bubble.
      for (let i = 0; i < 4; i++) {
        await page.mouse.move(195, 300);
        await page.mouse.wheel(0, -400);
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(500);

      const before = await page.$$eval('.leaflet-marker-icon', (els) => els.map((e) => e.style.transform));

      await page.click('#add');
      const ring = await page.evaluate(() => {
        const r = document.querySelector('.crosshair').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });

      await page.fill('#add-name', 'Alvo Do Círculo');
      await page.fill('#add-town', 'Lisboa');
      await page.click('#add-save');
      await expect(page.locator('.toast')).toContainText('Máquina adicionada');

      // Pins are anchored dead centre (iconAnchor [13,13]), so the new one
      // should sit on the pixel the circle was drawn on. Leaflet rounds its
      // transforms to whole pixels, hence the tolerance.
      const fresh = await page.$$eval('.leaflet-marker-icon', (els, prev) =>
        els.filter((e) => !prev.includes(e.style.transform)).map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }), before);

      expect(fresh.length, 'exactly one new marker').toBe(1);
      expect(Math.abs(fresh[0].x - ring.x), 'pin x vs circle x').toBeLessThanOrEqual(1.5);
      expect(Math.abs(fresh[0].y - ring.y), 'pin y vs circle y').toBeLessThanOrEqual(1.5);
    });
  });
});
