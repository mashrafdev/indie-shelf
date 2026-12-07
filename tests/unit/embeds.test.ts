import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMBED_FRAME_HOSTS,
  iframeHtml,
  mediaHtml,
  resolveEmbedSrc,
  resolveMediaSrc,
} from '../../src/lib/embeds.ts';

const BASE = 'https://example.com/post';

test('resolveEmbedSrc rewrites YouTube embeds to the nocookie host', () => {
  const resolved = resolveEmbedSrc('https://www.youtube.com/embed/abc123_-X', BASE);

  assert.ok(resolved);
  assert.equal(resolved.provider, 'youtube');
  assert.equal(resolved.src, 'https://www.youtube-nocookie.com/embed/abc123_-X');
  assert.equal(resolved.sandbox, 'allow-scripts allow-same-origin allow-presentation allow-popups');
  assert.equal(resolved.allowfullscreen, true);
});

test('resolveEmbedSrc keeps nocookie playlists and strips autoplay', () => {
  const resolved = resolveEmbedSrc(
    'https://www.youtube-nocookie.com/embed/videoseries?list=PL123&autoplay=1&rel=0',
    BASE,
  );

  assert.ok(resolved);
  assert.equal(resolved.src, 'https://www.youtube-nocookie.com/embed/videoseries?list=PL123&rel=0');
});

test('resolveEmbedSrc preserves Vimeo, Bandcamp, Spotify, and SoundCloud embeds', () => {
  const vimeo = resolveEmbedSrc('https://player.vimeo.com/video/123456?h=abc', BASE);
  assert.ok(vimeo);
  assert.equal(vimeo.provider, 'vimeo');
  assert.equal(vimeo.sandbox, 'allow-scripts allow-same-origin allow-presentation allow-popups');
  assert.equal(vimeo.allowfullscreen, true);

  const bandcamp = resolveEmbedSrc(
    'https://bandcamp.com/EmbeddedPlayer/album=123/size=large/bgcol=ffffff/',
    BASE,
  );
  assert.ok(bandcamp);
  assert.equal(bandcamp.provider, 'bandcamp');
  assert.equal(bandcamp.sandbox, 'allow-scripts allow-same-origin allow-popups');
  assert.equal(bandcamp.allowfullscreen, false);

  const spotify = resolveEmbedSrc('https://open.spotify.com/embed/track/abc123', BASE);
  assert.ok(spotify);
  assert.equal(spotify.provider, 'spotify');
  assert.equal(spotify.sandbox, 'allow-scripts allow-same-origin allow-popups');
  assert.equal(spotify.allow, 'encrypted-media');

  const podcast = resolveEmbedSrc('https://open.spotify.com/embed-podcast/episode/abc123', BASE);
  assert.ok(podcast);
  assert.equal(podcast.provider, 'spotify');

  const soundcloud = resolveEmbedSrc(
    'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123&auto_play=true&color=%23ff5500',
    BASE,
  );
  assert.ok(soundcloud);
  assert.equal(soundcloud.provider, 'soundcloud');
  assert.ok(!soundcloud.src.includes('auto_play'));
  assert.ok(soundcloud.src.includes('color='));
});

test('resolveEmbedSrc rejects non-allowlisted hosts, paths, and unsafe schemes', () => {
  for (const src of [
    'https://example.com/embed/abc',
    'https://www.youtube-nocookie.com.evil.example/embed/abc',
    'https://www.youtube.com/watch?v=abc',
    'https://player.vimeo.com/video/abc',
    'https://bandcamp.example.com/EmbeddedPlayer/album=1/',
    'https://open.spotify.com/track/abc',
    'https://w.soundcloud.com/tracks/123',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://user:pass@www.youtube-nocookie.com/embed/abc',
    '',
    'not a url',
  ]) {
    assert.equal(resolveEmbedSrc(src, BASE), null, src);
  }
});

test('resolveEmbedSrc is https-only and resolves protocol-relative URLs against the base', () => {
  // Documented choice: plain-http embeds become placeholders instead of being
  // upgraded, so validation stays https-only end to end.
  assert.equal(resolveEmbedSrc('http://www.youtube.com/embed/abc', BASE), null);
  assert.equal(resolveEmbedSrc('http://player.vimeo.com/video/123', BASE), null);

  const resolved = resolveEmbedSrc('//www.youtube.com/embed/abc', BASE);
  assert.ok(resolved);
  assert.equal(resolved.src, 'https://www.youtube-nocookie.com/embed/abc');
});

test('iframeHtml enforces sandbox attributes and escapes passthrough values', () => {
  const resolved = resolveEmbedSrc('https://www.youtube.com/embed/abc', BASE);
  assert.ok(resolved);

  const html = iframeHtml(resolved, {
    title: 'A "quoted" <title> & more',
    width: '560',
    height: '100%',
  });

  assert.match(html, /^<iframe /);
  assert.match(html, /src="https:\/\/www\.youtube-nocookie\.com\/embed\/abc"/);
  assert.match(html, /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/);
  assert.match(html, /loading="lazy"/);
  assert.match(html, /referrerpolicy="strict-origin-when-cross-origin"/);
  assert.match(html, /allowfullscreen/);
  assert.match(html, /title="A &quot;quoted&quot; &lt;title&gt; &amp; more"/);
  assert.match(html, /width="560"/);
  assert.ok(!html.includes('height='), 'non-numeric height must be dropped');
  assert.ok(!html.includes('onload'));
  assert.ok(!html.includes('srcdoc'));
});

test('resolveMediaSrc and mediaHtml keep only https media with safe attributes', () => {
  assert.equal(
    resolveMediaSrc('https://cdn.example.com/movie.mp4', BASE),
    'https://cdn.example.com/movie.mp4',
  );
  assert.equal(resolveMediaSrc('http://cdn.example.com/movie.mp4', BASE), null);
  assert.equal(resolveMediaSrc('javascript:alert(1)', BASE), null);

  const video = mediaHtml('video', 'https://cdn.example.com/movie.mp4', {
    width: '640',
    height: 'auto',
    poster: 'https://cdn.example.com/poster.jpg',
  });
  assert.match(video, /^<video /);
  assert.match(video, /src="https:\/\/cdn\.example\.com\/movie\.mp4"/);
  assert.match(video, /controls/);
  assert.match(video, /preload="none"/);
  assert.match(video, /width="640"/);
  assert.ok(!video.includes('height='));
  assert.match(video, /poster="https:\/\/cdn\.example\.com\/poster\.jpg"/);

  const audio = mediaHtml('audio', 'https://cdn.example.com/song.mp3', {
    poster: 'http://cdn.example.com/poster.jpg',
  });
  assert.match(audio, /^<audio /);
  assert.match(audio, /controls/);
  assert.match(audio, /preload="none"/);
  assert.ok(!audio.includes('poster='), 'http poster must be dropped');
});

test('EMBED_FRAME_HOSTS lists exactly the allowlisted frame origins', () => {
  assert.deepEqual(EMBED_FRAME_HOSTS, [
    'https://www.youtube-nocookie.com',
    'https://player.vimeo.com',
    'https://bandcamp.com',
    'https://open.spotify.com',
    'https://w.soundcloud.com',
  ]);
});
