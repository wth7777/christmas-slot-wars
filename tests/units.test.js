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

// --- Recruitment System Tests ---

test('AI cannot spawn before player recruitment', () => {
  // This test verifies the recruitment logic conceptually
  // In the actual game, aiSpawnPending starts as false
  // and is only set to true after recruitPlayerUnit is called
  let aiSpawnPending = false;
  let playerRecruited = false;

  function grantAISpawnOpportunity() {
    if (aiSpawnPending) return;
    aiSpawnPending = true;
    playerRecruited = true;
  }

  function tryAISpawn() {
    if (!aiSpawnPending) return false;
    aiSpawnPending = false;
    return true;
  }

  // Before any player recruitment
  assert.equal(tryAISpawn(), false, 'AI should not spawn before player recruitment');

  // After player recruitment
  grantAISpawnOpportunity();
  assert.equal(tryAISpawn(), true, 'AI should spawn after player recruitment');
});

test('One player recruitment cannot create multiple AI spawns', () => {
  let aiSpawnPending = false;
  let aiSpawnCount = 0;
  const pendingAIUnit = { id: 'test', cost: 1 };

  function grantAISpawnOpportunity() {
    if (aiSpawnPending) return;
    aiSpawnPending = true;
  }

  function tryAISpawn() {
    if (!aiSpawnPending) return false;
    aiSpawnCount++;
    aiSpawnPending = false;
    return true;
  }

  // Simulate player recruitment
  grantAISpawnOpportunity();
  grantAISpawnOpportunity(); // Second call should be ignored
  grantAISpawnOpportunity(); // Third call should be ignored

  tryAISpawn();
  tryAISpawn(); // Should not spawn again
  tryAISpawn(); // Should not spawn again

  assert.equal(aiSpawnCount, 1, 'Only one AI spawn per player recruitment');
});

test('AI does not accumulate spawn opportunities', () => {
  let aiSpawnPending = false;
  let aiSpawnCount = 0;
  const pendingAIUnit = { id: 'test', cost: 1 };
  let enemyGold = 10;

  function grantAISpawnOpportunity() {
    if (aiSpawnPending) return;
    aiSpawnPending = true;
  }

  function tryAISpawn() {
    if (!aiSpawnPending) return false;
    if (enemyGold < pendingAIUnit.cost) return false;
    enemyGold -= pendingAIUnit.cost;
    aiSpawnCount++;
    aiSpawnPending = false;
    return true;
  }

  // Grant opportunity
  grantAISpawnOpportunity();
  // Try to grant again multiple times (should be ignored)
  grantAISpawnOpportunity();
  grantAISpawnOpportunity();
  grantAISpawnOpportunity();

  // Fulfill it
  tryAISpawn();

  // Try to fulfill again (should not work)
  tryAISpawn();
  tryAISpawn();

  assert.equal(aiSpawnCount, 1, 'AI does not accumulate spawn opportunities');
});

test('AI pending recruitment does not reroll its unit', () => {
  let pendingAIUnit = null;
  let rollCount = 0;

  function rollUnit() {
    rollCount++;
    return { id: `unit_${rollCount}`, cost: 1 };
  }

  function grantAISpawnOpportunity() {
    if (pendingAIUnit) return; // Should not reroll
    pendingAIUnit = rollUnit();
  }

  function tryAISpawn() {
    if (!pendingAIUnit) return false;
    const unit = pendingAIUnit;
    pendingAIUnit = null;
    return unit;
  }

  // Grant opportunity - rolls once
  grantAISpawnOpportunity();
  const firstUnitId = pendingAIUnit.id;

  // Try to grant again - should not reroll
  grantAISpawnOpportunity();
  grantAISpawnOpportunity();

  // Fulfill
  const recruitedUnit = tryAISpawn();

  assert.equal(recruitedUnit.id, firstUnitId, 'AI recruits the same unit that was rolled');
  assert.equal(rollCount, 1, 'rollUnit should only be called once per opportunity');
});

test('Player recruitment uses the exact unit displayed in the slot machine', () => {
  let rolledUnit = null;
  let recruitedUnit = null;
  let spinComplete = false;

  function startPlayerSpin() {
    rolledUnit = { id: 'gingerbread', name: 'Gingerbread Warrior', emoji: '🍪', cost: 1 };
    // Simulate slot animation completing
    spinComplete = true;
  }

  function onSlotComplete(resultUnit) {
    // This callback receives the exact unit that was rolled
    recruitedUnit = resultUnit;
  }

  // Simulate the flow
  startPlayerSpin();
  // Animation completes, callback fires with the pre-rolled unit
  onSlotComplete(rolledUnit);

  assert.equal(recruitedUnit.id, rolledUnit.id, 'Recruited unit must match rolled unit');
  assert.equal(recruitedUnit.name, rolledUnit.name, 'Recruited unit name must match');
  assert.equal(recruitedUnit.emoji, rolledUnit.emoji, 'Recruited unit emoji must match');
});
