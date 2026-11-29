/**
 * Domain helpers for impersonation checks: URL extraction, registrable domain, brand look-alikes.
 * Pure string logic, no network (ADR-0003).
 */

export interface Brand {
  name: string;
  /** Tokens that, when found in a host label, suggest the host claims to be this brand. */
  tokens: string[];
  /** Registrable domains the brand really uses. */
  domains: string[];
  /**
   * The brand's own name under every country ending (google.co.il, google.de, google.com.au).
   * Only for brands known to hold their name in nearly every country.
   */
  everyCountry?: boolean;
  /**
   * Internet endings the brand owns outright (".microsoft", ".google"): nobody else can have an
   * address there, so any address under them is the brand's own.
   */
  endings?: string[];
}

export const BRANDS: Brand[] = [
  { name: 'PayPal', tokens: ['paypal'], domains: ['paypal.com', 'paypal.me'] },
  {
    name: 'Amazon',
    tokens: ['amazon', 'amzn'],
    domains: [
      'amazon.com',
      'amazon.co.uk',
      'amazon.ca',
      'amazon.de',
      'amazon.com.au',
      'amzn.to',
      'amazon.in',
    ],
    endings: ['amazon', 'aws'],
  },
  {
    name: 'Apple',
    tokens: ['apple', 'appleid', 'icloud', 'itunes'],
    domains: ['apple.com', 'icloud.com'],
    endings: ['apple'],
  },
  {
    name: 'Microsoft',
    tokens: ['microsoft', 'windows', 'office365', 'outlook'],
    domains: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'windows.com'],
    endings: ['microsoft', 'windows', 'office', 'xbox', 'azure', 'bing'],
  },
  {
    name: 'Google',
    tokens: ['google', 'gmail'],
    domains: ['google.com', 'gmail.com', 'youtube.com'],
    endings: ['google', 'youtube', 'gmail'],
    everyCountry: true,
  },
  { name: 'Netflix', tokens: ['netflix'], domains: ['netflix.com'], endings: ['netflix'] },
  { name: 'Wells Fargo', tokens: ['wellsfargo'], domains: ['wellsfargo.com'] },
  { name: 'Chase', tokens: ['chase'], domains: ['chase.com'], endings: ['chase'] },
  { name: 'Bank of America', tokens: ['bankofamerica', 'bofa'], domains: ['bankofamerica.com'] },
  { name: 'Citi', tokens: ['citibank'], domains: ['citi.com', 'citibank.com'], endings: ['citi'] },
  { name: 'USPS', tokens: ['usps'], domains: ['usps.com'] },
  { name: 'UPS', tokens: ['ups'], domains: ['ups.com'], endings: ['ups'] },
  { name: 'FedEx', tokens: ['fedex'], domains: ['fedex.com'], endings: ['fedex'] },
  { name: 'DHL', tokens: ['dhl'], domains: ['dhl.com', 'dhl.de'], endings: ['dhl'] },
  { name: 'Royal Mail', tokens: ['royalmail'], domains: ['royalmail.com'] },
  {
    name: 'E-ZPass',
    tokens: ['ezpass', 'e-zpass'],
    domains: [
      'e-zpassny.com',
      'ezpassnj.com',
      'ezpassva.com',
      'ezpassmd.com',
      'e-zpassiag.com',
      'ezpassde.com',
      'ezpassma.com',
      'ezpass.com',
    ],
  },
  { name: 'SunPass', tokens: ['sunpass'], domains: ['sunpass.com'] },
  { name: 'IRS', tokens: ['irs'], domains: ['irs.gov'] },
  { name: 'Social Security', tokens: ['ssa', 'socialsecurity'], domains: ['ssa.gov'] },
  { name: 'Medicare', tokens: ['medicare'], domains: ['medicare.gov', 'cms.gov'] },
  { name: 'Facebook', tokens: ['facebook'], domains: ['facebook.com', 'fb.com'] },
  { name: 'Instagram', tokens: ['instagram'], domains: ['instagram.com'] },
  { name: 'WhatsApp', tokens: ['whatsapp'], domains: ['whatsapp.com'] },
];

/**
 * Sites whose company uses several addresses, for telling whether a link's written address and
 * its destination belong to the same owner ("gmail.com" leading to accounts.google.com). The
 * brands above, plus sites that are not impersonated often enough to be brands.
 */
const OTHER_OWNERS: { name: string; domains: string[] }[] = [
  {
    name: 'GitHub',
    domains: [
      'github.com',
      'github.blog',
      'github.io',
      'githubusercontent.com',
      'githubassets.com',
      'githubstatus.com',
    ],
  },
];

/** Is the host one of these names under a country ending ("google.co.il" for google.com)? */
function underCountryEnding(host: string, domains: string[]): boolean {
  const m = /(?:^|\.)([a-z0-9-]+)\.(?:(?:co|com)\.)?([a-z]{2})$/.exec(host);
  if (m === null || !COUNTRY_TLDS.has(m[2]!)) return false;
  return domains.some((d) => d.endsWith('.com') && d.slice(0, -4) === m[1]);
}

