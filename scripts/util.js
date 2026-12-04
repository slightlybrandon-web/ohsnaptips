// Shared helpers: escaping, slugs, YouTube parsing, a small safe Markdown renderer, page layout.

export const esc = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function slugify(s = '') {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

const YT = /^[\w-]{11}$/;

// Accepts a full YouTube URL (watch, youtu.be, shorts, embed, live) or a bare 11-char ID.
export function youtubeId(input = '') {
  const s = String(input).trim();
  if (!s) return '';
  if (YT.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m)\./, '');
    let id = '';
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
      else id = (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1] || '';
    }
    return YT.test(id) ? id : '';
  } catch {
    return '';
  }
}

export const thumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export const videoEmbed = (id, title = 'Video', short = false) =>
  `<div class="video${short ? ' video-short' : ''}"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0" title="${esc(title)}" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;

const safeUrl = (u) => /^(https?:\/\/|\/)/i.test(u);

function inline(raw) {
  const tokens = [];
  let t = esc(raw).replace(/`([^`]+)`/g, (_, c) => {
    tokens.push(`<code>${c}</code>`);
    return `\u0000${tokens.length - 1}\u0000`;
  });
  t = t
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) =>
      safeUrl(url) ? `<a href="${url}" rel="noopener"${/^https?:/i.test(url) ? ' target="_blank"' : ''}>${text}</a>` : m)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
    // editors escape punctuation with a backslash (\* \_ \#); show the plain character
    .replace(/\\([\\`*_{}\[\]()#+.!>-])/g, '$1');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[+i]);
}

const RE = {
  heading: /^(#{1,3})\s+(.*)$/,
  image: /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/,
  ul: /^[-*]\s+(.*)$/,
  ol: /^\d+[.)]\s+(.*)$/,
  quote: /^>\s?(.*)$/,
};
const startsBlock = (l) => Object.values(RE).some((r) => r.test(l));

// Supports: ## headings, - bullets, 1. numbered steps, > tips, ![alt](url) images,
// **bold**, *italic*, `code`, [links](https://...), and ``` fenced blocks (copyable). Everything else is escaped.
export function renderMarkdown(src = '') {
  const lines = String(src).replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if (line.trim().startsWith('```')) {
      // Fenced block (a prompt or snippet people copy): shown in a box with a Copy button.
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { code.push(lines[i]); i++; }
      i++;
      out.push(`<div class="promptbox"><button type="button" class="copybtn" onclick="var b=this,t=b.parentNode.querySelector('pre').innerText;(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){b.textContent='Copied!'},function(){var r=document.createRange();r.selectNodeContents(b.parentNode.querySelector('pre'));var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Press Ctrl/Cmd+C'});setTimeout(function(){b.textContent='Copy prompt'},2500)">Copy prompt</button><pre>${esc(code.join('\n'))}</pre></div>`);
    } else if ((m = line.match(RE.heading))) {
      const lvl = Math.max(2, m[1].length);
      out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`); i++;
    } else if ((m = line.match(RE.image))) {
      if (safeUrl(m[2])) {
        out.push(`<figure><img loading="lazy" src="${esc(m[2])}" alt="${esc(m[1])}">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>`);
      }
      i++;
    } else if (RE.ul.test(line) || RE.ol.test(line)) {
      const ordered = RE.ol.test(line);
      const re = ordered ? RE.ol : RE.ul;
      const items = [];
      while (i < lines.length && re.test(lines[i])) { items.push(`<li>${inline(lines[i].match(re)[1])}</li>`); i++; }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`);
    } else if (RE.quote.test(line)) {
      const q = [];
      while (i < lines.length && RE.quote.test(lines[i])) { q.push(lines[i].match(RE.quote)[1]); i++; }
      out.push(`<aside class="tip">${inline(q.join(' '))}</aside>`);
    } else {
      const p = [];
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) { p.push(lines[i]); i++; }
      if (!p.length) { p.push(line); i++; }
      out.push(`<p>${inline(p.join(' '))}</p>`);
    }
  }
  return out.join('\n');
}

export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

export const ytWatch = (id) => `https://www.youtube.com/watch?v=${esc(id)}`;

export function guideCard(g) {
  const media = g.youtube_id
    ? `<div class="thumb"><img loading="lazy" src="${thumb(g.youtube_id)}" alt=""><span class="play" aria-hidden="true"></span></div>`
    : `<div class="thumb noimg" aria-hidden="true"><img loading="lazy" src="/img/burst.png" alt=""></div>`;
  return `<a class="card" data-s="${esc(g.search || '')}" data-t="${esc(g.topic || '')}" href="/guide/${esc(g.slug)}/">${media}<div class="card-body"><span class="badge">Guide</span><h3>${esc(g.title)}</h3>${g.summary ? `<p>${esc(g.summary)}</p>` : ''}<span class="meta">${fmtDate(g.created_at)} · ${g.youtube_id ? 'Video + guide' : 'Guide'}</span></div></a>`;
}

