// Builds the static site into ./_site from the markdown files in ./guides.
// No dependencies: runs on plain Node 18+.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { page, esc, renderMarkdown, videoEmbed, thumb, fmtDate, guideCard, classCard, shortCard, slugify, youtubeId, ytWatch, tipBox, requestBox, signupBox, REQUEST_FORM_URL, TIP_URL, shareBox, embedPage } from './util.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');
const env = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
const origin = env.SITE_URL.replace(/\/$/, '');
env.CSS_V = createHash('md5').update(readFileSync(join(root, 'public', 'style.css'))).digest('hex').slice(0, 8);

const fail = (file, msg, dir = 'guides') => { console.error(`\nERROR in ${dir}/${file}: ${msg}\n`); process.exit(1); };

function parse(file, dir = 'guides') {
  const fail2 = (f, m) => fail(f, m, dir);
  const raw = readFileSync(join(root, dir, file), 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) fail2(file, 'Missing the top section between --- lines (title, youtube, summary, date).');
  const meta = {};
  let key = null, block = false;
  const clean = (v) => {
    v = v.trim();
    if (/^".*"$/.test(v)) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
    if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
    return v;
  };
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) {
      key = kv[1].toLowerCase();
      block = /^[>|][+-]?$/.test(kv[2].trim());
      meta[key] = block ? '' : kv[2];
    } else if (key && /^\s+\S/.test(line)) {
      // long values the editor wraps onto several lines
      meta[key] = (meta[key] ? meta[key] + ' ' : '') + line.trim();
    }
  }
  for (const k of Object.keys(meta)) meta[k] = clean(meta[k]);
  if (!meta.title) fail2(file, 'Missing "title:".');
  const slug = slugify(file.replace(/\.md$/i, ''));
  if (!slug) fail2(file, 'File name must contain letters or numbers.');
  const yt = meta.youtube ? youtubeId(meta.youtube) : '';
  if (meta.youtube && !yt) fail2(file, `"youtube:" does not look like a YouTube link: ${meta.youtube}`);
  const date = meta.date || new Date().toISOString().slice(0, 10);
  if (isNaN(new Date(date))) fail2(file, `"date:" must look like 2026-11-06, got: ${date}`);
  // A Short is still a guide: mark it with "format: short" (or paste a youtube.com/shorts/ link).
  const short = /^short(s|y|ie|ies)?$/i.test(meta.format || '') || /youtube\.com\/shorts\//i.test(meta.youtube || '');
  return {
    short, slug, title: meta.title, topic: (meta.topic || '').slice(0, 30), length: (meta.length || '').slice(0, 20), summary: (meta.summary || '').slice(0, 300), youtube_id: yt,
    created_at: new Date(date).toISOString(), draft: /^(true|yes)$/i.test(meta.draft || ''), body: m[2],
  };
}

const guides = readdirSync(join(root, 'guides'))
  .filter((f) => /\.md$/i.test(f) && !f.startsWith('_'))
  .map((f) => parse(f));

const classes = existsSync(join(root, 'classes'))
  ? readdirSync(join(root, 'classes')).filter((f) => /\.md$/i.test(f) && !f.startsWith('_')).map((f) => parse(f, 'classes'))
  : [];
const issues = existsSync(join(root, 'issues'))
  ? readdirSync(join(root, 'issues')).filter((f) => /\.md$/i.test(f) && !f.startsWith('_')).map((f) => parse(f, 'issues'))
  : [];
const liveIssues = issues.filter((i) => !i.draft).sort((a, b) => b.created_at.localeCompare(a.created_at));
const liveClasses = classes.filter((c) => !c.draft).sort((a, b) => b.created_at.localeCompare(a.created_at));
env.HAS_CLASSES = liveClasses.length > 0;

const plain = (x) => `${x.title} ${x.summary} ${x.body}`.replace(/[#>*_`\[\]()!\\-]/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').toLowerCase().slice(0, 1500);
for (const x of [...guides, ...classes]) x.search = plain(x);
for (const c of classes) c.topic = 'Classes';

const seen = new Set();
for (const g of guides) { if (seen.has(g.slug)) fail(g.slug + '.md', 'Another guide already uses this file name.'); seen.add(g.slug); }

function live0() { return live; }
const live = guides.filter((g) => !g.draft).sort((a, b) => b.created_at.localeCompare(a.created_at));
const liveShorts = live.filter((g) => g.short);
const liveFull = live.filter((g) => !g.short);
env.HAS_SHORTS = liveShorts.length > 0;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'public'), out, { recursive: true });
const write = (p, c) => { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), c); };

