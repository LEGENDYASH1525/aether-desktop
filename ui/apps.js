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
  const match = s.match(
    /^(?:please )?(open|start|launch|close|quit|exit)\s+(?:the )?(.+?)(?: on my (?:pc|computer))?(?: please)?[.!?]*$/i,
  );
  if (!match || /\btimer\b/i.test(match[2])) return null;
  return { kind: /^(?:open|launch|start)$/i.test(match[1]) ? 'open' : 'close-app', value: match[2] };
}