export function shortCard(g) {
  const media = g.youtube_id
    ? `<div class="thumb"><img loading="lazy" src="${thumb(g.youtube_id)}" alt=""><span class="play" aria-hidden="true"></span></div>`
    : `<div class="thumb noimg" aria-hidden="true"><img loading="lazy" src="/img/burst.png" alt=""></div>`;
  return `<a class="card card-short" data-s="${esc(g.search || '')}" data-t="${esc((g.topic ? g.topic + '|' : '') + 'shorties')}" href="/guide/${esc(g.slug)}/">${media}<div class="card-body"><span class="badge">shorty</span><h3>${esc(g.title)}</h3><span class="meta">${fmtDate(g.created_at)} · Short + guide</span></div></a>`;
}

export function classCard(c) {
  const media = c.youtube_id
    ? `<div class="thumb"><img loading="lazy" src="${thumb(c.youtube_id)}" alt=""><span class="play" aria-hidden="true"></span></div>`
    : `<div class="thumb noimg" aria-hidden="true"><img loading="lazy" src="/img/burst.png" alt=""></div>`;
  return `<a class="card" data-s="${esc(c.search || '')}" data-t="Classes" href="/class/${esc(c.slug)}/">${media}<div class="card-body"><span class="badge">Class${c.length ? ' · ' + esc(c.length) : ''}</span><h3>${esc(c.title)}</h3>${c.summary ? `<p>${esc(c.summary)}</p>` : ''}<span class="meta">${fmtDate(c.created_at)}</span></div></a>`;
}

export function page({ env, origin, title, description = '', path = '/', image = '', body, extraHead = '', type = 'website' }) {
  const site = env.SITE_NAME || 'Oh Snap Tips';
  const fullTitle = path === '/' ? `${site} – ${title}` : `${title} | ${site}`;
  const yt = env.YOUTUBE_CHANNEL_URL || '#';
  const share = image || `${origin}/og-image.png`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#000000">
<link rel="canonical" href="${esc(origin + path)}">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(site)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(origin + path)}">
<meta property="og:image" content="${esc(share)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css?v=${esc(env.CSS_V || '1')}">
${extraHead}
</head>
<body>
<header class="site-header"><div class="wrap">
  <a class="logo" href="/" aria-label="${esc(site)} home"><img src="/img/wordmark.png" alt="${esc(site)}" width="696" height="136"></a>
  <nav><a href="/guides/">Guides</a>${env.HAS_SHORTS ? '<a href="/shorties/">shorties</a>' : ''}${env.HAS_CLASSES ? '<a href="/classes/">Classes</a>' : ''}<a href="/request/">Request a tip</a><a class="btn btn-sm" href="${esc(yt + (yt.includes('?') ? '&' : '?') + 'sub_confirmation=1')}" target="_blank" rel="noopener">Subscribe</a></nav>
</div></header>
<main>${body}</main>
${String(body).includes('data-signup') ? '' : `<div class="wrap footer-signup">${signupBox({ heading: 'Get one useful tech tip a week' })}</div>`}
<footer class="site-footer"><div class="wrap">
  <img src="/img/wordmark.png" alt="${esc(site)}" width="696" height="136">
  <p>Tech tips &amp; how-tos for business owners. Straight &amp; to the point. · <a href="${esc(yt)}" target="_blank" rel="noopener">YouTube</a> · <a href="/request/">Request a tip</a> · <a href="/newsletter/">Weekly email</a> · <a href="${TIP_URL}" target="_blank" rel="noopener">&#9749; Tip jar</a> · © ${new Date().getFullYear()}</p>
