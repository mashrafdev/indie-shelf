#!/usr/bin/env node
/**
 * fetch-feeds.mjs
 * Reads data/webring.opml, fetches every feed, and writes src/data/posts.json
 * with the latest post from each feed (title, link, date, short description,
 * image). Zero dependencies, tolerant of broken XML (regex-based parsing).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPML = join(root, 'data', 'webring.opml');
const OUT = join(root, 'src', 'data', 'posts.json');
const CONCURRENCY = 24;
const TIMEOUT_MS = 15000;

const decodeEntities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const stripCdata = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

// Strip markup, including double-escaped markup: decode, strip, repeat.
const stripMarkup = (s) => {
  let out = s || '';
  for (let i = 0; i < 3; i++) {
    out = decodeEntities(stripCdata(out).replace(/<[^>]+>/g, ' '));
  }
  return out.replace(/\s+/g, ' ').trim();
};

const xmlText = (xml, name) => {
  const m = xml.match(new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${name}>`, 'i'));
  return m ? m[1] : '';
};

const parseDate = (s) => {
  if (!s) return null;
  const d = new Date(stripMarkup(s));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const firstImg = (...htmls) => {
  for (const h of htmls) {
    if (!h) continue;
    const m = stripCdata(h).match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m) {
      const u = decodeEntities(m[1]);
      if (u.startsWith('http')) return u;
    }
  }
  return null;
};

async function fetchText(url, cap = 3_000_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, text/html;q=0.7, */*;q=0.5',
        'accept-language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.subarray(0, cap).toString('utf8');
  } finally {
    clearTimeout(timer);
  }
}

function parseItems(xml) {
  const items = [];
  const rss = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)];
  const atom = rss.length ? [] : [...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)];
  for (const m of rss) {
    const it = m[0];
    const descHtml = xmlText(it, 'description');
    const contentHtml = xmlText(it, 'encoded');
    let image = null;
    const enc = it.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*>/i);
    if (enc && /\.(png|jpe?g|gif|webp|avif)(\?|"|'$)/i.test(enc[1])) image = decodeEntities(enc[1]);
    if (!image) {
      const media = it.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i);
      if (media) image = decodeEntities(media[1]);
    }
    if (!image) image = firstImg(contentHtml, descHtml);
    items.push({
      title: stripMarkup(xmlText(it, 'title')),
      link: stripMarkup(xmlText(it, 'link')) || stripMarkup(xmlText(it, 'guid')),
      date: parseDate(xmlText(it, 'pubDate') || xmlText(it, 'date') || xmlText(it, 'published')),
      desc: stripMarkup(contentHtml) || stripMarkup(descHtml),
      image,
    });
  }
  for (const m of atom) {
    const it = m[0];
    let link = '';
    for (const lm of it.matchAll(/<link\b[^>]*>/gi)) {
      const element = lm[0];
      const href = element.match(/href=["']([^"']+)["']/i);
      if (!href) continue;
      const rel = element.match(/rel=["']([^"']+)["']/i);
      if (!rel || rel[1] === 'alternate') { link = decodeEntities(href[1]); break; }
      if (!link) link = decodeEntities(href[1]);
    }
    const summary = xmlText(it, 'summary');
    const content = xmlText(it, 'content');
    items.push({
      title: stripMarkup(xmlText(it, 'title')),
      link,
      date: parseDate(xmlText(it, 'published') || xmlText(it, 'updated')),
      desc: stripMarkup(content) || stripMarkup(summary),
      image: firstImg(content, summary),
    });
  }
  return items.filter((i) => i.link);
}

async function pool(list, size, fn) {
  const out = new Array(list.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (i < list.length) {
        const idx = i++;
        out[idx] = await fn(list[idx], idx);
      }
    })
  );
  return out;
}


async function main() {
  const opml = readFileSync(OPML, 'utf8');
  const feeds = [...opml.matchAll(/<outline[^>]+xmlUrl=["']([^"']+)["'][^>]*>/gi)].map((m) => {
    const tag = m[0];
    const attr = (n) => {
      const a = tag.match(new RegExp(`${n}=["']([^"']*)["']`, 'i'));
      return a ? decodeEntities(a[1]) : '';
    };
    return { title: attr('title') || attr('text'), xmlUrl: attr('xmlUrl'), htmlUrl: attr('htmlUrl') };
  });
  console.log(`feeds in opml: ${feeds.length}`);

  // Carry over the previous entry for feeds that failed this run, so a
  // transient error (bot check, timeout) doesn't drop a blog from the page.
  let previous = new Map();
  try {
    const old = JSON.parse(readFileSync(OUT, 'utf8'));
    previous = new Map(old.posts.map((p) => [p.feedUrl, p]));
  } catch { /* first run */ }

  const results = await pool(feeds, CONCURRENCY, async (f) => {
    try {
      const xml = await fetchText(f.xmlUrl);
      const items = parseItems(xml);
      const dated = items.filter((i) => i.date).sort((a, b) => (a.date < b.date ? 1 : -1));
      const posts = [...dated, ...items.filter((i) => !i.date)];
      if (!posts.length) throw new Error('no items');
      return { ...f, ok: true, post: posts[0] };
    } catch (e) {
      const stale = previous.get(f.xmlUrl);
      if (stale) {
        console.log('STALE:', f.title.slice(0, 50), '|', String(e).slice(0, 80), '- kept previous entry');
        return { ...f, ok: true, post: stale, carriedOver: true };
      }
      return { ...f, ok: false, error: String(e).slice(0, 120) };
    }
  });

  const ok = results.filter((r) => r.ok);
  for (const r of results.filter((r) => !r.ok)) console.log('FAIL:', r.title.slice(0, 50), '|', r.error);

  // og:image enrichment for posts with no feed image
  await pool(ok, CONCURRENCY, async (r) => {
    if (r.post.image) return;
    try {
      const html = await fetchText(r.post.link, 1_000_000);
      const m =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
      if (m) {
        let u = decodeEntities(m[1]);
        if (u.startsWith('//')) u = 'https:' + u;
        else if (u.startsWith('/')) u = new URL(r.post.link).origin + u;
        if (u.startsWith('http')) r.post.image = u;
      }
    } catch { /* leave without image */ }
  });

  const posts = ok
    .map((r) => {
      let image = r.post.image || null;
      // A favicon picked up as og:image makes a bad card image; drop it.
      if (image && /favicon/i.test(image)) image = null;
      return {
        site: r.title,
        siteUrl: r.htmlUrl,
        feedUrl: r.xmlUrl,
        title: r.post.title || '(untitled)',
        link: r.post.link,
        date: r.post.date,
        desc: (r.post.desc || '').slice(0, 280),
        image,
      };
    })
    .sort((a, b) => (a.date || '') < (b.date || '') ? 1 : -1);

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), posts }, null, 1));
  console.log(`ok: ${ok.length}  fail: ${results.length - ok.length}  with image: ${posts.filter((p) => p.image).length}`);
  console.log('wrote', OUT);
}

main();
