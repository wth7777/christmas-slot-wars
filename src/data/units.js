export const UNITS = [
  // Small units: low HP, fast/cheap (Melee - beat Ranged, weak to Flying)
  { id: 'gingerbread', name: 'Gingerbread Warrior', emoji: '🍪', role: 'fighter', counterType: 'melee', weight: 22, hp: 70, damage: 12, range: 34, speed: 55, attackRate: 750, cost: 1, manaCost: 0, color: 0xb8753e },
  { id: 'elf', name: 'Christmas Elf', emoji: '🧝', role: 'fighter', counterType: 'melee', weight: 20, hp: 55, damage: 10, range: 38, speed: 70, attackRate: 600, cost: 1, manaCost: 0, color: 0x3caa70 },

  // Standard units: balanced
  { id: 'snowman', name: 'Snowman', emoji: '☃️', role: 'tank', counterType: 'tank', weight: 16, hp: 150, damage: 15, range: 34, speed: 30, attackRate: 900, cost: 2, manaCost: 1, color: 0xd9f5ff },
  { id: 'candy_spearman', name: 'Candy Cane Spearman', emoji: '🍭', role: 'fighter', counterType: 'ranged', weight: 14, hp: 85, damage: 22, range: 64, speed: 35, attackRate: 950, cost: 2, manaCost: 1, color: 0xe94f59 },
  { id: 'nutcracker', name: 'Nutcracker Knight', emoji: '🥁', role: 'fighter', counterType: 'melee', weight: 12, hp: 110, damage: 24, range: 42, speed: 32, attackRate: 950, cost: 2, manaCost: 1, color: 0xc23c42 },

  // Heavy units: high HP, slower/more expensive
  { id: 'ice_wizard', name: 'Ice Wizard', emoji: '🧙', role: 'ranged', counterType: 'ranged', weight: 8, hp: 60, damage: 28, range: 175, speed: 28, attackRate: 1350, projectile: true, cost: 3, manaCost: 2, color: 0x82d8ff },
  { id: 'reindeer', name: 'Reindeer Rider', emoji: '🦌', role: 'cavalry', counterType: 'flying', weight: 6, hp: 100, damage: 22, range: 42, speed: 80, attackRate: 850, cost: 3, manaCost: 2, color: 0x9b6a43 },

  // Rare units: powerful but not unbeatable
  { id: 'polar_bear', name: 'Polar Bear Warrior', emoji: '🐻‍❄️', role: 'tank', counterType: 'tank', weight: 4, hp: 200, damage: 28, range: 48, speed: 30, attackRate: 1100, cost: 4, manaCost: 3, color: 0xe7f4f5 },
  { id: 'krampus', name: 'Krampus', emoji: '👹', role: 'elite', counterType: 'melee', weight: 2, hp: 220, damage: 35, range: 48, speed: 34, attackRate: 1200, cost: 5, manaCost: 4, color: 0x8e3444 },
  { id: 'sleigh_guard', name: 'Sleigh Guardian', emoji: '🎅', role: 'elite', counterType: 'magic', weight: 1, hp: 250, damage: 32, range: 58, speed: 32, attackRate: 1100, cost: 5, manaCost: 5, color: 0xf1d36a }
];

export function rollUnit(random = Math.random) {
  const total = UNITS.reduce((sum, unit) => sum + unit.weight, 0);
  let roll = random() * total;
  for (const unit of UNITS) {
    roll -= unit.weight;
    if (roll < 0) return unit;
  }
  return UNITS[0];
}

// Counter system: returns damage multiplier based on counter relationship
// 1.5 = strong against, 1.0 = neutral, 0.66 = weak against
export const COUNTER_MULTIPLIERS = {
  // Melee beats Ranged
  melee: { ranged: 1.5, flying: 0.66, melee: 1.0, tank: 1.0, magic: 1.0, cavalry: 1.0, elite: 1.0 },
  // Ranged beats Flying
  ranged: { flying: 1.5, melee: 0.66, ranged: 1.0, tank: 1.0, magic: 1.0, cavalry: 1.0, elite: 1.0 },
  // Flying beats Melee
  flying: { melee: 1.5, ranged: 0.66, flying: 1.0, tank: 1.0, magic: 1.0, cavalry: 1.0, elite: 1.0 },
  // Tank resists Melee, weak to Magic
  tank: { melee: 1.2, magic: 0.66, tank: 1.0, ranged: 1.0, flying: 1.0, cavalry: 1.0, elite: 1.0 },
  // Magic beats Tank, weak to Flying
  magic: { tank: 1.5, flying: 0.66, magic: 1.0, melee: 1.0, ranged: 1.0, cavalry: 1.0, elite: 1.0 },
  // Cavalry (fast melee)
  cavalry: { ranged: 1.5, flying: 0.66, melee: 1.0, tank: 1.0, magic: 1.0, cavalry: 1.0, elite: 1.0 },
  // Elite neutral
  elite: { elite: 1.0, melee: 1.0, ranged: 1.0, flying: 1.0, tank: 1.0, magic: 1.0, cavalry: 1.0 }
};

export function getCounterMultiplier(attackerCounterType, defenderCounterType) {
  const attackerTable = COUNTER_MULTIPLIERS[attackerCounterType];
  if (!attackerTable) return 1.0;
  return attackerTable[defenderCounterType] ?? 1.0;
}