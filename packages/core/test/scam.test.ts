import { describe, expect, it } from 'vitest';
import { analyzeScam, scamPageOf } from '../src/index.js';

const rules = (text: string) =>
  analyzeScam({ text })
    .hits.map((h) => h.rule)
    .sort();

describe('analyzeScam', () => {
  it('flags a classic gift-card demand as high risk with plain reasons', () => {
    const r = analyzeScam({
      text: 'This is the IRS. You owe back taxes and a warrant has been issued for your arrest. Pay today with Google Play gift cards and read me the numbers. Do not tell your family.',
    });
    expect(r.risk).toBe('high');
    expect(r.reasons).toEqual(
      expect.arrayContaining([
        'scam_unusual_payment',
        'scam_threat',
        'scam_secrecy',
        'scam_impersonation',
      ]),
    );
    expect(r.signals.every((s) => s.kind === 'scam_rule' && s.score <= 1)).toBe(true);
  });

  it('does not flag a store selling gift cards', () => {
    // "Ends tonight" is a time limit, which on its own is everyday language.
    expect(
      analyzeScam({ text: 'Buy a $50 gift card and get a $10 bonus card. Offer ends tonight.' })
        .risk,
    ).toBe('none');
  });

  it('counts a time limit only next to a request or a threat', () => {
    // Reported from real use: a YouTube description was marked for "in 20 minutes".
    for (const text of [
      "Frank Herbert's Children of Dune explained in 20 minutes",
      'Dinner is ready in 30 minutes. Recipe below.',
      'Hurry, the sale ends today or tomorrow at the latest.',
    ]) {
      const r = analyzeScam({ text, pageHost: 'www.youtube.com' });
      expect(r.risk, text).toBe('none');
      expect(r.hits, text).toEqual([]);
    }
    const withThreat = analyzeScam({
      text: 'Respond within 24 hours or your account will be closed.',
    });
    expect(withThreat.risk).toBe('medium');
    expect(withThreat.reasons).toEqual(['scam_threat', 'scam_urgency']);
  });

  it('ignores warnings that say what a bank will never do', () => {
    const r = analyzeScam({
      text: 'We will never ask you to pay with gift cards or to read back a security code. Never share your PIN.',
    });
    expect(r.risk).toBe('none');
  });

  it('ignores sentences that describe scams instead of making demands', () => {
    const r = analyzeScam({
      text: 'Scammers may say your account is locked and insist you pay with gift cards. Hang up and call your bank.',
    });
    expect(r.risk).toBe('none');
  });

  it('only treats threats aimed at the reader as threats', () => {
    expect(rules('Police arrested a man downtown on Tuesday.')).toEqual([]);
    expect(rules('There is a warrant for your arrest.')).toEqual(['threat']);
  });

  it('catches a grandparent scam spread over several sentences', () => {
    expect(
      rules(
        "Grandma, it's me. I was in an accident and I'm in jail. I need money for bail, please send it today.",
      ),
    ).toContain('family_emergency');
  });

  it('does not treat a normal family message as an emergency', () => {
    expect(
      analyzeScam({ text: "Hi Grandma, it's me! Practice ran late, I'll be there at 7." }).risk,
    ).toBe('none');
  });

  it('spots a look-alike bank domain in the text', () => {
    const r = analyzeScam({
      text: 'Verify your account at https://wellsfargo-secure-verify.com/login today.',
    });
    expect(r.hits.map((h) => h.rule)).toContain('lookalike_domain');
  });

  it('spots a link whose text and destination differ', () => {
    const r = analyzeScam({
      text: 'Sign in to view your statement.',
      links: [{ text: 'www.paypal.com', href: 'https://paypal.account-check.ru/login' }],
    });
    expect(r.hits.map((h) => h.rule)).toEqual(
      expect.arrayContaining(['link_mismatch', 'lookalike_domain']),
    );
  });

  it("does not judge a conversation on an AI assistant's chat page as a message", () => {
    // Reported from real use (claude.ai): "tell Claude Code", "cut off", "right away".
    const text =
      'Tell Claude Code to fix the build right away. The last answer was cut off, please continue.';
    expect(analyzeScam({ text, pageHost: 'claude.ai' }).risk).toBe('none');
    // Address checks still run there.
    expect(
      analyzeScam({
        text,
        pageHost: 'claude.ai',
        links: [{ text: 'www.paypal.com', href: 'https://paypal.account-check.ru/login' }],
      }).hits.map((h) => h.rule),
    ).toContain('link_mismatch');
  });

  it('does not judge a search results page as a message (report 2026-11-29)', () => {
    // Searching "scam": the excerpts describe scams.
    const text =
      'Investment fraud. Guaranteed high returns with little or no risk. Pay a fee to release your winnings.';
    const results = analyzeScam({
      text,
      ...scamPageOf('https://www.google.com/search?q=scam'),
      links: [{ text: 'www.google.co.il', href: 'https://www.google.co.il/' }],
    });
    expect(results.risk).toBe('none');
    expect(analyzeScam({ text, ...scamPageOf('https://www.bing.com/search?q=scam') }).risk).toBe(
      'none',
    );
    // The same words on another Google page, or on an ordinary site, still count.
    expect(analyzeScam({ text, ...scamPageOf('https://www.google.com/maps') }).risk).not.toBe(
      'none',
    );
    expect(analyzeScam({ text, ...scamPageOf('https://example.com/search') }).risk).not.toBe(
      'none',
    );
    // Links on a results page are still checked.
    expect(
      analyzeScam({
        text,
        ...scamPageOf('https://www.google.com/search?q=scam'),
        links: [{ text: 'www.paypal.com', href: 'https://paypal.account-check.ru/login' }],
      }).hits.map((h) => h.rule),
    ).toContain('link_mismatch');
  });

  it('does not read product names or a cut-off reply as a scam', () => {
    expect(
      rules('Tell Claude Code to run the tests. Send the source code to the reviewer.'),
    ).toEqual([]);
    expect(rules('The video was cut off at the end.')).toEqual([]);
    expect(rules('Read me the code we just texted you.')).toEqual(['code_request']);
    expect(rules('Your power will be cut off today.')).toContain('threat');
    expect(rules('We will disconnect your service.')).toContain('threat');
  });

  it('stacks independent too-good-to-be-true claims', () => {
    const one = analyzeScam({ text: 'You have won a prize.' }).score;
    const two = analyzeScam({
      text: 'You have won a prize. Guaranteed returns of 30% a month, zero risk.',
    }).score;
    expect(two).toBeGreaterThan(one);
  });

  it('understands texting shorthand', () => {
    expect(rules('U have won a cash prize! Claim ur prize now.')).toContain('too_good');
  });

  it('returns no hits for ordinary text', () => {
    expect(
      analyzeScam({ text: 'Preheat the oven to 350 degrees and bake for 35 minutes.' }),
    ).toMatchObject({
      risk: 'none',
      score: 0,
      hits: [],
    });
  });
});