// Home
const yt = env.YOUTUBE_CHANNEL_URL;
const latest = liveFull.find((g) => g.youtube_id) || liveFull[0] || live[0];
const rest = liveFull;

const hero = `<section class="hero"><div class="wrap hero-grid">
  <div class="hero-copy">
    <span class="kicker">How-to guides + video</span>
    <h1>Tech tips &amp; how-tos for business owners.<br>Straight &amp; to the point.</h1>
    <p>Quick tech and marketing how-tos for business owners: Google, Canva, your phone and more. Watch the video, then follow the written steps. Plus full-length classes.</p>
    <div class="hero-cta"><a class="btn" href="/browse/">Browse all</a></div>
  </div>
  <div class="hero-art"><div class="logo-stage" id="logo-stage" role="img" aria-label="Oh Snap Tips logo: a finger snap with blue snap lines">
    <img class="ls ls-o" src="/img/logo-ohsnap.png" alt="" width="1000" height="568">
    <img class="ls ls-t" src="/img/logo-tips.png" alt="" width="1000" height="568">
    <img class="ls ls-h ls-h0" src="/img/logo-hand-0.png" alt="" width="1000" height="568">
    <img class="ls ls-h ls-h1" src="/img/logo-hand-1.png" alt="" width="1000" height="568">
    <img class="ls ls-h ls-h2" src="/img/logo-hand-2.png" alt="" width="1000" height="568">
    <img class="ls ls-h ls-h3" src="/img/logo-hand-3.png" alt="" width="1000" height="568">
    <img class="ls ls-snap" src="/img/logo-snap.png" alt="" width="1000" height="568">
    <svg class="ls ls-ring" viewBox="0 0 1000 568" aria-hidden="true"><line x1="274.0" y1="316.0" x2="298.0" y2="316.0" style="--dx:38.0px;--dy:0.0px"/><line x1="194.0" y1="316.0" x2="170.0" y2="316.0" style="--dx:-38.0px;--dy:0.0px"/><line x1="199.4" y1="296.0" x2="178.6" y2="284.0" style="--dx:-32.9px;--dy:-19.0px"/><line x1="214.0" y1="281.4" x2="202.0" y2="260.6" style="--dx:-19.0px;--dy:-32.9px"/><line x1="234.0" y1="276.0" x2="234.0" y2="252.0" style="--dx:-0.0px;--dy:-38.0px"/><line x1="254.0" y1="281.4" x2="266.0" y2="260.6" style="--dx:19.0px;--dy:-32.9px"/><line x1="268.6" y1="296.0" x2="289.4" y2="284.0" style="--dx:32.9px;--dy:-19.0px"/></svg>
  </div></div>
</div></section>`;

const heroScript = `<script>
(function(){var st=document.getElementById('logo-stage');if(!st)return;
var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce)return;
var BW=1000,SO=[[11,170],[182,334],[346,494],[504,656],[667,813],[831,990]],ST=[[385,488],[494,545],[562,721],[726,874]];
var T=[80,170,210,290,380,420,500,540,630,710];
var o=st.querySelector('.ls-o'),t=st.querySelector('.ls-t'),h=[0,1,2,3].map(function(i){return st.querySelector('.ls-h'+i)}),sn=st.querySelector('.ls-snap'),ring=st.querySelector('.ls-ring');
var timers=[];function at(ms,f){timers.push(setTimeout(f,ms))}
function clip(el,x){el.style.clipPath='inset(0 '+(100-(x+2)/BW*100).toFixed(2)+'% 0 0)'}
function showHand(i){h.forEach(function(e,k){e.style.opacity=k===i?1:0})}
function play(){timers.forEach(clearTimeout);timers=[];st.classList.remove('done');st.classList.add('anim');
o.style.clipPath='inset(0 100% 0 0)';t.style.clipPath='inset(0 100% 0 0)';showHand(-1);sn.style.opacity=0;ring.classList.remove('go');st.classList.remove('dip');
T.forEach(function(ms,i){at(ms,function(){if(i<6)clip(o,SO[i][1]);else clip(t,ST[i-6][1])})});
at(1000,function(){showHand(0);st.classList.add('dip')});
at(1400,function(){showHand(1);ring.classList.add('go');sn.style.opacity=1});
at(1480,function(){showHand(2)});at(1560,function(){showHand(3)});
at(2400,function(){st.classList.remove('dip');st.classList.add('done')});}
st.addEventListener('click',play);play();})();
</script>`;

