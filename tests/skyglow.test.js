import assert from 'node:assert/strict';
import test from 'node:test';
import { atlasCell, describeBand } from '../src/skyglow.js';

const sample = { west: -180, north: 75, cellSize: 1, width: 360, height: 130, blockSize: 32 };

test('atlas coordinates select the correct row and tile, including edge tiles', () => {
  assert.deepEqual(atlasCell(sample, { latitude: 74.4, longitude: -147.2 }),
    { key: '32-0', offset: 0, length: 1024 });
  assert.deepEqual(atlasCell(sample, { latitude: -54.9, longitude: 179.1 }),
    { key: '352-128', offset: 15, length: 16 });
  assert.deepEqual(atlasCell(sample, { latitude: 75, longitude: 180 }),
    { key: '0-0', offset: 0, length: 1024 });
  assert.equal(atlasCell(sample, { latitude: -55.01, longitude: 20 }), null);
  assert.equal(atlasCell(sample, { latitude: NaN, longitude: 0 }), null);
});

test('missing data stays distinct from a genuinely dark part of the atlas', () => {
  assert.equal(describeBand(255), null);
  assert.deepEqual(describeBand(0), { title: 'Низкая засветка', tone: 'low' });
});

test('app categories switch at 0.32×, 5.12× and 20.5×', () => {
  for (const [band, tone] of [[5, 'low'], [6, 'moderate'], [9, 'moderate'],
    [10, 'high'], [11, 'high'], [12, 'very-high'], [13, 'very-high']]) {
    assert.equal(describeBand(band).tone, tone);
  }
});
