import Phaser from 'phaser';
import { BALANCE } from '../data/balance.js';
import { UNITS } from '../data/units.js';
import { SlotMachine } from '../systems/SlotMachine.js';
import { Unit } from '../entities/Unit.js';

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.units = [];
    this.gold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
  }

  create() {
    this.drawWorld();
    this.createHud();
    this.slot = new SlotMachine(this);
    this.events.on('slot:update', (unit, spinning) => {
      this.selectedUnit = unit;
      this.slotName.setText(spinning ? `🎰 ${unit.name}...` : `${unit.emoji} ${unit.name}`);
      this.slotOdds.setText(`Rarity weight: ${unit.weight}  •  ${unit.role.toUpperCase()}`);
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.spin());
    this.input.keyboard?.on('keydown-A', () => this.toggleAuto());
    this.input.keyboard?.on('keydown-R', () => this.resetBattle());
    this.spawnEnemy();
    this.lastEnemySpawn = this.time.now;
    this.updateHud();
  }

  drawWorld() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x173d32, 0x173d32, 0x285c3f, 0x285c3f, 1);
    g.fillRect(0, 0, 960, 600);
    // Snowy horizon and rolling hills
    g.fillStyle(0x214b3b, 1);
    g.fillEllipse(180, 285, 430, 150);
    g.fillEllipse(720, 280, 480, 170);
    g.fillStyle(0xe8f4ed, 1);
    g.fillRect(0, 425, 960, 175);
    g.fillStyle(0xd6e9e1, 1);
    g.fillRect(0, 430, 960, 7);
    // lane
    g.fillStyle(0xc6d9d1, 1);
    g.fillRoundedRect(45, 350, 870, 90, 24);
    g.lineStyle(3, 0xffffff, 0.55);
    g.lineBetween(60, 395, 900, 395);
    // decorations
    for (let i = 0; i < 12; i++) {
      const x = 30 + i * 82;
      g.fillStyle(i % 2 ? 0x1c6b48 : 0x277d50, 1);
      g.fillTriangle(x, 295, x - 20, 335, x + 20, 335);
      g.fillTriangle(x, 310, x - 24, 350, x + 24, 350);
      g.fillStyle(0xf4f6ef, 1); g.fillCircle(x, 287, 4);
      g.fillStyle(0xd6b24e, 1); g.fillCircle(x, 351, 4);
    }
    // falling snow
    this.snow = [];
    for (let i = 0; i < 75; i++) {
      const flake = this.add.circle(Phaser.Math.Between(0, 960), Phaser.Math.Between(0, 600), Phaser.Math.Between(1, 3), 0xffffff, 0.65);
      this.snow.push({ obj: flake, speed: Phaser.Math.FloatBetween(15, 55), drift: Phaser.Math.FloatBetween(-10, 10) });
    }
    this.add.text(480, 265, 'NORTH POLE FRONTLINE', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#f8fff8',
      stroke: '#16372a', strokeThickness: 5, letterSpacing: 3
    }).setOrigin(0.5).setAlpha(0.8);
    this.add.text(120, 455, 'YOUR ARMY', { fontSize: '13px', color: '#236b48', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(840, 455, 'OPPONENT', { fontSize: '13px', color: '#a62e39', fontStyle: 'bold' }).setOrigin(0.5);
  }

  createHud() {
    this.add.rectangle(480, 66, 920, 108, 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69);
    this.add.text(28, 18, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: 4
    });
    this.goldText = this.add.text(30, 52, '🪙 8', { fontSize: '20px', color: '#ffdf76', fontStyle: 'bold' });
    this.playerCount = this.add.text(30, 82, 'Your units: 0', { fontSize: '14px', color: '#e8fff0' });
    this.enemyCount = this.add.text(165, 82, 'Enemy units: 0', { fontSize: '14px', color: '#ffdfe0' });
    this.slotName = this.add.text(480, 47, '🎰 Ready to spin!', {
      fontSize: '20px', color: '#ffffff', fontStyle: 'bold'
    }).setOrigin(0.5);
    this.slotOdds = this.add.text(480, 74, 'The slot decides your next recruit', {
      fontSize: '12px', color: '#d5e8dc'
    }).setOrigin(0.5);
    this.spinButton = this.makeButton(735, 58, 130, 48, '🎰 SPIN', 0xb52f3e, () => this.spin());
    this.autoButton = this.makeButton(735, 112, 130, 30, 'AUTO: OFF', 0x316d4c, () => this.toggleAuto());
    this.resetButton = this.makeButton(875, 112, 70, 30, 'RESET', 0x52645e, () => this.resetBattle());
    this.statusText = this.add.text(480, 520, 'Spin to recruit. Your units fight automatically!', {
      fontSize: '17px', color: '#173d32', fontStyle: 'bold',
      stroke: '#ffffff', strokeThickness: 3
    }).setOrigin(0.5);
    this.resultOverlay = this.add.container(480, 300).setDepth(100).setVisible(false);
    const panel = this.add.rectangle(0, 0, 430, 190, 0x09231d, 0.96).setStrokeStyle(4, 0xd8bd69);
    this.resultText = this.add.text(0, -28, '', { fontSize: '34px', color: '#ffe6a1', fontStyle: 'bold' }).setOrigin(0.5);
    this.resultSub = this.add.text(0, 28, '', { fontSize: '16px', color: '#ffffff' }).setOrigin(0.5);
    const again = this.makeButton(0, 75, 150, 38, 'PLAY AGAIN', 0xb52f3e, () => this.resetBattle(), this.resultOverlay);
    this.resultOverlay.add([panel, this.resultText, this.resultSub]);
  }

  makeButton(x, y, w, h, label, color, callback, parent = this) {
    const bg = this.add.rectangle(x, y, w, h, color).setStrokeStyle(2, 0xf4dfaa).setInteractive({ useHandCursor: true });
    const txt = this.add.text(x, y, label, { fontSize: h < 36 ? '13px' : '17px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
    bg.on('pointerdown', callback);
    bg.on('pointerover', () => bg.setAlpha(0.82));
    bg.on('pointerout', () => bg.setAlpha(1));
    if (parent !== this) {
      // Child positions are local to overlay.
      bg.x = x; bg.y = y; txt.x = x; txt.y = y;
      parent.add([bg, txt]);
    }
    return { bg, txt };
  }

  spin() {
    if (this.gameOver || this.slot.spinning || this.time.now - this.lastPlayerSpawn < BALANCE.spawnCooldown) return;
    this.slot.spin((unit) => {
      if (this.gold < unit.cost) {
        this.statusText.setText(`Not enough gold for ${unit.name}!`);
        return;
      }
      this.gold -= unit.cost;
      this.spawnUnit('player', unit);
      this.lastPlayerSpawn = this.time.now;
      this.statusText.setText(`${unit.emoji} ${unit.name} joined your army!`);
      this.updateHud();
    });
  }

  toggleAuto() {
    this.auto = !this.auto;
    this.autoButton.txt.setText(`AUTO: ${this.auto ? 'ON' : 'OFF'}`);
  }

  spawnUnit(team, definition) {
    const x = team === 'player' ? BALANCE.playerSpawnX : BALANCE.enemySpawnX;
    const same = this.units.filter(u => u.alive && u.team === team).length;
    const y = BALANCE.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, team, definition, x, y);
    this.units.push(unit);
    this.updateHud();
    return unit;
  }

  spawnEnemy() {
    const def = Phaser.Utils.Array.GetRandom(UNITS);
    this.spawnUnit('enemy', def);
    this.lastEnemySpawn = this.time.now;
  }

  updateHud() {
    this.goldText?.setText(`🪙 ${Math.floor(this.gold)}`);
    this.playerCount?.setText(`Your units: ${this.units.filter(u => u.alive && u.team === 'player').length}`);
    this.enemyCount?.setText(`Enemy units: ${this.units.filter(u => u.alive && u.team === 'enemy').length}`);
    if (this.spinButton) {
      const affordable = this.gold >= (this.selectedUnit?.cost || 1);
      this.spinButton.bg.setAlpha(affordable && !this.gameOver ? 1 : 0.55);
    }
  }

  update(time, delta) {
    if (this.gameOver) return;
    for (const flake of this.snow || []) {
      flake.obj.y += flake.speed * delta / 1000;
      flake.obj.x += flake.drift * delta / 1000;
      if (flake.obj.y > 610) { flake.obj.y = -10; flake.obj.x = Phaser.Math.Between(0, 960); }
    }
    this.gold = Math.min(BALANCE.maxGold, this.gold + BALANCE.goldPerSecond * delta / 1000);
    if (time - this.lastEnemySpawn > BALANCE.enemySpawnInterval + Phaser.Math.Between(0, BALANCE.enemySpawnJitter)) this.spawnEnemy();
    if (this.auto && !this.slot.spinning && time - this.lastPlayerSpawn >= BALANCE.spawnCooldown) this.spin();
    for (const unit of [...this.units]) unit.update(delta, this.units, time);
    if (this.units.length > 80) this.units = this.units.filter(u => u.alive);
    this.updateHud();
    const players = this.units.filter(u => u.alive && u.team === 'player').length;
    const enemies = this.units.filter(u => u.alive && u.team === 'enemy').length;
    if (players > 0 && enemies === 0 && time - this.lastEnemySpawn > 1000) this.endBattle(true);
    if (enemies > 0 && players === 0 && time > 12000 && this.lastPlayerSpawn > 0) this.endBattle(false);
  }

  endBattle(won) {
    this.gameOver = true;
    this.auto = false;
    this.resultText.setText(won ? '🎄 VICTORY!' : '💔 DEFEAT');
    this.resultSub.setText(won ? 'The North Pole is safe... for now!' : 'The enemy overran your toy workshop.');
    this.resultOverlay.setVisible(true);
    this.statusText.setText(won ? 'You won the battle!' : 'Your army has fallen!');
  }

  resetBattle() {
    this.units.forEach(u => u.destroy());
    this.units = [];
    this.gold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.autoButton.txt.setText('AUTO: OFF');
    this.resultOverlay.setVisible(false);
    this.slotName.setText('🎰 Ready to spin!');
    this.slotOdds.setText('The slot decides your next recruit');
    this.statusText.setText('Spin to recruit. Your units fight automatically!');
    this.spawnEnemy();
    this.updateHud();
  }

  shutdown() {
    this.slot?.destroy();
    this.events.removeAllListeners();
  }
}