const topicNames = [...new Set(live0().map((g) => g.topic).filter(Boolean))];
const chips = `<div class="chips" role="group" aria-label="Browse by topic"><button type="button" class="chip on" data-t="">All</button>${topicNames.map((t) => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
const makeSearch = (chips, ph) => `<section class="wrap search-wrap"><label class="search" for="q"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#5a6376" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="q" type="search" placeholder="${ph}" autocomplete="off" aria-label="${ph}"></label>${chips}<p id="nores" class="nores" hidden>Nothing found. Try a different word, like "Facebook", "Command" or "Google".</p></section>
<script>
document.addEventListener('DOMContentLoaded',function(){var q=document.getElementById('q');if(!q)return;var cards=[].slice.call(document.querySelectorAll('.card[data-s]'));var nores=document.getElementById('nores');var latest=document.querySelector('.latest');var secs=[].slice.call(document.querySelectorAll('#guides,#classes,#shorties'));
var topic='';var chips=[].slice.call(document.querySelectorAll('.chip'));
function run(){var v=q.value.trim().toLowerCase();var words=v.split(/\\s+/).filter(Boolean);var shown=0;cards.forEach(function(c){var s=c.getAttribute('data-s');var ok=words.every(function(w){return s.indexOf(w)>-1})&&(!topic||(c.getAttribute('data-t')||'').split('|').indexOf(topic)>-1);c.style.display=ok?'':'none';if(ok)shown++;});
secs.forEach(function(sec){var any=[].slice.call(sec.querySelectorAll('.card[data-s]')).some(function(c){return c.style.display!=='none'});sec.style.display=any?'':'none';});
if(latest)latest.style.display=(v||topic)?'none':'';nores.hidden=!((v||topic)&&!shown);}
q.addEventListener('input',run);chips.forEach(function(b){b.addEventListener('click',function(){topic=b.getAttribute('data-t');chips.forEach(function(x){x.classList.toggle('on',x===b)});run();});});var mq=new URLSearchParams(location.search).get('q');if(mq){q.value=mq;run();}});
</script>`;

const searchBar = makeSearch(chips, 'Search guides');
const browseChips = `<div class="chips" role="group" aria-label="Browse by topic"><button type="button" class="chip on" data-t="">All</button>${liveClasses.length ? '<button type="button" class="chip" data-t="Classes">Classes</button>' : ''}${liveShorts.length ? '<button type="button" class="chip" data-t="shorties">shorties</button>' : ''}${topicNames.map((t) => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
const browseSearch = makeSearch(browseChips, 'Search guides, classes and shorties');

const pageHead = (title, sub) => `<section class="wrap page-head"><h1 class="page-title">${title}</h1><p class="section-sub">${sub}</p></section>`;

// Newest video across classes and full guides; the next few sit under it.
const kindOf = (x) => (classes.includes(x) ? 'class' : 'guide');
const newest = [...liveClasses, ...liveFull].filter((x) => x.youtube_id).sort((a, b) => b.created_at.localeCompare(a.created_at));
const top = newest[0];
const alsoNew = newest.slice(1, 4);
const cardOf = (x) => (kindOf(x) === 'class' ? classCard(x) : guideCard(x));

const featured = top
  ? `<section class="wrap latest"><span class="kicker">Newest</span><div class="latest-grid">
      <div>${videoEmbed(top.youtube_id, top.title)}</div>
      <div class="latest-copy"><h2><a href="/${kindOf(top)}/${esc(top.slug)}/">${esc(top.title)}</a></h2>
      ${top.summary ? `<p>${esc(top.summary)}</p>` : ''}
      <a class="btn" href="/${kindOf(top)}/${esc(top.slug)}/">${kindOf(top) === 'class' ? 'Open the class' : 'Read the guide'}</a></div>
    </div></section>
    ${alsoNew.length ? `<section class="wrap"><h2 class="section-title">Also new</h2><div class="grid">${alsoNew.map(cardOf).join('')}</div></section>` : ''}`
  : `<section class="wrap latest"><h2 class="section-title">Guides are on the way</h2><p>New how-to guides and videos are coming soon.</p></section>`;

const about = `<section class="wrap about"><h2 class="section-title">What is Oh Snap Tips?</h2><p>A growing library of quick, no-fluff tech tips and how-tos for business owners, plus full-length classes. Every video comes with a written step-by-step guide, so you can watch it, read it, or do both. Made by <a href="https://www.instagram.com/tipsbybrandon/" target="_blank" rel="noopener">Brandon Lara (@tipsbybrandon)</a>.</p>
  <form class="search home-search" action="/browse/" method="get" role="search"><label class="sr" for="hq">Search</label><input id="hq" name="q" type="search" placeholder="Search guides, classes and shorties" autocomplete="off"><button class="btn btn-sm" type="submit">Search</button></form></section>`;

const shortsRow = liveShorts.length
  ? `<section class="wrap"><h2 class="section-title">shorties</h2><p class="section-sub">Quick tips in under a minute. Every shorty has a written guide too.</p><div class="grid grid-shorts">${liveShorts.slice(0, 4).map(shortCard).join('')}</div><p class="more-link"><a href="/shorties/">See all shorties &rarr;</a></p></section>`
  : '';

const homeTip = `<section class="wrap"><div class="tipjar"><p><strong>Enjoying Oh Snap Tips?</strong> If a guide or class saved you time, you can buy me a coffee. It helps me keep making these.</p><a class="btn btn-sm" href="${TIP_URL}" target="_blank" rel="noopener">&#9749; Buy me a coffee</a></div></section>`;

write('index.html', page({
  env, origin, path: '/', title: 'How-to guides and videos',
  description: 'Tech tips and how-tos for business owners, with video walkthroughs and step-by-step guides from Oh Snap Tips. Straight and to the point.',
  body: hero + heroScript + featured + shortsRow + about + `<section class="wrap">${signupBox()}</section>` + homeTip,
}));

write('browse/index.html', page({
  env, origin, path: '/browse/', title: 'Browse all',
  description: 'Every Oh Snap Tips guide, class and shorty in one place.',
  body: pageHead('Browse all', 'Search everything, or pick a topic.') + browseSearch +
    (liveClasses.length ? `<section id="classes" class="wrap"><h2 class="section-title">Classes</h2><div class="grid">${liveClasses.map(classCard).join('')}</div></section>` : '') +
    (liveShorts.length ? `<section id="shorties" class="wrap"><h2 class="section-title">shorties</h2><div class="grid grid-shorts">${liveShorts.map(shortCard).join('')}</div></section>` : '') +
    `<section id="guides" class="wrap"><h2 class="section-title">Guides</h2><div class="grid">${rest.map(guideCard).join('')}</div></section>`,
}));
write('guides/index.html', page({
  env, origin, path: '/guides/', title: 'All guides',
  description: 'Every Oh Snap Tips how-to guide, with a video and clear numbered steps.',
  body: pageHead('All guides', 'Step-by-step how-tos. Search or pick a topic.') + searchBar +
    `<section id="guides" class="wrap"><div class="grid">${rest.map(guideCard).join('')}</div></section>`,
}));
if (liveClasses.length) write('classes/index.html', page({
  env, origin, path: '/classes/', title: 'Classes',
  description: 'Full-length Oh Snap Tips classes with video, notes and downloads.',
  body: pageHead('Classes', 'Full-length sessions. Watch the whole class and jump to the part you need.') +
    `<section id="classes" class="wrap"><div class="grid">${liveClasses.map(classCard).join('')}</div></section>`,
}));
if (liveShorts.length) write('shorties/index.html', page({
  env, origin, path: '/shorties/', title: 'shorties',
  description: 'Quick Oh Snap Tips in under a minute, each with a written guide.',
  body: pageHead('shorties', 'Quick tips in under a minute. Every shorty has a written guide too.') +
    `<section id="shorties" class="wrap"><div class="grid grid-shorts">${liveShorts.map(shortCard).join('')}</div></section>`,
}));

// Guide pages
for (const g of live) {
  const more = live.filter((x) => x !== g && x.short === g.short).slice(0, 3);
  const ld = g.youtube_id
    ? `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org', '@type': 'VideoObject', name: g.title, description: g.summary || g.title,
        thumbnailUrl: thumb(g.youtube_id), uploadDate: g.created_at, embedUrl: `https://www.youtube.com/embed/${g.youtube_id}`,
      }).replace(/</g, '\\u003c')}</script>` : '';
  const body = `<article class="wrap prose"><p class="crumbs">${g.short ? '<a href="/shorties/">&larr; All shorties</a>' : '<a href="/guides/">&larr; All guides</a>'}</p>${g.short ? '<span class="badge">shorty</span>' : ''}<h1>${esc(g.title)}</h1>
    <p class="meta">${fmtDate(g.created_at)}</p>${g.youtube_id ? videoEmbed(g.youtube_id, g.title, g.short) + `<p class="watch-yt"><a href="${ytWatch(g.youtube_id)}" target="_blank" rel="noopener">Watch on YouTube &#8599;</a></p>` : ''}${renderMarkdown(g.body)}${shareBox({ url: `${origin}/guide/${g.slug}/`, embedUrl: `${origin}/embed/guide/${g.slug}/`, title: g.title, noun: g.short ? 'shorty' : 'guide' })}${signupBox({ heading: 'Want a tip like this every week?' })}${tipBox()}${requestBox()}</article>
    ${more.length ? `<section class="wrap"><h2 class="section-title">${g.short ? 'More shorties' : 'More guides'}</h2><div class="grid${g.short ? ' grid-shorts' : ''}">${more.map(g.short ? shortCard : guideCard).join('')}</div></section>` : ''}`;
  write(`guide/${g.slug}/index.html`, page({
    env, origin, path: `/guide/${g.slug}/`, title: g.title, description: g.summary || `${g.title} – step-by-step guide.`,
    image: g.youtube_id ? thumb(g.youtube_id) : '', type: 'article', extraHead: ld, body,
  }));
  write(`embed/guide/${g.slug}/index.html`, embedPage({
    env, origin, title: g.title, canonicalPath: `/guide/${g.slug}/`,
    body: `<article class="prose"><h1>${esc(g.title)}</h1>${g.youtube_id ? videoEmbed(g.youtube_id, g.title, g.short) : ''}${renderMarkdown(g.body)}</article>`,
  }));
}

// Class pages
for (const c of liveClasses) {
  const more = liveClasses.filter((x) => x !== c).slice(0, 3);
  const ld = c.youtube_id
    ? `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org', '@type': 'VideoObject', name: c.title, description: c.summary || c.title,
        thumbnailUrl: thumb(c.youtube_id), uploadDate: c.created_at, embedUrl: `https://www.youtube.com/embed/${c.youtube_id}`,
      }).replace(/</g, '\\u003c')}</script>` : '';
  const body = `<article class="wrap prose"><p class="crumbs"><a href="/classes/">&larr; All classes</a></p>
    <span class="badge">Class${c.length ? ' · ' + esc(c.length) : ''}</span><h1>${esc(c.title)}</h1>
    <p class="meta">${fmtDate(c.created_at)}</p>${c.youtube_id ? videoEmbed(c.youtube_id, c.title) + `<p class="watch-yt"><a href="${ytWatch(c.youtube_id)}" target="_blank" rel="noopener">Watch on YouTube &#8599;</a></p>` : ''}${renderMarkdown(c.body)}${shareBox({ url: `${origin}/class/${c.slug}/`, embedUrl: `${origin}/embed/class/${c.slug}/`, title: c.title, noun: 'class' })}${signupBox({ heading: 'Want a tip like this every week?' })}${tipBox()}${requestBox()}</article>
    ${more.length ? `<section class="wrap"><h2 class="section-title">More classes</h2><div class="grid">${more.map(classCard).join('')}</div></section>` : ''}`;
  write(`class/${c.slug}/index.html`, page({
    env, origin, path: `/class/${c.slug}/`, title: c.title, description: c.summary || `${c.title} – full class.`,
    image: c.youtube_id ? thumb(c.youtube_id) : '', type: 'article', extraHead: ld, body,
  }));
  write(`embed/class/${c.slug}/index.html`, embedPage({
    env, origin, title: c.title, canonicalPath: `/class/${c.slug}/`,
    body: `<article class="prose"><h1>${esc(c.title)}</h1>${c.youtube_id ? videoEmbed(c.youtube_id, c.title) : ''}${renderMarkdown(c.body)}</article>`,
  }));
}

// Request a tip
write('request/index.html', page({
  env, origin, path: '/request/', title: 'Request a tip',
  description: 'Stuck on something tech? Tell Oh Snap Tips what you want to learn and it may become the next how-to video and guide.',
  body: pageHead('Request a tip', 'Stuck on something? Tell me what you want to learn how to do. The best requests become a video and a written guide, and I will credit you if you like.') +
    `<section class="wrap"><div class="form-embed"><iframe src="${REQUEST_FORM_URL}?embedded=true" title="Request a tip form" loading="lazy">Loading…</iframe></div><p class="form-alt"><a href="${REQUEST_FORM_URL}" target="_blank" rel="noopener">Form not showing? Open it in a new tab &#8599;</a></p></section>`,
}));

