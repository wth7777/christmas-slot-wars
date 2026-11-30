import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, rollUnit } from '../src/data/units.js';

test('roster contains uniquely identified units with valid combat stats', () => {
  assert.ok(UNITS.length >= 8);
  const ids = new Set();
  for (const unit of UNITS) {
    assert.ok(!ids.has(unit.id), `duplicate id: ${unit.id}`);
    ids.add(unit.id);
    for (const key of ['hp', 'damage', 'range', 'speed', 'attackRate', 'weight', 'cost']) {
      assert.ok(Number.isFinite(unit[key]) && unit[key] > 0, `${unit.id}.${key} must be positive`);
    }
  }
});

test('weighted roll returns a valid roster member', () => {
  const result = rollUnit(() => 0.5);
  assert.ok(UNITS.some(unit => unit.id === result.id));
});
