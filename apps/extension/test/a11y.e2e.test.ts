import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { createRequire } from 'node:module';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asPostSite,
  browserAvailable,
  launchWithExtension,
  openAll,
  startServer,
  type Loaded,
} from './browser.js';

/**
 * Accessibility of the side panel, checked in a real Chromium (PLAN.md section 7): an automated
 * WCAG audit (axe-core) in every state a person meets, plus the things an audit cannot see:
 * keyboard use, text size, and where the reading position goes after a check.
 */
const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

interface Violation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; failureSummary?: string }[];
}

async function audit(page: Page): Promise<string[]> {
  // Everything is audited, also what starts closed.
  await openAll(page);
  await page.evaluate(axeSource);
  const violations = (await page.evaluate(async () => {
    const axe = (
      window as unknown as { axe: { run(o: unknown): Promise<{ violations: unknown[] }> } }
    ).axe;
    const result = await axe.run({
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
      },
    });
    return result.violations;
  })) as Violation[];
  return violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} at ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
}

describe.skipIf(!browserAvailable())('side panel accessibility', () => {
  let loaded: Loaded;
  let server: Server;
  let base = '';

  beforeAll(async () => {
    ({ server, base } = await startServer());
    loaded = await launchWithExtension();
  }, 240_000);

  afterAll(async () => {
    await loaded?.close();
    server?.close();
  });

  const checked = async (url: string, scheme: 'light' | 'dark' = 'light') => {
    const { panel } = await loaded.openPanelFor(url);
    await panel.emulateMedia({ colorScheme: scheme });
    await panel.setViewportSize({ width: 380, height: 900 });
    await panel.getByRole('button', { name: 'Check this page' }).click();
    await expect.poll(() => panel.locator('.scam').count(), { timeout: 90_000 }).toBe(1);
    return panel;
  };

  it('passes the audit before a check, in light and dark colours', async () => {
    const { panel } = await loaded.openPanelFor(`${base}/calm-page.html`);
    await expect
      .poll(() => panel.locator('#setup-text').innerText(), { timeout: 60_000 })
      .not.toBe('');
    expect(await audit(panel)).toEqual([]);
    await panel.emulateMedia({ colorScheme: 'dark' });
    expect(await audit(panel)).toEqual([]);
  }, 240_000);

  it('passes the audit with a scam warning and picture results, in light and dark colours', async () => {
    expect(await audit(await checked(`${base}/scam-page.html`))).toEqual([]);
    expect(await audit(await checked(`${base}/scam-page.html`, 'dark'))).toEqual([]);
  }, 240_000);

  it('passes the audit with one small sign and the report button showing', async () => {
    expect(await audit(await checked(`${base}/small-sign-page.html`))).toEqual([]);
    expect(await audit(await checked(`${base}/small-sign-page.html`, 'dark'))).toEqual([]);
  }, 240_000);

  it('passes the audit with pictures the page describes as AI-made', async () => {
    expect(await audit(await checked(`${base}/claims-page.html`))).toEqual([]);
  }, 240_000);

  it("passes the audit with a post's own words about AI showing", async () => {
    const panel = await checked(`${asPostSite(base)}/p/post-page/`);
    expect(await panel.locator('.page-says').count()).toBe(1);
    expect(await audit(panel)).toEqual([]);
    expect(await audit(await checked(`${asPostSite(base)}/p/post-page/`, 'dark'))).toEqual([]);
  }, 240_000);

  it('passes the audit with video results and in large-text mode', async () => {
    const panel = await checked(`${base}/video-page.html`);
    await panel.getByRole('button', { name: 'Larger text' }).click();
    expect(await audit(panel)).toEqual([]);
    // Large text must not push anything off the side of a narrow panel.
    const overflow = await panel.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await panel.getByRole('button', { name: 'Larger text' }).click();
  }, 240_000);

  it('uses text of 18 pixels or more, 22 in large-text mode, and remembers the choice', async () => {
    const panel = await checked(`${base}/scam-page.html`);
    const smallest = () =>
      panel.evaluate(() => {
        let min = Infinity;
        for (const el of document.querySelectorAll<HTMLElement>('body *')) {
          const hasText = [...el.childNodes].some(
            (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
          );
          if (!hasText || el.offsetParent === null) continue;
          min = Math.min(min, parseFloat(getComputedStyle(el).fontSize));
        }
        return min;
      });
    expect(await smallest()).toBeGreaterThanOrEqual(18);
    await panel.getByRole('button', { name: 'Larger text' }).click();
    expect(await smallest()).toBeGreaterThanOrEqual(22);
    // The choice is kept for next time.
    await panel.reload();
    await expect
      .poll(() => panel.getByRole('button', { name: 'Larger text' }).getAttribute('aria-pressed'))
      .toBe('true');
    await panel.getByRole('button', { name: 'Larger text' }).click();
  }, 240_000);

  it('can be used with the keyboard alone, and moves to the result after a check', async () => {
    const { panel } = await loaded.openPanelFor(`${base}/scam-page.html`);
    await panel.locator('body').focus();
    await panel.keyboard.press('Tab');
    // The first stop is the main button, and it shows a focus ring.
    expect(await panel.evaluate(() => document.activeElement?.id)).toBe('check');
    const ring = await panel.evaluate(() => getComputedStyle(document.activeElement!).outlineWidth);
    expect(parseFloat(ring)).toBeGreaterThanOrEqual(3);
    await panel.keyboard.press('Enter');
    await expect.poll(() => panel.locator('.scam').count(), { timeout: 90_000 }).toBe(1);
    // After the check, reading continues at the result, not back at the top.
    expect(await panel.evaluate(() => document.activeElement?.id)).toBe('results');
    // The headline is in view once the part above it has folded away, also in a short panel.
    await panel.setViewportSize({ width: 380, height: 600 });
    await panel.getByRole('button', { name: 'Check again' }).click();
    await expect.poll(() => panel.locator('.scam').count(), { timeout: 90_000 }).toBe(1);
    await openAll(panel);
    const headline = (await panel.locator('.headline').boundingBox())!;
    expect(headline.y).toBeGreaterThanOrEqual(0);
    expect(headline.y + headline.height).toBeLessThanOrEqual(600);
    // Every control can be reached with Tab, and each has a name.
    const names: string[] = [];
    for (let i = 0; i < 12; i++) {
      await panel.keyboard.press('Tab');
      const name = await panel.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el === null || el === document.body
          ? ''
          : (el.innerText || el.getAttribute('aria-label') || '').trim();
      });
      if (name !== '') names.push(name);
    }
    expect(names).toEqual(
      expect.arrayContaining([
        'Set up the picture check',
        'Read the result aloud',
        'Larger text',
        'Quiet checks while I browse',
      ]),
    );
    // Buttons are big enough to hit (at least 44 pixels high).
    const heights = await panel.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((b) => b.offsetParent !== null)
        .map((b) => b.getBoundingClientRect().height),
    );
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  }, 240_000);

  it('shows findings opened and quiet results closed, and stays still when asked to', async () => {
    const panel = await checked(`${base}/scam-page.html`);
    const open = await panel.evaluate(() =>
      [...document.querySelectorAll<HTMLDetailsElement>('.card > details')].map(
        (d) => `${d.querySelector('.card-title')!.textContent}: ${d.open ? 'open' : 'closed'}`,
      ),
    );
    expect(open).toContain('Picture 2: Made with AI: open');
    // Nothing clear was found, but its signature is broken: that is worth seeing.
    expect(open).toContain('Picture 1: No clear signs: open');
    expect(open).toContain('Picture 3: No clear signs: closed');
    // A closed line opens with the keyboard.
    const line = panel.locator('.card > details', { hasText: 'Picture 3' });
    await line.locator('summary').focus();
    await panel.keyboard.press('Enter');
    expect(await line.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
    // With "reduce motion" on, nothing moves, also while a check runs.
    await panel.emulateMedia({ reducedMotion: 'reduce' });
    const moving = await panel.evaluate(() => {
      document.body.dataset['state'] = 'working';
      return document.getAnimations().length;
    });
    expect(moving).toBe(0);
  }, 240_000);
});