// Newsletter
const issueList = liveIssues.length
  ? `<section class="wrap" style="max-width:720px"><h2 class="section-title">Past issues</h2><ul class="issue-list">${liveIssues.map((i) => `<li><a href="/newsletter/${esc(i.slug)}/">${esc(i.title)}</a><span class="issue-date">${fmtDate(i.created_at)}</span>${i.summary ? `<p>${esc(i.summary)}</p>` : ''}</li>`).join('')}</ul></section>`
  : `<section class="wrap" style="max-width:720px"><p class="section-sub">The first issue is on its way. Past issues will show up here.</p></section>`;
write('newsletter/index.html', page({
  env, origin, path: '/newsletter/', title: 'Weekly email',
  description: 'One short, useful tech email a week for business owners: quick tips, a quote and a smile. Free, straight and to the point.',
  body: pageHead('The weekly email', 'A few quick tech tips, one quote and a smile. Short, free and straight to the point.') +
    `<section class="wrap" style="max-width:720px">${signupBox({ heading: 'Join free', blurb: 'No spam. Unsubscribe any time with one click.' })}</section>` + issueList,
}));
for (const i of liveIssues) {
  write(`newsletter/${i.slug}/index.html`, page({
    env, origin, path: `/newsletter/${i.slug}/`, title: i.title, description: i.summary || `${i.title} – a past Oh Snap Tips weekly email.`, type: 'article',
    body: `<article class="wrap prose"><p class="crumbs"><a href="/newsletter/">&larr; All issues</a></p><span class="badge">Weekly email</span><h1>${esc(i.title)}</h1><p class="meta">${fmtDate(i.created_at)}</p>${renderMarkdown(i.body)}${signupBox({ heading: 'Get the next one in your inbox' })}</article>`,
  }));
}

