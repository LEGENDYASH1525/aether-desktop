const key = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const synonyms = [
  ['googlechrome', 'chrome', 'chromebrowser', 'googlechromebrowser'],
  ['microsoftedge', 'edge', 'edgebrowser'],
  ['brave', 'bravebrowser'],
  ['firefox', 'mozillafirefox'],
  ['visualstudiocode', 'vscode'],
  ['excel', 'msexcel', 'microsoftexcel'],
  ['word', 'msword', 'microsoftword'],
  ['powerpoint', 'mspowerpoint', 'microsoftpowerpoint'],
  ['calc', 'calculator'],
  ['paint', 'mspaint'],
  ['sklauncher', 'sklauncherminecraft'],
];
export function searchApps(entries, query) {
  const needle = key(query);
  const group = synonyms.find((g) => g.includes(needle)) || [needle];
  const exact = [],
    partial = [];
  for (const item of entries) {
    const name = key(item.name);
    if (needle && group.includes(name)) exact.push(item);
    else if (!needle || group.some((alias) => name.includes(alias))) partial.push(item);
  }
  return { matches: [...exact, ...partial], unique: exact.length === 1 ? exact[0] : null };
}

// Only route explicit desktop commands. Preserve capitalization and punctuation in dictation.
export function command(text) {
  const s = text.trim();
  const typed =
    s.match(/^(?:please )?type(?: this(?: text)?)?(?:\s*[:,]\s*|\s+)(.+)$/i) ||
    s.match(/^(.+?)[, ]+type this[.!?]?$/i);
  if (typed) return { kind: 'type-text', value: typed[1].trim().replace(/^["“](.*)["”]$/, '$1') };
  const extra = controlCommand(s);
  if (extra) return extra;
  const win = windowCommand(s);
  if (win) return win;
  const direct = directCommand(s);
  if (direct) return direct;
  const match = s.match(
    /^(?:please )?(open|start|launch)\s+(?:the )?(.+?)(?: on my (?:pc|computer))?(?: please)?[.!?]*$/i,
  );
  if (!match || /\btimer\b/i.test(match[2])) return null;
  return { kind: /^(?:open|launch|start)$/i.test(match[1]) ? 'open' : 'close-app', value: match[2] };
}

