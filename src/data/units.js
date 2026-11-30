export const UNITS = [
  // Small units: low HP, fast/cheap
  { id: 'gingerbread', name: 'Gingerbread Warrior', emoji: '🍪', role: 'fighter', weight: 22, hp: 70, damage: 12, range: 34, speed: 55, attackRate: 750, cost: 1, color: 0xb8753e },
  { id: 'elf', name: 'Christmas Elf', emoji: '🧝', role: 'fighter', weight: 20, hp: 55, damage: 10, range: 38, speed: 70, attackRate: 600, cost: 1, color: 0x3caa70 },

  // Standard units: balanced
  { id: 'snowman', name: 'Snowman', emoji: '☃️', role: 'tank', weight: 16, hp: 150, damage: 15, range: 34, speed: 30, attackRate: 900, cost: 2, color: 0xd9f5ff },
  { id: 'candy_spearman', name: 'Candy Cane Spearman', emoji: '🍭', role: 'fighter', weight: 14, hp: 85, damage: 22, range: 64, speed: 35, attackRate: 950, cost: 2, color: 0xe94f59 },
  { id: 'nutcracker', name: 'Nutcracker Knight', emoji: '🥁', role: 'fighter', weight: 12, hp: 110, damage: 24, range: 42, speed: 32, attackRate: 950, cost: 2, color: 0xc23c42 },

  // Heavy units: high HP, slower/more expensive
  { id: 'ice_wizard', name: 'Ice Wizard', emoji: '🧙', role: 'ranged', weight: 8, hp: 60, damage: 28, range: 175, speed: 28, attackRate: 1350, projectile: true, cost: 3, color: 0x82d8ff },
  { id: 'reindeer', name: 'Reindeer Rider', emoji: '🦌', role: 'cavalry', weight: 6, hp: 100, damage: 22, range: 42, speed: 80, attackRate: 850, cost: 3, color: 0x9b6a43 },

  // Rare units: powerful but not unbeatable
  { id: 'polar_bear', name: 'Polar Bear Warrior', emoji: '🐻‍❄️', role: 'tank', weight: 4, hp: 200, damage: 28, range: 48, speed: 30, attackRate: 1100, cost: 4, color: 0xe7f4f5 },
  { id: 'krampus', name: 'Krampus', emoji: '👹', role: 'elite', weight: 2, hp: 220, damage: 35, range: 48, speed: 34, attackRate: 1200, cost: 5, color: 0x8e3444 },
  { id: 'sleigh_guard', name: 'Sleigh Guardian', emoji: '🎅', role: 'elite', weight: 1, hp: 250, damage: 32, range: 58, speed: 32, attackRate: 1100, cost: 5, color: 0xf1d36a }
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