// 404, sitemap
write('404.html', page({ env, origin, path: '/404.html', title: 'Page not found',
  body: '<div class="wrap prose"><h1>Page not found</h1><p><a href="/">Back to the home page</a> · <a href="/guides/">All guides</a></p></div>' }));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url><url><loc>${origin}/browse/</loc></url><url><loc>${origin}/guides/</loc></url><url><loc>${origin}/request/</loc></url><url><loc>${origin}/newsletter/</loc></url>${liveClasses.length ? `<url><loc>${origin}/classes/</loc></url>` : ''}${liveShorts.length ? `<url><loc>${origin}/shorties/</loc></url>` : ''}${
  live.map((g) => `<url><loc>${esc(origin)}/guide/${esc(g.slug)}/</loc><lastmod>${g.created_at.slice(0, 10)}</lastmod></url>`).join('')}${
  liveClasses.map((c) => `<url><loc>${esc(origin)}/class/${esc(c.slug)}/</loc><lastmod>${c.created_at.slice(0, 10)}</lastmod></url>`).join('')}${
  liveIssues.map((i) => `<url><loc>${esc(origin)}/newsletter/${esc(i.slug)}/</loc><lastmod>${i.created_at.slice(0, 10)}</lastmod></url>`).join('')}</urlset>`);
write('.nojekyll', '');

console.log(`Built ${live.length} guide(s) (${liveShorts.length} shorty/shorties), ${liveClasses.length} class(es)${guides.length - live.length ? `, skipped ${guides.length - live.length} draft(s)` : ''} → _site/`);
