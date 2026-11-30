export const UNITS = [
  { id: 'gingerbread', name: 'Gingerbread Warrior', emoji: '🍪', role: 'fighter', weight: 18, hp: 105, damage: 17, range: 34, speed: 34, attackRate: 850, cost: 1, color: 0xb8753e },
  { id: 'elf', name: 'Christmas Elf', emoji: '🧝', role: 'fighter', weight: 17, hp: 82, damage: 14, range: 38, speed: 48, attackRate: 720, cost: 1, color: 0x3caa70 },
  { id: 'snowman', name: 'Snowman', emoji: '☃️', role: 'tank', weight: 14, hp: 190, damage: 12, range: 34, speed: 23, attackRate: 1100, cost: 2, color: 0xd9f5ff },
  { id: 'candy_spearman', name: 'Candy Cane Spearman', emoji: '🍭', role: 'fighter', weight: 12, hp: 95, damage: 23, range: 64, speed: 31, attackRate: 1050, cost: 2, color: 0xe94f59 },
  { id: 'nutcracker', name: 'Nutcracker Knight', emoji: '🥁', role: 'fighter', weight: 10, hp: 135, damage: 26, range: 42, speed: 28, attackRate: 1050, cost: 2, color: 0xc23c42 },
  { id: 'ice_wizard', name: 'Ice Wizard', emoji: '🧙', role: 'ranged', weight: 9, hp: 72, damage: 30, range: 175, speed: 24, attackRate: 1450, projectile: true, cost: 3, color: 0x82d8ff },
  { id: 'reindeer', name: 'Reindeer Rider', emoji: '🦌', role: 'cavalry', weight: 8, hp: 125, damage: 24, range: 42, speed: 66, attackRate: 950, cost: 3, color: 0x9b6a43 },
  { id: 'polar_bear', name: 'Polar Bear Warrior', emoji: '🐻‍❄️', role: 'tank', weight: 5, hp: 245, damage: 31, range: 48, speed: 27, attackRate: 1250, cost: 4, color: 0xe7f4f5 },
  { id: 'krampus', name: 'Krampus', emoji: '👹', role: 'elite', weight: 3, hp: 285, damage: 42, range: 48, speed: 32, attackRate: 1350, cost: 5, color: 0x8e3444 },
  { id: 'sleigh_guard', name: 'Sleigh Guardian', emoji: '🎅', role: 'elite', weight: 2, hp: 330, damage: 36, range: 58, speed: 30, attackRate: 1200, cost: 5, color: 0xf1d36a }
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
