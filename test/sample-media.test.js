'use strict';
// The sample photos and videos ship in the repository, so every clone downloads them. They were
// once 14 MB, 12 MB of it five short videos that couldn't be seeked. This keeps them small and
// keeps the videos seekable.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'public', 'samples');
const files = fs.readdirSync(DIR);
const sizeOf = (f) => fs.statSync(path.join(DIR, f)).size;
const MB = 1024 * 1024;

test('the sample media stays small', () => {
  const total = files.reduce((s, f) => s + sizeOf(f), 0);
  assert.ok(total < 6 * MB, `public/samples is ${(total / MB).toFixed(1)} MB; keep it under 6 MB`);
  for (const f of files.filter((x) => x.endsWith('.webm'))) assert.ok(sizeOf(f) < 900 * 1024, `${f} is ${Math.round(sizeOf(f) / 1024)} KB; keep each video under 900 KB`);
  for (const f of files.filter((x) => x.endsWith('.jpg'))) assert.ok(sizeOf(f) < 250 * 1024, `${f} is ${Math.round(sizeOf(f) / 1024)} KB; keep each photo under 250 KB`);
});

test('every sample video knows its length and can be seeked', () => {
  // WebM element IDs: Duration (in the Info section) and Cues (the seek index).
  const DURATION = Buffer.from([0x44, 0x89]);
  const CUES = Buffer.from([0x1c, 0x53, 0xbb, 0x6b]);
  const videos = files.filter((x) => x.endsWith('.webm'));
  assert.ok(videos.length > 0);
  for (const f of videos) {
    const b = fs.readFileSync(path.join(DIR, f));
    assert.ok(b.includes(DURATION), `${f} has no duration: the player can't show its length`);
    assert.ok(b.includes(CUES), `${f} has no seek index: dragging the progress bar won't work`);
  }
});

test('every sample file the app refers to exists', () => {
  const stories = fs.readFileSync(path.join(__dirname, '..', 'lib', 'sample-stories.js'), 'utf8');
  const named = [...stories.matchAll(/['"]([\w-]+\.(?:jpg|webm))['"]/g)].map((m) => m[1]);
  assert.ok(named.length > 20, `only ${named.length} sample files named in lib/sample-stories.js`);
  for (const f of named) assert.ok(files.includes(f), `lib/sample-stories.js names ${f}, which isn't in public/samples`);
});