/** The company a registrable domain (or a host under a brand's own ending) belongs to. */
export function siteOwner(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, '');
  const reg = registrableDomain(h);
  const ending = h.split('.').pop()!;
  for (const brand of BRANDS) {
    if (brand.domains.includes(reg) || brand.endings?.includes(ending) === true) return brand.name;
    if (brand.everyCountry === true && underCountryEnding(h, brand.domains)) return brand.name;
  }
  for (const owner of OTHER_OWNERS) if (owner.domains.includes(reg)) return owner.name;
  return null;
}

/**
 * Chat pages of AI assistants. What is on them is a conversation the reader is having: their own
 * words and the assistant's answers, not a message someone sent them. The message rules are not
 * run there; the address and link checks still are.
 */
const AI_ASSISTANT_SITES = [
  'claude.ai',
  'chatgpt.com',
  'chat.openai.com',
  'gemini.google.com',
  'copilot.microsoft.com',
  'chat.deepseek.com',
  'chat.mistral.ai',
  'perplexity.ai',
  'grok.com',
];

export function isAiAssistantSite(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return AI_ASSISTANT_SITES.some((site) => h === site || h.endsWith(`.${site}`));
}

/**
 * A search engine's results page. Its text is excerpts from other sites, picked by what the reader
 * searched for: search for "scam" and every excerpt describes scams. It is not a message to the
 * reader, so the message rules are not run there; the address and link checks still are.
 */
export function isSearchResultsPage(host: string, path: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  const p = path.toLowerCase();
  if (/^(?:www\.)?google\./.test(h) && siteOwner(h) === 'Google') return p.startsWith('/search');
  if (h === 'www.bing.com' || h === 'bing.com') return p.startsWith('/search');
  if (h === 'duckduckgo.com' || h === 'html.duckduckgo.com')
    return p === '/' || p.startsWith('/html');
  if (h === 'search.yahoo.com' || h === 'search.brave.com' || h === 'www.ecosia.org')
    return p.startsWith('/search');
  return false;
}

/** Two-level public suffixes we see in practice. A full PSL is overkill for these checks. */
const TWO_LEVEL_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'gov.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.il',
  'org.il',
  'gov.il',
  'co.jp',
  'com.br',
  'co.nz',
  'co.za',
  'com.mx',
  'co.in',
  'com.sg',
  'com.tr',
]);

export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  return TWO_LEVEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

