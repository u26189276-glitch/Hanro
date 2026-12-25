/**
 * Plays the game in a real browser and fails on any console error.
 *
 *   npm run test:browser                 every check below, side by side
 *   npm run test:browser -- keys         one check: mouse, touch, keys, season or build
 *
 * Needs Chrome or Chromium. Set CHROME to its path if it is not found.
 */
import { createServer as http } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const chrome = process.env.CHROME ?? ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => existsSync(p));
/** Game time runs this much faster than the clock on the wall. */
const SPEED = 4;

const vite = await createServer({ root, server: { port: 5199, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await vite.listen();
const dev = 'http://127.0.0.1:5199/';
const browser = await chromium.launch(chrome ? { executablePath: chrome } : { channel: 'chrome' });

async function open(url, options = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options })).newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  return { page, errors };
}
async function newCareer(page) {
  await page.click('text=New career');
  await page.click('text=Name and colours');
  await page.click('text=Take charge');
}
async function answer(page) {
  while (await page.locator('.event').count()) {
    await page.locator('.event .option').first().click();
    const next = page.locator('.event >> text=Continue');
    if (await next.count()) await next.click();
  }
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};

async function match(how, options) {
  const { page, errors } = await open(dev, options);
  await page.evaluate((k) => {
    const now = performance.now.bind(performance);
    const raf = requestAnimationFrame.bind(window);
    const later = setTimeout.bind(window);
    const t0 = now();
    performance.now = () => t0 + (now() - t0) * k;
    window.requestAnimationFrame = (f) => raf(() => f(performance.now()));
    window.setTimeout = (f, ms, ...a) => later(f, (ms || 0) / k, ...a);
  }, SPEED);
  await newCareer(page);
  await answer(page);
  await page.click('text=Play match');
  await page.evaluate(async (o) => {
    const { pilot } = await import('/tools/pilot.ts');
    window.flight = pilot(window.app, o);
  }, { keys: how === 'keys', touch: how === 'touch' });
  await page.waitForSelector('.reportpage', { timeout: 110000 }).catch(async () => {
    const at = await page.evaluate(() => {
      const m = window.app.match;
      return `${m?.mode?.constructor.name} Q${m?.dir.quarter} ${m?.dir.phase.kind}, live ${m?.mode?.sim?.phase}, lesson ${m?.mode?.lesson?.active ? m.mode.lesson.step : 'done'}, panel ${document.querySelector('.overlay-host .panel')?.className}, ${JSON.stringify(window.flight)}`;
    });
    throw new Error(`the match got stuck: ${at}`);
  });
  const { modes, seconds, score, taught } = await page.evaluate(() => ({ ...window.flight, score: document.querySelector('.reportpage .result').innerText.replace(/\s+/g, ' '), taught: window.app.s.tutorialDone }));
  expect(taught, 'the tutorial did not finish');
  expect(modes.DriveMode > 4 && modes.OppMode > 4, 'too few attacks');
  return { errors, note: `${score}, ${(seconds / 60).toFixed(1)} minutes, ${JSON.stringify(modes)}` };
}

async function season() {
  const { page, errors } = await open(dev);
  await newCareer(page);
  while (await page.evaluate(() => window.app.s.phase === 'week')) {
    await answer(page);
    if (await page.locator('text=Skip match').count()) {
      await page.click('text=Skip match');
      await page.click('text=Skip it');
    } else await page.locator('.screen .option').first().click();
    await page.click('.reportpage .btn.main');
  }
  for (let i = 0; i < 6 && (await page.locator('.reviewpage').count()); i++) {
    if (await page.locator('.dialog').count()) await page.locator('.dialog .actions .btn').last().click();
    else await page.locator('.reviewpage .btn.main').first().click();
  }
  const state = () => page.evaluate(() => JSON.stringify(window.app.s));
  const before = await state();
  expect(JSON.parse(before).season === 2, 'season two did not start');
  await page.reload();
  await page.click('text=Continue');
  expect((await state()) === before, 'the save changed after a refresh');
  return { errors, note: 'season one finished, season two started, save survived a refresh' };
}

/** Serves the finished build with the headers from vercel.json, to prove that the content policy lets the game run. */
async function build() {
  expect(existsSync(join(root, 'dist/index.html')), 'run npm run build first');
  const headers = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers[0].headers;
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server = http((req, res) => {
    const file = join(root, 'dist', req.url === '/' ? 'index.html' : new URL(req.url, 'http://x').pathname);
    if (!existsSync(file)) return void res.writeHead(404).end();
    for (const h of headers) res.setHeader(h.key, h.value);
    res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
    res.end(readFileSync(file));
  }).listen(5198, '127.0.0.1');
  const { page, errors } = await open('http://127.0.0.1:5198/');
  await newCareer(page);
  await answer(page);
  await page.click('text=Play match');
  await page.waitForSelector('.board');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => !('app' in window)), 'the build leaks test hooks');
  server.close();
  return { errors, note: 'production build runs under the deployed security headers' };
}

const checks = {
  mouse: () => match('mouse'), touch: () => match('touch', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), keys: () => match('keys'), season, build,
};
const wanted = process.argv.slice(2).filter((a) => a in checks);
const results = await Promise.all((wanted.length ? wanted : Object.keys(checks)).map(async (name) => {
  try {
    const { errors, note } = await checks[name]();
    console.log(`${errors.length ? 'FAIL' : 'ok  '} ${name}: ${note}${errors.length ? `\n     ${errors.slice(0, 5).join('\n     ')}` : ''}`);
    return !errors.length;
  } catch (e) {
    console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`);
    return false;
  }
}));
await browser.close();
await vite.close();
process.exit(results.every(Boolean) ? 0 : 1);
