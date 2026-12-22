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