const URL_RE =
  /\b(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]+))(?::\d+)?(?:\/[^\s"'<>)]*)?/gi;

/** Hosts mentioned in free text ("visit paypal-secure.com/login"). Bare words like "Medicare" don't count. */
export function extractHosts(text: string): string[] {
  const hosts = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    const host = m[1]!.toLowerCase();
    const tld = host.split('.').pop()!;
    // Avoid "e.g", "U.S" and sentence joins like "today.Call": require a plausible TLD.
    if (!/^(xn--[a-z0-9-]+|[a-z]{2,24})$/.test(tld) || COMMON_WORD_TLDS.has(tld)) continue;
    // Two-letter endings are country endings, and only those that exist count: "Node.js" and
    // "Next.js" are names of software, not addresses (.js is no country).
    if (tld.length === 2 && !COUNTRY_TLDS.has(tld)) continue;
    hosts.add(host);
  }
  return [...hosts];
}

/** Two-letter endings in use on the internet (IANA root zone, 2026). */
const COUNTRY_TLDS = new Set(
  (
    'ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo bq ' +
    'br bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm ' +
    'do dz ec ee eg er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs ' +
    'gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn ' +
    'kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ' +
    'ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn ' +
    'pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st su sv ' +
    'sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug uk us uy uz va vc ve vg vi ' +
    'vn vu wf ws ye yt za zm zw'
  ).split(' '),
);

/** Things that look like TLDs but are usually sentence fragments ("now.Call", "Mr.Smith"). */
const COMMON_WORD_TLDS = new Set(['call', 'please', 'you', 'the', 'and', 'smith', 'it', 'we', 'i']);

export const SUSPICIOUS_TLDS = new Set([
  'top',
  'xyz',
  'info',
  'online',
  'click',
  'link',
  'live',
  'shop',
  'site',
  'icu',
  'buzz',
  'rest',
  'cam',
  'work',
  'support',
]);

export interface LookalikeHit {
  host: string;
  brand: string;
  why: 'brand_in_foreign_domain' | 'near_miss_spelling' | 'punycode';
}

const HOMOGLYPHS: [RegExp, string][] = [
  [/0/g, 'o'],
  [/1/g, 'l'],
  [/3/g, 'e'],
  [/5/g, 's'],
  [/rn/g, 'm'],
  [/vv/g, 'w'],
];

function deHomoglyph(s: string): string {
  return HOMOGLYPHS.reduce((acc, [re, to]) => acc.replace(re, to), s);
}

/** Damerau-free Levenshtein distance, small strings only. */
export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array<number>(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[a.length]![b.length]!;
}

/** Does this host pretend to belong to a known brand it doesn't belong to? */
export function checkLookalike(host: string): LookalikeHit | null {
  const h = host.toLowerCase();
  const reg = registrableDomain(h);
  if (h.split('.').some((l) => l.startsWith('xn--')))
    return { host: h, brand: 'unknown', why: 'punycode' };
  // An address under a brand's own ending (m365.cloud.microsoft) can only be that brand's.
  const ending = h.split('.').pop()!;
  if (BRANDS.some((b) => b.endings?.includes(ending) === true)) return null;
  const labels = h.split(/[.-]/).filter(Boolean);
  const regLabel = deHomoglyph(reg.split('.')[0]!.replace(/-/g, ''));
  const owner = siteOwner(h);
  for (const brand of BRANDS) {
    if (brand.domains.includes(reg) || owner === brand.name) continue;
    const claims = brand.tokens.some((t) => {
      const tok = t.replace(/-/g, '');
      return labels.some((l) => (tok.length >= 5 ? l.includes(tok) : l === tok));
    });
    if (claims) return { host: h, brand: brand.name, why: 'brand_in_foreign_domain' };
    for (const t of brand.tokens) {
      const tok = t.replace(/-/g, '');
      if (tok.length < 5) continue;
      const d = editDistance(regLabel, tok);
      // One edit at most: real brands are often a couple of letters apart (icici vs citi).
      // Distance 0 here means a digit or letter-pair swap (paypa1, arnazon), since the brand's
      // real domains were skipped above.
      if (d <= 1) return { host: h, brand: brand.name, why: 'near_miss_spelling' };
    }
  }
  return null;
}

/** Short-link services of big platforms, and the sites on which they are just how links look. */
const OWN_SHORT_LINKS: Record<string, string[]> = {
  't.co': ['x.com', 'twitter.com'],
  'lnkd.in': ['linkedin.com'],
  'fb.me': ['facebook.com'],
  'redd.it': ['reddit.com'],
  'youtu.be': ['youtube.com'],
};

/** Query parameters in which sites carry the real destination of an outgoing link. */
const DESTINATION_PARAMS = ['q', 'u', 'url', 'target', 'to', 'dest', 'destination'];

/**
 * Where a link really goes. Big sites route outgoing links through their own "you are leaving"
 * address (youtube.com/redirect?q=..., l.facebook.com/l.php?u=..., google.com/url?q=...); the
 * destination is then in a query parameter.
 */
export function linkDestination(href: string): URL | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  for (const name of DESTINATION_PARAMS) {
    const value = url.searchParams.get(name);
    if (value === null || !/^https?:\/\//i.test(value)) continue;
    try {
      return new URL(value);
    } catch {
      // Not an address after all.
    }
  }
  return url;
}

/**
 * Link whose visible text names a different site (or brand) than where it really goes.
 *
 * `pageHost` is the site the link is ON, when the text comes from a web page and not from a
 * message. On a page, two everyday cases are not a mismatch:
 * - the link goes to the page's own site (a site's "Facebook" button that leads to its own share
 *   page; an address in a video description that the video site routes through itself);
 * - the text only names a brand ("Facebook", "PayPal"). Pages are full of such buttons. In a
 *   message, a link called "PayPal" that goes elsewhere is a warning sign, and stays one.
 * A written address that leads to a different site is a mismatch everywhere.
 */
export function checkLinkMismatch(
  linkText: string,
  href: string,
  pageHost?: string,
): string | null {
  const destination = linkDestination(href);
  if (destination === null) return null;
  const target = registrableDomain(destination.hostname);
  let direct: string;
  try {
    direct = registrableDomain(new URL(href).hostname);
  } catch {
    return null;
  }
  const page = pageHost === undefined ? null : registrableDomain(pageHost);
  // A platform's own short links, on that platform: where they lead cannot be read from them.
  if (page !== null && OWN_SHORT_LINKS[direct]?.includes(page) === true) return null;
  const shown = extractHosts(linkText)[0];
  const named = shown === undefined ? null : registrableDomain(shown);
  // A link that stays on the page's own site is ordinary, unless it is written as the address
  // of a well-known brand: "www.paypal.com" leading back into the same unknown site is the
  // classic trick of a fake login page.
  const namesBrand = named !== null && BRANDS.some((b) => b.domains.includes(named));
  if (page !== null && target === page && !namesBrand) return null;
  if (named !== null) {
    // The written address is where the link ends up (possibly through the site's own redirect).
    if (named === target || named === direct) return null;
    // Two addresses of one company ("gmail.com" leading to accounts.google.com).
    const owner = siteOwner(named);
    if (owner !== null && owner === siteOwner(destination.hostname)) return null;
    return `${shown} -> ${target}`;
  }
  if (page !== null) return null;
  const text = linkText.toLowerCase();
  for (const brand of BRANDS) {
    const named = new RegExp(`\\b${brand.name.toLowerCase().replace(/\s+/g, '\\s*')}\\b`).test(
      text,
    );
    if (named && siteOwner(destination.hostname) !== brand.name)
      return `${brand.name} -> ${target}`;
  }
  return null;
}