</div></footer>
</body>
</html>`;
}

// Share box: native share sheet, copy link, social/email links, and copy-paste embed code.
// `url` is the full public address of the page; `embedUrl` is its stripped-down embeddable twin.
export function shareBox({ url, embedUrl, title, noun = 'guide' }) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const iframe = `<iframe src="${embedUrl}" width="100%" height="820" style="border:0;max-width:760px" loading="lazy" title="${title.replace(/"/g, '&quot;')}"></iframe>`;
  const link = (href, label) => `<a class="btn btn-sm btn-outline" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
  return `<section class="share" aria-label="Share this ${noun}" data-url="${esc(url)}" data-title="${esc(title)}">
  <p class="share-title"><strong>Share this ${noun}</strong> <span>Send it to a friend, a client or your team.</span></p>
  <div class="share-row">
    <button type="button" class="btn btn-sm share-native" hidden>Share&hellip;</button>
    <button type="button" class="btn btn-sm btn-outline share-copy" data-copy="${esc(url)}" data-label="Copy link">Copy link</button>
    ${link(`mailto:?subject=${t}&body=${t}%0A${u}`, 'Email')}
    ${link(`https://www.facebook.com/sharer/sharer.php?u=${u}`, 'Facebook')}
    ${link(`https://www.linkedin.com/sharing/share-offsite/?url=${u}`, 'LinkedIn')}
    ${link(`https://twitter.com/intent/tweet?text=${t}&url=${u}`, 'X')}
    ${link(`https://wa.me/?text=${t}%20${u}`, 'WhatsApp')}
  </div>
  <details class="share-embed"><summary>Embed on your own site or blog</summary>
    <p>Paste this code into any page that accepts HTML (WordPress, Squarespace, Wix, Notion embeds, email landing pages).</p>
    <textarea readonly rows="3" aria-label="Embed code">${esc(iframe)}</textarea>
    <button type="button" class="btn btn-sm share-copy" data-copy="${esc(iframe)}" data-label="Copy embed code">Copy embed code</button>
  </details>
</section>
<script>
(function(){var box=document.currentScript.previousElementSibling;if(!box)return;
var nat=box.querySelector('.share-native');
if(navigator.share){nat.hidden=false;nat.addEventListener('click',function(){navigator.share({title:box.getAttribute('data-title'),url:box.getAttribute('data-url')}).catch(function(){})});}
function fallback(txt,btn){var ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy')}catch(e){}document.body.removeChild(ta);btn.textContent=ok?'Copied!':'Press Ctrl/Cmd+C';}
[].forEach.call(box.querySelectorAll('.share-copy'),function(b){b.addEventListener('click',function(){var txt=b.getAttribute('data-copy');
(navigator.clipboard?navigator.clipboard.writeText(txt).then(function(){b.textContent='Copied!'},function(){fallback(txt,b)}):fallback(txt,b));
setTimeout(function(){b.textContent=b.getAttribute('data-label')},2500)})});
var ta=box.querySelector('textarea');if(ta)ta.addEventListener('focus',function(){ta.select()});})();
</script>`;
}

// Bare page for iframes: no site header/footer, not indexed, points search engines at the real page.
export function embedPage({ env, origin, title, canonicalPath, body }) {
  const site = env.SITE_NAME || 'Oh Snap Tips';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${esc(site)}</title>
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${esc(origin + canonicalPath)}">
<link rel="stylesheet" href="/style.css?v=${esc(env.CSS_V || '1')}">
<base target="_blank">
</head>
<body class="embed">
<main>${body}</main>
<p class="embed-credit"><a href="${esc(origin + canonicalPath)}">View on ${esc(site)} &rarr;</a> · Tech tips &amp; how-tos for business owners</p>
</body>
</html>`;
}

