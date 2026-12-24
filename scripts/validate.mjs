import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../src/levels.js';
import { VOLUME_LEVELS, setMasterVolume, playCollectSound, playCompleteSound } from '../src/game/sound.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
const world = fs.readFileSync(path.join(root, 'src', 'game', 'WorldCanvas.jsx'), 'utf8');

// 1. Validate 4-level structure and invariants
assert.equal(LEVELS.length, 4, 'Coral Alembic must define exactly 4 levels');
LEVELS.forEach((lvl, idx) => {
  assert.equal(lvl.id, idx + 1, `Level ${idx + 1} id mismatch`);
  assert.ok(lvl.title && lvl.biome && lvl.goal, `Level ${lvl.id} missing metadata`);
  assert.ok(lvl.target > 0 && lvl.parTime > 0, `Level ${lvl.id} invalid target/parTime`);
  assert.ok(Array.isArray(lvl.palette) && lvl.palette.length === 3, `Level ${lvl.id} palette invalid`);
  assert.ok(
    lvl.resources + lvl.shells >= lvl.target,
    `Level ${lvl.id} has insufficient supplies (${lvl.resources} + ${lvl.shells} < ${lvl.target})`
  );
  const maxHealth = Math.min(100, lvl.health + lvl.target * 9 + (lvl.pearls || 0) * 3);
  assert.ok(maxHealth >= 55, `Level ${lvl.id} cannot reach 55% health requirement (max ${maxHealth}%)`);
});

// 2. Validate audio module exports work safely in headless Node
assert.equal(VOLUME_LEVELS.length, 3, 'Expected 3 master volume levels');
setMasterVolume(0);
setMasterVolume(2);
playCollectSound(false);
playCollectSound(true);
playCompleteSound(true);

// 3. Validate required DOM, CSS, and accessibility markers
assert.ok(html.includes('id="root"'), 'index.html missing #root');
assert.ok(css.includes('.touch-hud'), 'styles.css missing .touch-hud');
assert.ok(css.includes('forced-colors: active'), 'styles.css missing forced-colors support');
assert.ok(app.includes('role="progressbar"'), 'App.jsx missing progressbar semantics');
assert.ok(world.includes('visibilitychange'), 'WorldCanvas.jsx missing visibilitychange handler');

console.log('Coral Alembic validation passed: 4 levels, audio helpers, and accessibility markers.');
