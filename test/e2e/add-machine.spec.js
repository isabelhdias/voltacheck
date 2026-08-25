// The "+" flow: two steps — place the spot on the map, then describe it —
// and a submission, not a bare-name pin drop. Three things matter here:
//
//   0. The two steps never share the screen. Step 1 is a map with a circle
//      on it and a slim bar; step 2 is the form, with the chosen spot marked
//      on the map above it. They used to be one screen, and the form covered
//      the circle you were told to aim with.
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


// How many machines exist, as the app itself counts them. Deliberately not
// `.pin` count: step 2 slides the map to bring the marked spot out from
// behind the form, which changes what the viewport culls, so pins on screen
// are not a stable before/after measure. The count line is the nationwide
// filtered total and is.
async function machineCount(page) {
  const text = await page.locator('#count').textContent();
  return Number(text.replace(/\D/g, ''));
}

// Step 1 → step 2. Every test that cares about the form has to get past the
// map first, so it lives here rather than being retyped in each one.
async function toDetails(page) {
  await page.click('#add');
  await expect(page.locator('#pickbar')).toBeVisible();
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.click('#pick-next');
  await expect(page.locator('#addbar')).toBeVisible();
}

test.describe('add machine form — local mode', () => {
  test('collects name, chain and an optional note, and the chain sticks', async ({ page }) => {
    await gotoApp(page);
    await expectLocalMode(page);

    const beforeLidl = await chainCount(page, 'Lidl');
    expect(beforeLidl).toBeGreaterThan(0);

    await toDetails(page);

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
    // grew fields or gained a first step.
    await expect(page.locator('.toast')).toContainText('Máquina adicionada');
    await expect(page.locator('body')).not.toHaveClass(/adding/);
    // The spot marker goes with it — nothing left drawn on the map.
    await expect(page.locator('.picked')).toHaveCount(0);

    // The chain picked in the form is the chain the machine actually got —
    // the Lidl chip's count goes up by exactly one.
    // Read from the chain chip's own count rather than by counting pins:
    // pins are capped at MAX_PINS, so a chain near the cap would hide the
    // +1 this test exists to prove.
    expect(await chainCount(page, 'Lidl')).toBe(beforeLidl + 1);
  });

  test('backing out of step 1 adds nothing', async ({ page }) => {
    await gotoApp(page);
    const before = await machineCount(page);

    await page.click('#add');
    await page.click('#pick-cancel');

    await expect(page.locator('body')).not.toHaveClass(/adding/);
    await expect(page.locator('.picked')).toHaveCount(0);
    expect(await machineCount(page)).toBe(before);
  });

  test('backing out of step 2 adds nothing, and clears the marker', async ({ page }) => {
    await gotoApp(page);
    const before = await machineCount(page);

    await toDetails(page);
    await page.fill('#add-name', 'Não Vai Ficar');
    await page.click('#add-back');
    await expect(page.locator('#pickbar')).toBeVisible();
    await page.click('#pick-cancel');

    await expect(page.locator('body')).not.toHaveClass(/adding/);
    await expect(page.locator('.picked')).toHaveCount(0);
    expect(await machineCount(page)).toBe(before);
  });

  // Nudging the pin is the likeliest reason to go back, and it should not
  // cost you the four fields you already filled in.
  test('going back to fix the spot keeps what was typed', async ({ page }) => {
    await gotoApp(page);
    await toDetails(page);

    await page.fill('#add-name', 'Continente Teste');
    await page.selectOption('#add-chain', 'Continente');
    await page.fill('#add-address', 'R. Teste 9');
    await page.fill('#add-note', 'ao pé das caixas');

    await page.click('#add-back');
    await expect(page.locator('#pickbar')).toBeVisible();
    await expect(page.locator('.crosshair')).toBeVisible();
    await expect(page.locator('.picked'), 'the old marker goes while re-aiming').toHaveCount(0);

    await page.click('#pick-next');
    await expect(page.locator('#add-name')).toHaveValue('Continente Teste');
    await expect(page.locator('#add-chain')).toHaveValue('Continente');
    await expect(page.locator('#add-address')).toHaveValue('R. Teste 9');
    await expect(page.locator('#add-note')).toHaveValue('ao pé das caixas');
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
    await page.click('#pick-next');
    await expect(page.locator('#addbar')).toBeVisible();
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

  /* Going back to nudge the pin, changing nothing, and continuing again must
     submit the same coordinate.

     This has to be measured on the coordinate itself, not on where the
     marker appears: step 2 always slides the map so the spot lands on the
     same pixel, so a drifting coordinate looks perfectly still on screen.
     The rpc recorder is the only place the real number is visible.

     The drift it guards against is the obvious way to restore the map when
     going back — panTo() the chosen spot, which centres it. The circle is
     not at the centre, so each round trip would walk the pin north by the
     gap between the two: about 45px on a landscape phone, which is why that
     is the size used here. */
  liveTest('going back and continuing again submits the same coordinate', async ({ context }) => {
    async function submittedPoint(viaBack) {
      const page = await context.newPage();
      await page.setViewportSize({ width: 844, height: 390 });
      await gotoApp(page, { waitMs: 1500 });

      await page.click('#add');
      await page.click('#pick-next');
      await expect(page.locator('#addbar')).toBeVisible();
      if (viaBack) {
        await page.click('#add-back');
        await expect(page.locator('#pickbar')).toBeVisible();
        await page.waitForTimeout(300);
        await page.click('#pick-next');
        await expect(page.locator('#addbar')).toBeVisible();
      }
      await page.fill('#add-name', 'Mesmo Sítio Teste');
      await page.fill('#add-town', 'Lisboa');
      await page.click('#add-save');
      await page.waitForTimeout(600);

      const calls = await page.evaluate(() => window.__rpcCalls);
      const sub = calls.find((c) => c.name === 'submit_machine');
      expect(sub, 'expected a submit_machine RPC call').toBeTruthy();
      await page.close();
      return { lat: sub.args.lat, lng: sub.args.lng };
    }

    // Both pages open on the same default view, so the spot under the circle
    // is the same coordinate in both — unless going back moved it.
    const direct = await submittedPoint(false);
    const viaBack = await submittedPoint(true);

    expect(Math.abs(viaBack.lat - direct.lat), 'latitude drifted going back').toBeLessThan(1e-9);
    expect(Math.abs(viaBack.lng - direct.lng), 'longitude drifted going back').toBeLessThan(1e-9);
  });
});

test.describe('add machine form — concelho', () => {
  test('prefills the concelho from the spot just marked, and offers the known ones', async ({ page }) => {
    await gotoApp(page);
    await toDetails(page);

    // Suggested from the spot confirmed in step 1, not from wherever the
    // map happened to be sitting — which is why it is asked after the spot
    // rather than alongside it.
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
    const before = await machineCount(page);

    await toDetails(page);
    await page.fill('#add-name', 'Sem Concelho Nenhum');
    await page.fill('#add-town', '');
    await page.click('#add-save');
    await page.waitForTimeout(400);

    await expect(page.locator('.toast')).toContainText('concelho');
    await expect(page.locator('body'), 'the form must stay open').toHaveClass(/adding/);
    expect(await machineCount(page)).toBe(before);
  });

  // The "nothing nearby, so suggest nothing" case — the Pampilhosa bug —
  // is covered by test/vectors/town-suggestion.json rather than here.
  // Reaching it in the browser would mean moving the map hundreds of km
  // from every seeded machine, and the only way to do that from a spec is
  // to expose the Leaflet instance on window. Test-only surface in the
  // shipped app is a worse trade than asserting the same rule where it
  // actually lives.
});

/* Placing the spot.

   The bug this flow was reshaped around went unnoticed because the only
   assertion was toBeVisible() on .crosshair, and Playwright's visibility
   check reads the CSS box rather than what is painted on top of it. The
   circle was drawn, correctly sized, at the map's centre — underneath a form
   panel tall enough to cover it. So these tests ask what the topmost element
   on the circle's own pixels actually is. */
test.describe('add machine — placing the spot', () => {
  const PHONES = [
    { name: 'small phone', width: 360, height: 640 },
    { name: 'phone with the browser chrome showing', width: 390, height: 720 },
    { name: 'full-height phone', width: 390, height: 844 },
    { name: 'phone in landscape', width: 844, height: 390 },
  ];

  for (const size of PHONES) {
    test.describe(size.name, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test('step 1 shows the circle, with nothing painted over it', async ({ page }) => {
        await gotoApp(page);
        await page.click('#add');
        await expect(page.locator('#pickbar')).toBeVisible();
        await expect(page.locator('#addbar'), 'the form waits its turn').toBeHidden();

        const seen = await page.evaluate(() => {
          const ring = document.querySelector('.crosshair').getBoundingClientRect();
          const cx = ring.left + ring.width / 2;
          const cy = ring.top + ring.height / 2;
          // The centre and the four points of the ring itself: a circle
          // clipped by a panel's top edge still has a visible middle.
          const probes = [[cx, cy], [cx, ring.top + 2], [cx, ring.bottom - 2],
                          [ring.left + 2, cy], [ring.right - 2, cy]];
          return {
            onScreen: ring.top >= 0 && ring.bottom <= window.innerHeight,
            covered: probes
              .map(([x, y]) => document.elementFromPoint(x, y))
              .filter((el) => el && el.closest('.addbar'))
              .length,
          };
        });

        expect(seen.onScreen, 'the circle is within the viewport').toBe(true);
        expect(seen.covered, 'points of the circle painted over by a panel').toBe(0);
      });

      test('step 2 swaps the circle for a marker, and keeps it clear of the form', async ({ page }) => {
        await gotoApp(page);
        await toDetails(page);
        await page.waitForTimeout(500); // the pan that slides the spot into view

        // A screen-fixed circle would drift off the spot as soon as the map
        // moved, so step 2 draws a map-anchored marker instead.
        await expect(page.locator('.crosshair')).toBeHidden();
        await expect(page.locator('.picked')).toHaveCount(1);

        const clear = await page.evaluate(() => {
          const mark = document.querySelector('.picked').getBoundingClientRect();
          const panel = document.querySelector('#addbar').getBoundingClientRect();
          return {
            onScreen: mark.top >= 0 && mark.bottom <= window.innerHeight,
            behindPanel: mark.bottom > panel.top && mark.top < panel.bottom,
          };
        });
        expect(clear.onScreen, 'the marked spot is on screen').toBe(true);
        expect(clear.behindPanel, 'the marked spot is behind the form').toBe(false);
      });

      test('the form keeps itself and its buttons on screen', async ({ page }) => {
        await gotoApp(page);
        await toDetails(page);

        // Landscape is the case that broke this: unbounded, the panel grew
        // taller than the screen and ran off the top, taking the buttons
        // with it.
        const panel = await page.locator('#addbar').boundingBox();
        expect(panel.y, 'the panel starts on screen').toBeGreaterThanOrEqual(0);
        expect(panel.y + panel.height,
               'the panel ends on screen').toBeLessThanOrEqual(size.height + 1);

        // Where it has to scroll to fit, the button row stays pinned to the
        // bottom of it rather than sinking below the fold.
        await expect(page.locator('#add-save')).toBeInViewport();
        await expect(page.locator('#add-back')).toBeInViewport();
      });
    });
  }

  test.describe('the coordinate it promises', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    // Zoom past CLUSTER_BELOW_ZOOM so a new machine draws as its own pin
    // rather than being folded into a counted bubble.
    async function zoomIn(page) {
      for (let i = 0; i < 4; i++) {
        await page.mouse.move(195, 300);
        await page.mouse.wheel(0, -400);
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(500);
    }

    const markerBox = (page) => page.evaluate(() => {
      const r = document.querySelector('.picked').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

    test('the machine is stored on the marked spot, even after the map is panned in step 2', async ({ page }) => {
      await gotoApp(page);
      await zoomIn(page);

      const before = await page.$$eval('.leaflet-marker-icon', (els) => els.map((e) => e.style.transform));

      await toDetails(page);
      await page.waitForTimeout(500);

      // Panning while the form is open is the case a screen-fixed circle got
      // wrong: the map moves, and the spot must not. Dragging on the strip
      // of map above the panel.
      await page.mouse.move(195, 200);
      await page.mouse.down();
      await page.mouse.move(120, 150, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(500);

      // Where the marker ended up after that pan is where the machine has to
      // land — it tracks the coordinate, not the screen.
      const spot = await markerBox(page);

      await page.fill('#add-name', 'Alvo Do Círculo');
      await page.fill('#add-town', 'Lisboa');
      await page.click('#add-save');
      await expect(page.locator('.toast')).toContainText('Máquina adicionada');

      // Pins are anchored dead centre (iconAnchor [13,13]), so the new one
      // should sit on the pixel the marker was on. Leaflet rounds its
      // transforms to whole pixels, hence the tolerance.
      const fresh = await page.$$eval('.leaflet-marker-icon', (els, prev) =>
        els.filter((e) => !prev.includes(e.style.transform)).map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }), before);

      expect(fresh.length, 'exactly one new marker').toBe(1);
      expect(Math.abs(fresh[0].x - spot.x), 'pin x vs marked spot x').toBeLessThanOrEqual(1.5);
      expect(Math.abs(fresh[0].y - spot.y), 'pin y vs marked spot y').toBeLessThanOrEqual(1.5);
    });

    test('the marker stays on its coordinate while the map moves under it', async ({ page }) => {
      await gotoApp(page);
      await zoomIn(page);
      await toDetails(page);
      await page.waitForTimeout(500);

      // Measured against a seeded pin rather than against the mouse: Leaflet
      // adds inertia after a drag, so the map travels further than the
      // gesture. What matters is not how far anything moved but that the
      // marker moved with the map, so an existing pin is the yardstick.
      const shot = () => page.evaluate(() => {
        const icons = [...document.querySelectorAll('.leaflet-marker-icon')];
        const pickEl = icons.find((e) => e.querySelector('.picked'));
        const refEl = icons.find((e) => !e.querySelector('.picked'));
        const mid = (e) => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        };
        return { pick: mid(pickEl), ref: mid(refEl) };
      });

      const before = await shot();
      await page.mouse.move(195, 200);
      await page.mouse.down();
      await page.mouse.move(115, 140, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(700);
      const after = await shot();

      const movedX = after.pick.x - before.pick.x;
      const movedY = after.pick.y - before.pick.y;
      expect(Math.abs(movedX), 'the map actually moved').toBeGreaterThan(20);
      expect(Math.abs(movedX - (after.ref.x - before.ref.x)),
             'marker moved with the map in x').toBeLessThanOrEqual(1.5);
      expect(Math.abs(movedY - (after.ref.y - before.ref.y)),
             'marker moved with the map in y').toBeLessThanOrEqual(1.5);
    });
  });
});
