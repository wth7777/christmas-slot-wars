import Phaser from 'phaser';
import { BALANCE } from '../data/balance.js';
import { UNITS, rollUnit } from '../data/units.js';
import { SlotMachine } from '../systems/SlotMachine.js';
import SlotMachineView from '../ui/SlotMachineView.js';
import { Unit } from '../entities/Unit.js';

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.units = [];
    this.gold = BALANCE.startingGold;
    this.enemyGold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.enemySelectedUnit = UNITS[0];
  }

  create() {
    this.drawWorld();
    this.createHud();
    this.slot = new SlotMachine(this);
    this.enemySlot = new SlotMachine(this);
    
    // Create visual slot machine view
    this.slotMachineView = new SlotMachineView(this, 480, 100, { width: 440, height: 190 });
    this.slotMachineView.setDepth(10);

    this.events.on('slot:update', (unit, spinning) => {
      this.selectedUnit = unit;
      this.slotName.setText(spinning ? `🎰 ${unit.name}...` : `${unit.emoji} ${unit.name}`);
      this.slotOdds.setText(`Rarity weight: ${unit.weight}  •  ${unit.role.toUpperCase()}`);
    });
    this.events.on('enemyslot:update', (unit, spinning) => {
      this.enemySelectedUnit = unit;
      this.enemySlotName.setText(spinning ? `🎰 ${unit.name}...` : `${unit.emoji} ${unit.name}`);
      this.enemySlotOdds.setText(`Weight: ${unit.weight}  •  ${unit.role.toUpperCase()}`);
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.spin());
    this.input.keyboard?.on('keydown-A', () => this.toggleAuto());
    this.input.keyboard?.on('keydown-R', () => this.resetBattle());
    this.spinEnemy(); // AI uses same slot machine
    this.lastEnemySpawn = this.time.now;
    this.updateHud();
  }

  drawWorld() {
    // Store references for resize
    this.worldBg = this.add.rectangle(0, 0, 960, 600, 0x173d32).setOrigin(0);
    // Snowy horizon hills using game objects
    this.hill1 = this.add.ellipse(180, 285, 430, 150, 0x214b3b);
    this.hill2 = this.add.ellipse(720, 280, 480, 170, 0x214b3b);
    this.ground = this.add.rectangle(0, 425, 960, 175, 0xe8f4ed).setOrigin(0);
    this.groundLine = this.add.rectangle(0, 430, 960, 7, 0xd6e9e1).setOrigin(0);
    // lane
    this.lane = this.add.rectangle(480, 395, 870, 90, 0xc6d9d1).setOrigin(0.5);
    this.lane.setStrokeStyle(3, 0xffffff, 0.55);
    // decorations
    this.decorations = [];
    for (let i = 0; i < 12; i++) {
      const x = 30 + i * 82;
      const tri1 = this.add.triangle(x, 335, 0, -40, -20, 0, 20, 0, i % 2 ? 0x1c6b48 : 0x277d50);
      const tri2 = this.add.triangle(x, 350, 0, -40, -24, 0, 24, 0, i % 2 ? 0x1c6b48 : 0x277d50);
      const circle1 = this.add.circle(x, 287, 4, 0xf4f6ef);
      const circle2 = this.add.circle(x, 351, 4, 0xd6b24e);
      this.decorations.push(tri1, tri2, circle1, circle2);
    }
    // falling snow
    this.snow = [];
    for (let i = 0; i < 75; i++) {
      const flake = this.add.circle(Phaser.Math.Between(0, 960), Phaser.Math.Between(0, 600), Phaser.Math.Between(1, 3), 0xffffff, 0.65);
      this.snow.push({ obj: flake, speed: Phaser.Math.FloatBetween(15, 55), drift: Phaser.Math.FloatBetween(-10, 10) });
    }
    this.frontlineText = this.add.text(480, 265, 'NORTH POLE FRONTLINE', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#f8fff8',
      stroke: '#16372a', strokeThickness: 5, letterSpacing: 3
    }).setOrigin(0.5).setAlpha(0.8);
    this.yourArmyText = this.add.text(120, 455, 'YOUR ARMY', { fontSize: '13px', color: '#236b48', fontStyle: 'bold' }).setOrigin(0.5);
    this.opponentText = this.add.text(840, 455, 'OPPONENT', { fontSize: '13px', color: '#a62e39', fontStyle: 'bold' }).setOrigin(0.5);
  }

  handleResize(width, height) {
    // Recalculate scale factor based on new dimensions
    const scaleX = width / 960;
    const scaleY = height / 600;
    const scale = Math.min(scaleX, scaleY);
    const centerX = width / 2;
    const centerY = height / 2;

    // Update camera and world bounds
    this.cameras.main.setViewport(0, 0, width, height);
    this.cameras.main.centerOn(centerX, centerY);

    // Reposition world elements proportionally
    if (this.worldBg) this.worldBg.setSize(width, height);
    if (this.hill1) { this.hill1.setPosition(180 * scaleX, 285 * scaleY); this.hill1.setSize(430 * scaleX, 150 * scaleY); }
    if (this.hill2) { this.hill2.setPosition(720 * scaleX, 280 * scaleY); this.hill2.setSize(480 * scaleX, 170 * scaleY); }
    if (this.ground) { this.ground.setPosition(0, 425 * scaleY); this.ground.setSize(width, 175 * scaleY); }
    if (this.groundLine) { this.groundLine.setPosition(0, 430 * scaleY); this.groundLine.setSize(width, 7 * scaleY); }
    const laneY = height * 0.65;
    if (this.lane) { this.lane.setPosition(centerX, laneY); this.lane.setSize(Math.min(870 * scaleX, width * 0.9), 90 * scaleY); }
    if (this.decorations) {
      for (let i = 0; i < 12; i++) {
        const baseX = 30 + i * 82;
        const x = baseX * scaleX;
        const idx = i * 4;
        if (this.decorations[idx]) { this.decorations[idx].setPosition(x, 335 * scaleY); this.decorations[idx].setScale(scale); }
        if (this.decorations[idx + 1]) { this.decorations[idx + 1].setPosition(x, 350 * scaleY); this.decorations[idx + 1].setScale(scale); }
        if (this.decorations[idx + 2]) { this.decorations[idx + 2].setPosition(x, 287 * scaleY); this.decorations[idx + 2].setScale(scale); }
        if (this.decorations[idx + 3]) { this.decorations[idx + 3].setPosition(x, 351 * scaleY); this.decorations[idx + 3].setScale(scale); }
      }
    }
    if (this.frontlineText) { this.frontlineText.setPosition(centerX, 265 * scaleY); this.frontlineText.setFontSize(`${Math.max(16, 24 * scale)}px`); }
    if (this.yourArmyText) this.yourArmyText.setPosition(120 * scaleX, 455 * scaleY);
    if (this.opponentText) this.opponentText.setPosition(width - 120 * scaleX, 455 * scaleY);

    // HUD
    const hudY = Math.min(80 * scaleY, height * 0.14);
    const statusY = height * 0.88;

    // HUD background
    if (this.hudBg) this.hudBg.destroy();
    this.hudBg = this.add.rectangle(centerX, hudY / 2, Math.min(width * 0.96, 920), Math.min(108 * scaleY, height * 0.18), 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69);

    // Title
    if (this.titleText) this.titleText.destroy();
    this.titleText = this.add.text(28 * scaleX, hudY * 0.27, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: `${Math.max(16, 24 * scale)}px`, color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: Math.max(2, 4 * scale)
    });

    // Player side (left)
    const playerX = Math.max(30 * scaleX, width * 0.03);
    if (this.goldText) this.goldText.setPosition(playerX, hudY * 0.68).setFontSize(`${Math.max(14, 20 * scale)}px`);
    if (this.playerCount) this.playerCount.setPosition(playerX, hudY * 0.88).setFontSize(`${Math.max(10, 14 * scale)}px`);
    if (this.slotName) this.slotName.setPosition(width * 0.35, hudY * 0.55).setFontSize(`${Math.max(14, 18 * scale)}px`);
    if (this.slotOdds) this.slotOdds.setPosition(width * 0.35, hudY * 0.8).setFontSize(`${Math.max(9, 11 * scale)}px`);
    if (this.spinButton?.bg) { this.spinButton.bg.setPosition(width * 0.21, hudY * 0.72).setSize(Math.max(80, 110 * scaleX), Math.max(32, 44 * scaleY)); this.spinButton.txt.setPosition(width * 0.21, hudY * 0.72).setFontSize(`${Math.max(11, 17 * scale)}px`); }
    if (this.autoButton?.bg) { this.autoButton.bg.setPosition(width * 0.21, hudY * 0.95).setSize(Math.max(80, 110 * scaleX), Math.max(20, 28 * scaleY)); this.autoButton.txt.setPosition(width * 0.21, hudY * 0.95).setFontSize(`${Math.max(9, 13 * scale)}px`); }

    // Enemy side (right)
    const enemyX = Math.min(width - 30 * scaleX, width * 0.97);
    if (this.enemyGoldText) this.enemyGoldText.setPosition(enemyX, hudY * 0.68).setFontSize(`${Math.max(14, 20 * scale)}px`);
    if (this.enemyCount) this.enemyCount.setPosition(enemyX, hudY * 0.88).setFontSize(`${Math.max(10, 14 * scale)}px`);
    if (this.enemySlotName) this.enemySlotName.setPosition(width * 0.65, hudY * 0.55).setFontSize(`${Math.max(14, 18 * scale)}px`);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(width * 0.65, hudY * 0.8).setFontSize(`${Math.max(9, 11 * scale)}px`);
    if (this.resetButton?.bg) { this.resetButton.bg.setPosition(width * 0.91, hudY * 0.95).setSize(Math.max(50, 70 * scaleX), Math.max(20, 30 * scaleY)); this.resetButton.txt.setPosition(width * 0.91, hudY * 0.95).setFontSize(`${Math.max(9, 13 * scale)}px`); }

    // Status text
    if (this.statusText) this.statusText.setPosition(centerX, statusY).setFontSize(`${Math.max(12, 17 * scale)}px`);

    // Result overlay center
    if (this.resultOverlay) this.resultOverlay.setPosition(centerX, height * 0.5);

    // Update snow positions
    for (const flake of this.snow || []) {
      if (flake.obj.y > height + 10) { flake.obj.y = -10; flake.obj.x = Phaser.Math.Between(0, width); }
    }
    
    // Resize slot machine view
    if (this.slotMachineView) {
      this.slotMachineView.resize(Math.min(440, width * 0.9), Math.min(190, height * 0.3));
      this.slotMachineView.setPosition(width / 2, Math.min(100 * (height / 600), height * 0.17));
    }
  }

  createHud() {
    this.hudBg = this.add.rectangle(480, 66, 920, 108, 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69);
    this.titleText = this.add.text(28, 18, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: 4
    });
    // Player side
    this.goldText = this.add.text(30, 52, '🪙 8', { fontSize: '20px', color: '#ffdf76', fontStyle: 'bold' });
    this.playerCount = this.add.text(30, 82, 'Your units: 0', { fontSize: '14px', color: '#e8fff0' });
    this.slotName = this.add.text(340, 47, '🎰 Ready to spin!', {
      fontSize: '18px', color: '#ffffff', fontStyle: 'bold'
    }).setOrigin(0.5);
    this.slotOdds = this.add.text(340, 74, 'The slot decides your next recruit', {
      fontSize: '11px', color: '#d5e8dc'
    }).setOrigin(0.5);
    this.spinButton = this.makeButton(200, 58, 110, 44, '🎰 SPIN', 0xb52f3e, () => this.spin());
    this.autoButton = this.makeButton(200, 110, 110, 28, 'AUTO: OFF', 0x316d4c, () => this.toggleAuto());
    // Enemy side (mirrored)
    this.enemyGoldText = this.add.text(910, 52, '🪙 8', { fontSize: '20px', color: '#ffdf76', fontStyle: 'bold' }).setOrigin(1, 0);
    this.enemyCount = this.add.text(910, 82, 'Enemy units: 0', { fontSize: '14px', color: '#ffdfe0' }).setOrigin(1, 0);
    this.enemySlotName = this.add.text(620, 47, '🎰 Waiting...', {
      fontSize: '18px', color: '#ffffff', fontStyle: 'bold'
    }).setOrigin(0.5);
    this.enemySlotOdds = this.add.text(620, 74, 'AI rolls same slot machine', {
      fontSize: '11px', color: '#f5d5d5'
    }).setOrigin(0.5);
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
    if (this.gameOver || this.slotMachineView.isSpinning || this.time.now - this.lastPlayerSpawn < BALANCE.recruitInterval) return;
    
    // Roll once for the actual unit
    const unit = rollUnit();
    
    if (this.gold < unit.cost) {
      this.statusText.setText(`Not enough gold for ${unit.name}!`);
      return;
    }
    
    this.gold -= unit.cost;
    this.updateHud();
    
    // Spin the visual slot machine with the pre-rolled unit
    this.slotMachineView.spin(unit, (resultUnit) => {
      // Recruit the exact unit that was rolled (no re-roll)
      this.spawnUnit('player', resultUnit);
      this.lastPlayerSpawn = this.time.now;
      this.statusText.setText(`${resultUnit.emoji} ${resultUnit.name} joined your army!`);
      this.updateHud();
    });
  }

  spinEnemy() {
    if (this.gameOver || this.enemySlot.spinning || this.time.now - this.lastEnemySpawn < BALANCE.recruitInterval) return;
    this.enemySlot.spin((unit) => {
      if (this.enemyGold < unit.cost) {
        return; // AI waits for gold, no status spam
      }
      this.enemyGold -= unit.cost;
      this.spawnUnit('enemy', unit);
      this.lastEnemySpawn = this.time.now;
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

  updateHud() {
    this.goldText?.setText(`🪙 ${Math.floor(this.gold)}`);
    this.enemyGoldText?.setText(`🪙 ${Math.floor(this.enemyGold)}`);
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
    // Symmetric economy
    this.gold = Math.min(BALANCE.maxGold, this.gold + BALANCE.goldPerSecond * delta / 1000);
    this.enemyGold = Math.min(BALANCE.maxGold, this.enemyGold + BALANCE.goldPerSecond * delta / 1000);
    // Symmetric recruitment: both sides use same interval and slot machine
    if (time - this.lastEnemySpawn >= BALANCE.recruitInterval) this.spinEnemy();
    if (this.auto && !this.slot.spinning && time - this.lastPlayerSpawn >= BALANCE.recruitInterval) this.spin();
    for (const unit of [...this.units]) unit.update(delta, this.units, time);
    if (this.units.length > 80) this.units = this.units.filter(u => u.alive);
    this.updateHud();
    const players = this.units.filter(u => u.alive && u.team === 'player').length;
    const enemies = this.units.filter(u => u.alive && u.team === 'enemy').length;
    if (players > 0 && enemies === 0 && time - this.lastEnemySpawn > BALANCE.victoryHoldMs) this.endBattle(true);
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
    this.enemyGold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.enemySelectedUnit = UNITS[0];
    this.autoButton.txt.setText('AUTO: OFF');
    this.resultOverlay.setVisible(false);
    this.slotName.setText('🎰 Ready to spin!');
    this.slotOdds.setText('The slot decides your next recruit');
    this.enemySlotName.setText('🎰 Waiting...');
    this.enemySlotOdds.setText('AI rolls same slot machine');
    this.statusText.setText('Spin to recruit. Your units fight automatically!');
    if (this.slotMachineView) {
      this.slotMachineView.setSpinningState(false);
    }
    this.spinEnemy(); // AI uses same slot machine
    this.updateHud();
  }

  shutdown() {
    this.slot?.destroy();
    this.enemySlot?.destroy();
    this.slotMachineView?.destroy();
    this.events.removeAllListeners();
  }
}