export function webAddress(raw) {
  if (typeof raw !== 'string' || raw.length > 1500 || /[\s\\@"<>\x00-\x1f]/.test(raw)) return null;
  const name = /^youtube$/i.test(raw) ? 'youtube.com' : raw;
  try {
    const u = new URL(/^https?:\/\//i.test(name) ? name : 'https://' + name);
    if (
      !/^https?:$/.test(u.protocol) ||
      u.port ||
      u.username ||
      u.password ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(u.hostname) ||
      /\.(local|internal|localhost|lan|exe|cmd|bat|ps1|jar|msi|lnk)$/i.test(u.hostname)
    )
      return null;
    u.protocol = 'https:';
    return u.href;
  } catch {
    return null;
  }
}
export function directCommand(s) {
  if (typeof s !== 'string') return null;
  const t = s
    .trim()
    .replace(/[.!]+$/, '')
    .replace(/^please\s+/i, '');
  if (
    /^(?:demo|demonstrate|show) (?:the |your )?(?:mouse|mosue|pointer|cursor) (?:movement|demo)$/.test(
      t.toLowerCase(),
    )
  )
    return { kind: 'pointer', value: 'demo' };
  const move = t.match(
    /^(?:(?:show|move|point|hide|click) (?:the |your |aether )?(?:mouse|mosue|pointer|cursor)|click here)(?: (?:to |at )?(center|top left|top right|bottom left|bottom right|left|right|up|down|[0-9]{1,3}%?[, ]+\s*[0-9]{1,3}%?))?$/i,
  );
  if (move) {
    let value = /^hide/i.test(t)
      ? 'hide'
      : /^click/i.test(t)
        ? 'click'
        : (move[1] || 'center').toLowerCase();
    if (/^\d/.test(value)) value = value.match(/\d+/g).join(',');
    return { kind: 'pointer', value };
  }
  const m = t.match(
    /^(?:(?:open|launch|start) (?:google )?(chrome|edge|brave|firefox|browser)(?: browser)?[, ]+(?:and )?(?:go to|visit|navigate to|open)|open|go to|visit|navigate to)\s+(\S+?)(?: in (?:google )?(chrome|edge|brave|firefox))?$/i,
  );
  if (!m) return null;
  const url = webAddress(m[2]);
  const browser = (m[1] || m[3] || 'default').toLowerCase();
  return url
    ? { kind: 'navigate', value: (browser === 'browser' ? 'default' : browser) + ' ' + url }
    : null;
}

// Window order is front to back. Never infer a bulk close from an app name alone.
export function windowCommand(text) {
  const tab = tabCommand(text);
  if (tab) return tab;
  if (typeof text !== 'string') return null;
  const m = text
    .trim()
    .match(
      /^(?:please )?(close|quit|exit|minimi[sz]e|maximi[sz]e|restore|switch to|focus)\s+(.+?)(?: on my (?:pc|computer))?(?: please)?[.!?]*$/i,
    );
  if (!m) return null;
  const op = m[1].toLowerCase().replace('ise', 'ize');
  let value = m[2].replace(/^the\s+/i, '').trim();
  const prefix = value.match(
    /^(all|both|two|2|second|first|one|1|current|active|other)(?: of)?(?: the)?\s+(.+)$/i,
  );
  let scope = prefix?.[1]?.toLowerCase();
  if (prefix) value = prefix[2];
  value = value
    .replace(/^(?:windows?|instances?) of /i, '')
    .replace(/\s+(?:windows?|instances?|browsers?)$/i, '')
    .trim();
  if (!value || /^(?:all|both|everything|windows?|instances?|apps?|programs?|tabs?)$/i.test(value))
    return null;
  if (['minimize', 'maximize', 'restore', 'switch to', 'focus'].includes(op))
    return scope ? null : { kind: op === 'switch to' ? 'focus' : op, value };
  const kind =
    scope === 'all'
      ? 'close-all'
      : ['both', 'two', '2'].includes(scope)
        ? 'close-both'
        : ['second', 'other'].includes(scope)
          ? 'close-second'
          : 'close-app';
  return { kind, value };
}

// Keep tab requests separate from process and window names.
export function tabCommand(text) {
  if (typeof text !== 'string') return null;
  const match = text.trim().match(/^(?:please )?close\s+(?:the )?(.+?)(?: please)?[.!?]*$/i);
  if (!match) return null;
  let site = match[1]
    .replace(/\s+(?:in|on|from) (?:google )?(?:chrome|edge|brave)$/i, '')
    .replace(/^(?:(?:browser )?tab (?:for |with )?)/i, '')
    .replace(/\s+(?:browser )?tab$/i, '')
    .trim()
    .replace(/\s*\.\s*/g, '.');
  if (/^you\s*tube(?: dot com)?$/i.test(site)) site = 'youtube.com';
  const url = webAddress(site);
  if (!url) return null;
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (!host.includes('.')) return null;
  return { kind: 'close-tab', value: host };
}

// Shared parser for typed, spoken and reviewed steps. No shell or free-form key sequences.
const destinations = {
  youtube: ['https://www.youtube.com/results', 'search_query'],
  google: ['https://www.google.com/search', 'q'],
  github: ['https://github.com/search', 'q'],
  wikipedia: ['https://en.wikipedia.org/w/index.php', 'search'],
  maps: ['https://www.google.com/maps/search/', 'query'],
  bing: ['https://www.bing.com/search', 'q'],
  duckduckgo: ['https://duckduckgo.com/', 'q'],
};
const simple = {
  'show numbers': 'numbers',
  'number controls': 'numbers',
  'show controls': 'numbers',
  'hide numbers': 'clear',
  'clear numbers': 'clear',
  'scroll up': 'up',
  'scroll down': 'down',
  'scroll left': 'left',
  'scroll right': 'right',
  'page up': 'page-up',
  'page down': 'page-down',
  'scroll to top': 'top',
  'scroll to bottom': 'bottom',
  'new tab': 'new-tab',
  'open new tab': 'new-tab',
  'open a new tab': 'new-tab',
  'next tab': 'next-tab',
  'previous tab': 'previous-tab',
  'go back': 'back',
  'go forward': 'forward',
  'refresh page': 'refresh',
  'reload page': 'refresh',
  'zoom in': 'zoom-in',
  'zoom out': 'zoom-out',
  'reset zoom': 'zoom-reset',
  'play pause': 'play',
  'pause music': 'play',
  'play music': 'play',
  'pause video': 'play',
  'resume video': 'play',
  'next track': 'next',
  'previous track': 'previous',
  'volume up': 'louder',
  'volume down': 'quieter',
  'mute sound': 'mute',
  'toggle mute': 'mute',
};
export const actionsList = [...new Set(Object.values(simple))];
export function websiteRequest(text) {
  if (typeof text !== 'string') return null;
  const s = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:can you |could you )?(?:please )?/, '')
    .replace(/\s+/g, ' ');
  const verb = s.replace(/^(?:open|visit|go to|click(?: on)?|follow) (?:the |that |this )?/, '');
  if (s === verb) return null;
  if (
    /^(?:(?:website|site) (?:for )?)?(?:m\.?a\.?t|maharashtra administrative tribunal)(?: court)?(?: case)? status(?: page| website| site)?$/.test(
      verb,
    )
  )
    return { kind: 'navigate', value: 'default https://mat.maharashtra.gov.in/casestatus' };
  const hit = verb.match(
    /^(?:(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|[1-5]) )?(?:search )?(?:web ?site|site|result|link)(?: please)?$/,
  );
  if (!hit) return null;
  const rank = hit[1]
    ? { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 }[hit[1]] || parseInt(hit[1])
    : 0;
  return { kind: 'open-result', value: rank ? String(rank) : 'best' };
}
export function courtRequest(text) {
  if (typeof text !== 'string' || text.length > 170) return null;
  const s = text
    .toLowerCase()
    .replace(/[.,!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:please|can you|could you|now) )+/, '')
    .replace(/^use (?:(?:the|your|you|aether) )?(?:mouse|mosue|pointer|cursor) (?:and |to )?/, '')
    .replace(/ (?:using|with) (?:(?:the|your|you) )?(?:mouse|mosue|pointer|cursor)$/, '')
    .replace(/\bnapur\b/g, 'nagpur')
    .replace(/\b(?:couter|courts?)\b/g, 'court');
  if (
    /^(?:choose|select|pick|set|click(?: on)?|change|switch to|search by) (?:the )?(?:case search by (?:to )?)?(?:o ?a|original application) (?:number|no|num)(?: (?:option|in (?:the )?case search by|from (?:the )?case search by))?(?: please)?$/.test(
      s,
    )
  )
    return { kind: 'select-search-by', value: 'oa-number' };
  const m = s.match(
    /^(?:choose|select|set|pick|click(?: on)?|switch to|change) (?:the )?(?:(?:mat )?court(?: dropdown)? (?:to )?)?(nagpur|mumbai|aurangabad)(?: (?:court|bench|option|in (?:the )?court(?: dropdown)?|from (?:the )?court(?: dropdown)?))?(?: please)?$/,
  );
  return m ? { kind: 'select-court', value: m[1] } : null;
}
export function controlCommand(text) {
  const court = courtRequest(text);
  if (court) return court;
  const website = websiteRequest(text);
  if (website) return website;
  if (typeof text !== 'string' || text.length > 650) return null;
  const q = text
    .trim()
    .replace(/^please\s+/i, '')
    .replace(/[.!]+$/, '');
  const k = q
    .toLowerCase()
    .replace(/^(?:switch|go) to (?:the )?(next|previous) tab$/, '$1 tab')
    .replace(/^scroll to the /, 'scroll to ');
  if (Object.hasOwn(simple, k)) return { kind: 'control', value: simple[k] };
  const hit = q.match(/^(point to|show me|highlight|click|select)\s+(?:the )?(?:number |#)?(.{1,90})$/i);
  if (
    hit &&
    (hit[1].toLowerCase() !== 'show me' || / button$/i.test(hit[2])) &&
    !/^(?:here|(?:your |the |aether )?(?:pointer|mouse|cursor))$/i.test(hit[2])
  ) {
    const value = hit[2].trim().replace(/ button$/i, '');
    if (!value || (/^\d+$/.test(value) && !(Number(value) >= 1 && Number(value) <= 32))) return null;
    return { kind: /^(click|select)$/i.test(hit[1]) ? 'activate' : 'locate', value };
  }
  const m = q.match(
    /^(?:open (?:google )?(chrome|edge|brave|firefox)(?: browser)?(?: and|,)? )?(?:search|look up|find(?= (?:on )?(?:youtube|google|github|wikipedia|maps|bing|duckduckgo)\b))\s+(.+)$/i,
  );
  if (!m) return null;
  const phrase = m[2].replace(/^for /i, '');
  const first = phrase.match(
    /^(?:on )?(youtube|google|github|wikipedia|maps|bing|duckduckgo)(?:\.com)? (?:for )?(.+)$/i,
  );
  const last = phrase.match(
    /^(.+?) (?:on|in) (youtube|google|github|wikipedia|maps|bing|duckduckgo)(?:\.com)?$/i,
  );
  const site = (first?.[1] || last?.[2] || 'google').toLowerCase();
  const term = (first?.[2] || last?.[1] || phrase).trim();
  if (!term || term.length > 350 || /[\x00-\x1f]/.test(term)) return null;
  const [base, param] = destinations[site];
  const url = new URL(base);
  if (site === 'maps') url.searchParams.set('api', '1');
  url.searchParams.set(param, term);
  const direct = !first && !last ? webAddress(phrase) : null;
  return { kind: 'navigate', value: (m[1] || 'default').toLowerCase() + ' ' + (direct || url.href) };
}