export const TIP_URL = 'https://buymeacoffee.com/brandonlara';
export const REQUEST_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdy22Vv8HJb6APx1slAIVebPDteFqyF28LODPZEtUuZjx3uag/viewform';
export const requestBox = () => `<div class="tipjar"><p><strong>Need a tip we haven't covered?</strong> Tell me what you're stuck on and it might become the next video.</p><a class="btn btn-sm" href="/request/">Request a tip</a></div>`;
export const SIGNUP_URL = 'https://bdosqsnuwxannodcdvjc.supabase.co/functions/v1/subscribe';
export const SIGNUP_CONSENT = 'Send me the Oh Snap Tips weekly email. I can unsubscribe any time.';
// Weekly email signup. Posts to the Supabase "subscribe" function; one small script serves every box on a page.
export const signupBox = ({ heading = 'Get one useful tech tip a week', blurb = 'One short email a week: 2 new tips, 1 older favorite and a quote. Free, and about a 2-minute read.' } = {}) => `<div class="signup" data-signup>
  <div class="signup-copy"><h2>${heading}</h2><p>${blurb}</p></div>
  <form class="signup-form" novalidate>
    <div class="signup-row"><label class="sr">Email address</label><input class="signup-email" aria-label="Email address" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@yourbusiness.com" required>
    <button class="btn" type="submit">Subscribe</button></div>
    <div class="signup-hp" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <label class="signup-consent"><input type="checkbox" name="consent" required> <span>${SIGNUP_CONSENT}</span></label>
    <p class="signup-msg" role="status" aria-live="polite"></p>
  </form>
</div>
<script>
(function(){if(window.__ostSignup)return;window.__ostSignup=1;
document.addEventListener('submit',function(e){var f=e.target.closest&&e.target.closest('.signup-form');if(!f)return;e.preventDefault();
var m=f.querySelector('.signup-msg'),b=f.querySelector('button'),em=f.elements.email,c=f.elements.consent;
function say(t,ok){m.textContent=t;m.className='signup-msg '+(ok?'ok':'err');}
if(!em.value||!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(em.value.trim())){say('Please enter a valid email address.');em.focus();return;}
if(!c.checked){say('Please tick the box so I know you want the email.');return;}
b.disabled=true;say('Subscribing…',true);
fetch(${JSON.stringify(SIGNUP_URL)},{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:em.value.trim(),website:f.elements.website.value,consent:true})})
.then(function(r){return r.json().catch(function(){return{}}).then(function(j){return{status:r.status,j:j}})})
.then(function(x){if(x.j&&x.j.ok){f.reset();say('You\\'re in! Check your inbox for a welcome email.',true);}
else if(x.status===429){say('Too many tries. Please wait a bit and try again.');b.disabled=false;}
else{say('Something went wrong. Please try again in a minute.');b.disabled=false;}})
.catch(function(){say('Something went wrong. Please check your connection and try again.');b.disabled=false;});
});})();
</script>`;
export const tipBox = () => `<div class="tipjar"><p><strong>Was this helpful?</strong> If it saved you time, you can say thanks with a tip. It helps me keep making these.</p><a class="btn btn-sm" href="${TIP_URL}" target="_blank" rel="noopener">&#9749; Leave a tip</a></div>`;

export const html = (body, status = 200, cache = 'public, max-age=60, s-maxage=60') =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache } });

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const REQUEST_URL = 'https://bdosqsnuwxannodcdvjc.supabase.co/functions/v1/request-tip';
export const requestForm = () => `<form class="req-form" id="req-form" novalidate>
  <label class="req-label">What are you stuck on? <span class="req-hint">The more detail, the better.</span>
  <textarea name="request" rows="5" maxlength="2000" required placeholder="Example: How do I share my screen on Zoom with sound on a Mac?"></textarea></label>
  <div class="req-grid">
    <label class="req-label">Your name <span class="req-hint">(optional)</span><input name="name" type="text" autocomplete="name" maxlength="80"></label>
    <label class="req-label">Your email <span class="req-hint">(optional, so I can reply)</span><input name="email" type="email" inputmode="email" autocomplete="email" maxlength="254"></label>
  </div>
  <label class="signup-consent"><input type="checkbox" name="credit"> <span>You can credit me by name if my request becomes a video.</span></label>
  <label class="signup-consent"><input type="checkbox" name="join"> <span>Also send me the Oh Snap Tips weekly email (needs an email above). I can unsubscribe any time.</span></label>
  <div class="signup-hp" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
  <button class="btn" type="submit">Send my request</button>
  <p class="signup-msg" role="status" aria-live="polite"></p>
</form>
<script>
(function(){var f=document.getElementById('req-form');if(!f)return;
f.addEventListener('submit',function(e){e.preventDefault();
var m=f.querySelector('.signup-msg'),b=f.querySelector('button[type=submit]');
function say(t,ok){m.textContent=t;m.className='signup-msg '+(ok?'ok':'err');}
var r=f.elements.request.value.trim(),em=f.elements.email.value.trim();
if(r.length<5){say('Please tell me what you are stuck on.');f.elements.request.focus();return;}
if(em&&!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(em)){say('That email address does not look right.');return;}
if(f.elements.join.checked&&!em){say('Add your email to get the weekly email.');return;}
b.disabled=true;say('Sending…',true);
fetch(${JSON.stringify(REQUEST_URL)},{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({request:r,name:f.elements.name.value.trim(),email:em,credit:f.elements.credit.checked,join:f.elements.join.checked,consent:f.elements.join.checked,website:f.elements.website.value})})
.then(function(x){return x.json().catch(function(){return{}}).then(function(j){return{s:x.status,j:j}})})
.then(function(x){if(x.j&&x.j.ok){f.reset();say('Got it. Thank you! The best requests become a video and a guide.',true);b.disabled=false;}
else if(x.s===429){say('Too many tries. Please wait a bit and try again.');b.disabled=false;}
else{say('Something went wrong. Please try again in a minute.');b.disabled=false;}})
.catch(function(){say('Something went wrong. Please check your connection and try again.');b.disabled=false;});
});})();
</script>`;
