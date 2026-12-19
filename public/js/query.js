// What people type in a search box:
//   book club          both words, anywhere
//   dentist, doctor    either one (or both, when "all" is chosen)
//   "book club"        exactly that, as whole words
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').toLowerCase();

// "a b, "c, d"" becomes [[a, b], ["c, d"]]. Phones type curly quotes, so those count too.
export function parse(text) {
  const terms = [[]];
  for (const m of String(text || '').matchAll(/["\u201c\u201d\u201e]([^"\u201c\u201d\u201e]*)(?:["\u201c\u201d\u201e]|$)|,|[^\s,"\u201c\u201d\u201e]+/g)) {
    if (m[0] === ',') { terms.push([]); continue; }
    const exact = m[1] !== undefined, value = fold(exact ? m[1] : m[0]).trim();
    if (value) terms.at(-1).push({ value, exact });
  }
  return terms.filter((t) => t.length);
}

const test = ({ value, exact }) => {
  if (!exact) return (h) => h.includes(value);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u');
  return (h) => re.test(h);
};
// Returns a check to run on already folded text.
export function matcher(text, all = false) {
  const terms = parse(text).map((t) => { const ts = t.map(test); return (h) => ts.every((f) => f(h)); });
  return (h) => !terms.length || (all ? terms.every((f) => f(h)) : terms.some((f) => f(h)));
}

const product = (lists) => lists.reduce((acc, l) => acc.flatMap((a) => l.map((b) => [...a, b])), [[]]);
const say = (term) => term.map((t) => t.value).join(' ');
// The plain-word searches to send to Google. They may bring back too much, never
// too little: matcher() makes the final decision. `other` offers more ways to say a guest.
export function asks({ text, place, notes, who }, all, other = () => [], max = 8) {
  const guests = parse(who).map((t) => [say(t), ...other(t)]);
  const ways = (terms) => (all ? [terms.map(say).join(' ')] : terms.map(say));
  let fields = [text, place, notes].map(parse).filter((t) => t.length).map(ways);
  if (guests.length) fields.push(all ? product(guests).map((g) => g.join(' ')) : guests.flat());
  // Too many combinations: leave the longest list out and sort it out here instead.
  while (fields.length > 1 && fields.reduce((n, f) => n * f.length, 1) > max) fields = fields.filter((f) => f !== fields.reduce((a, b) => (b.length > a.length ? b : a)));
  if (fields.length === 1 && fields[0].length > 12) fields = [];
  return [...new Set(product(fields).map((p) => p.join(' ').trim()))];
}
