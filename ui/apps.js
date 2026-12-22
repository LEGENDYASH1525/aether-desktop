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

// The service also checks this list. Spoken names never become arbitrary URLs.
const sites = new Map([
  ['youtube', 'www.youtube.com'],
  ['google', 'www.google.com'],
  ['gmail', 'mail.google.com'],
  ['gmail.com', 'mail.google.com'],
  ['github', 'github.com'],
  ['wikipedia', 'www.wikipedia.org'],
  ['reddit', 'www.reddit.com'],
  ['spotify', 'open.spotify.com'],
  ['spotify.com', 'open.spotify.com'],
  ['google maps', 'maps.google.com'],
]);
export function siteHost(value) {
  if (typeof value !== 'string' || value.length > 100) return;
  const name = value.toLowerCase().trim()
    .replace(/^https:\/\/|\/$/g, '')
    .replace(/\s+dot\s+/g, '.')
    .replace(/^www\./, '')
    .replace(/^you tube\b/, 'youtube');
  if (sites.has(name)) return sites.get(name);
  for (const host of sites.values())
    if (name === host.replace(/^www\./, '')) return host;
}

export function browserCommand(text) {
  if (typeof text !== 'string' || text.length > 600 || /[\r\n]/.test(text)) return null;
  let s = text.trim()
    .replace(/^(?:(?:can|could|would) you )?(?:please )?/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/,? please$/i, '').trim();
  const follow = /^now (?:search|look up) /i.test(s);
  if (follow) s = s.slice(4);
  const prefix = /^(?:open|launch|start) (?:google )?chrome\b(?:,?\s+(?:and then |and |then )?|,\s*)/i;
  const suffix = /\s+(?:in|on|using) (?:google )?chrome$/i;
  const chrome = prefix.test(s) || suffix.test(s);
  s = s.replace(prefix, '').replace(suffix, '').trim();
  const chain = s.match(/^(?:open|go to|visit) (you\s?tube|google)(?:\.com| dot com)?,?\s+(?:and then |and |then )?search(?: for)?\s+(.+)$/i);
  if (chain) return {
    kind: /^google$/i.test(chain[1]) ? 'web-search' : 'youtube-search',
    value: chain[2].trim(),
    chrome,
  };
  const search = s.match(/^(?:search(?: the web)?|look up|google(?! chrome\b))\s+(?:for\s+)?(.+)$/i);
  const open = s.match(/^(?:open|visit|go to|navigate to|launch)\s+(.+)$/i);
  let value = (search?.[1] || open?.[1] || s).trim();
  let kind;
  const domain = /(?:dot |\.)(?:com|org)\/?$/i.test(value);
  if (siteHost(value) && (search || chrome || domain || (open && !/^spotify$/i.test(value)))) {
    kind = 'visit';
  } else if (search) {
    const video = value.match(/^(?:(?:on )?you\s?tube(?:\.com)?\s+(?:for\s+)?(.+)|(.+?)\s+on\s+you\s?tube(?:\.com)?)$/i);
    const google = /^google |^(?:search|look up) (?:on )?google for | on google$/i.test(s);
    const there = /^there for | there$/i.test(value);
    kind = video ? 'youtube-search' : !google && (follow || there) ? 'follow-search' : 'web-search';
    value = (video?.[1] || video?.[2] || value
      .replace(/^google for |^on google for | on google$/i, '')
      .replace(/^there for | there$/i, '')).trim();
  } else return null;
  return { kind, value, chrome };
}

// Only the destination carries over to a follow-up, never the previous query.
export function searchEngine(cmd, last) {
  if (cmd.kind === 'follow-search') return last || 'web-search';
  if (cmd.kind === 'visit') return siteHost(cmd.value) === 'www.youtube.com' ? 'youtube-search' : 'web-search';
  return cmd.kind;
}

// Only route explicit desktop commands. Preserve capitalization and punctuation in dictation.
export function command(text) {
  const s = text.trim();
  const typed =
    s.match(/^(?:please )?type(?: this(?: text)?)?(?:\s*[:,]\s*|\s+)(.+)$/i) ||
    s.match(/^(.+?)[, ]+type this[.!?]?$/i);
  if (typed) return { kind: 'type-text', value: typed[1].trim().replace(/^["“](.*)["”]$/, '$1') };
  const web = browserCommand(s);
  if (web) return web;
  const match = s.match(
    /^(?:please )?(open|start|launch|close|quit|exit)\s+(?:the )?(.+?)(?: on my (?:pc|computer))?(?: please)?[.!?]*$/i,
  );
  if (!match || /\btimer\b/i.test(match[2])) return null;
  return { kind: /^(?:open|launch|start)$/i.test(match[1]) ? 'open' : 'close-app', value: match[2] };
}
