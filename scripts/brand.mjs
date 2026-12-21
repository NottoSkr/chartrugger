// Makes public/<id>.html for every community version, from index.html.
import { readFileSync, writeFileSync } from 'node:fs';
import { BRANDS } from '../public/brands.js';
const base = readFileSync('public/index.html', 'utf8'), site = 'https://chartrugger.vercel.app';
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('index.html changed, cannot find: ' + a); return s.replace(a, () => b); };
for (const [id, b] of Object.entries(BRANDS)) {
  let s = swap(base, '<html lang="en">', `<html lang="en" data-brand="${id}">`);
  s = swap(s, '<title>Chart Rugger</title>', `<title>${b.title}</title>
<meta property="og:title" content="${b.title}">
<meta property="og:description" content="${b.about}">
<meta property="og:url" content="${site}/${id}">
<meta property="og:image" content="${site}/brands/${id}/og.jpg">
<meta name="twitter:card" content="summary">`);
  s = s.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${b.about}">`);
  s = s.replace(/(<meta name="theme-color" content=")[^"]*/, `$1${b.theme.colors.bg}`);
  s = swap(s, '<h1>Chart <b>Rugger</b></h1>', `<h1 class="two">${b.name[0]} <b>${b.name[1]}</b></h1>`);
  s = swap(s, "<li><b>Don't get rugged.</b> At some random moment it drops to zero, and anyone still in loses their bet.</li>", `<li><b>${b.words.rule[0]}</b> ${b.words.rule[1]}</li>`);
  s = swap(s, '  <footer>Practice chips only. They have no cash value.</footer>', `  <section id="brandNote">
    <div class="links">${b.links.map(([t, u]) => `<a class="btn small" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}<a class="btn small" href="./">Play Chart Rugger</a></div>
    <p>${b.note}</p>
  </section>`);
  writeFileSync(`public/${id}.html`, s);
  console.log(`public/${id}.html`);
}
