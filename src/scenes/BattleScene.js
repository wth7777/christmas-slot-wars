import Phaser from 'phaser';
import { BALANCE } from '../data/balance.js';
import { UNITS, rollUnit } from '../data/units.js';
import { SlotMachine } from '../systems/SlotMachine.js';
import SlotMachineView from '../ui/SlotMachineView.js';
import BattleMinimap from '../ui/BattleMinimap.js';
import { Unit } from '../entities/Unit.js';

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.units = [];
    this.playerGold = BALANCE.startingGold;
    this.enemyGold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.enemySelectedUnit = UNITS[0];

    // Event-driven recruitment state
    this.playerSpinInProgress = false;
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;

    // Battlefield world coordinates (larger than screen)
    this.battleWorldWidth = 2400;
    this.battleWorldHeight = 500;
    this.battleWorldLeft = 0;
    this.battleWorldRight = 2400;
    this.playerBaseX = 100;
    this.enemyBaseX = 2300;
    this.laneY = 300;

    // Camera drag state
    this.isDraggingCamera = false;
    this.dragStartX = 0;
    this.dragStartScrollX = 0;

    // Layout cache
    this.layout = null;
  }

  create() {
    // Set up world bounds for camera
    this.cameras.main.setBounds(
      this.battleWorldLeft,
      0,
      this.battleWorldWidth,
      this.battleWorldHeight
    );

    // Initialize layout
    this.updateLayout();

    // Draw battlefield (world coordinates)
    this.drawBattlefield();

    // Create HUD (screen coordinates, fixed)
    this.createHud();

    // Create slot machine view (screen coordinates, fixed)
    this.createSlotMachineView();

    // Create minimap (screen coordinates, fixed)
    this.createMinimap();

    // Set up input handlers
    this.setupInput();

    // Initialize slot machines (for AI rolling only)
    this.slot = new SlotMachine(this);
    this.enemySlot = new SlotMachine(this);

    // Event listeners for slot machine display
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

    // Keyboard shortcuts
    this.input.keyboard?.on('keydown-SPACE', () => this.startPlayerSpin());
    this.input.keyboard?.on('keydown-A', () => this.toggleAuto());
    this.input.keyboard?.on('keydown-R', () => this.resetBattle());

    this.updateHud();
    this.statusText.setText('Tap SPIN to recruit your first unit!');
  }

  updateLayout() {
    const width = this.scale.width;
    const height = this.scale.height;
    const isLandscape = width > height;

    if (isLandscape) {
      this.layout = this.calculateLandscapeLayout(width, height);
    } else {
      this.layout = this.calculatePortraitLayout(width, height);
    }
  }

  calculateLandscapeLayout(width, height) {
    // Landscape: Compact HUD at top, slot machine in middle, large battlefield, minimap at bottom
    const hudHeight = Math.min(90, height * 0.14);
    const slotHeight = Math.min(180, height * 0.28);
    const minimapHeight = Math.min(60, height * 0.12);
    const slotTop = hudHeight + 4;
    const battlefieldTop = slotTop + slotHeight + 4;
    const minimapTop = height - minimapHeight;
    const battlefieldHeight = minimapTop - battlefieldTop;

    return {
      width,
      height,
      isLandscape: true,
      hud: { x: 0, y: 0, width, height: hudHeight },
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(440, width * 0.9), height: slotHeight },
      battlefield: { x: 0, y: battlefieldTop, width, height: battlefieldHeight },
      minimap: { x: 0, y: minimapTop, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battlefieldTop, width, height: battlefieldHeight }
    };
  }

  calculatePortraitLayout(width, height) {
    // Portrait: Stack vertically - HUD, slot machine, battlefield, minimap
    const hudHeight = Math.min(100, height * 0.15);
    const slotHeight = Math.min(160, height * 0.22);
    const minimapHeight = Math.min(50, height * 0.1);
    const slotTop = hudHeight + 4;
    const battlefieldTop = slotTop + slotHeight + 4;
    const minimapTop = height - minimapHeight;
    const battlefieldHeight = minimapTop - battlefieldTop;

    return {
      width,
      height,
      isLandscape: false,
      hud: { x: 0, y: 0, width, height: hudHeight },
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(400, width * 0.95), height: slotHeight },
      battlefield: { x: 0, y: battlefieldTop, width, height: battlefieldHeight },
      minimap: { x: 0, y: minimapTop, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battlefieldTop, width, height: battlefieldHeight }
    };
  }

  handleResize(gameSize) {
    this.updateLayout();
    this.repositionUI();
    this.updateCameraViewport();
  }

  repositionUI() {
    if (!this.layout) return;

    const { hud, slotMachine, battlefield, minimap } = this.layout;

    // Reposition HUD elements
    this.repositionHUD(hud);

    // Reposition slot machine view
    if (this.slotMachineView) {
      this.slotMachineView.resize(slotMachine.width, slotMachine.height);
      this.slotMachineView.setPosition(slotMachine.x, slotMachine.y);
    }

    // Reposition battlefield graphics (world coordinates don't change, but camera viewport does)
    this.repositionBattlefield(battlefield);

    // Reposition minimap
    if (this.minimap) {
      this.minimap.setPosition(minimap.x, minimap.y);
      this.minimap.setSize(minimap.width, minimap.height);
    }

    // Reposition status text and overlays
    this.repositionOverlays();
  }

  repositionHUD(hud) {
    const centerX = hud.width / 2;
    const leftX = Math.max(20, hud.width * 0.02);
    const rightX = Math.min(hud.width - 20, hud.width * 0.98);

    // HUD background
    if (this.hudBg) this.hudBg.destroy();
    this.hudBg = this.add.rectangle(centerX, hud.height / 2, Math.min(hud.width * 0.98, 920), Math.min(hud.height, 100), 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69).setScrollFactor(0);

    // Title
    if (this.titleText) this.titleText.destroy();
    this.titleText = this.add.text(20, hud.height * 0.2, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: `${Math.max(14, Math.min(24, hud.height * 0.4))}px`, color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: Math.max(2, Math.min(4, hud.height * 0.05))
    }).setScrollFactor(0);

    // Player side (left)
    const playerGoldY = hud.height * 0.6;
    const playerCountY = hud.height * 0.85;
    const slotInfoY = hud.height * 0.45;

    if (this.goldText) this.goldText.setPosition(leftX, playerGoldY).setFontSize(`${Math.max(12, Math.min(20, hud.height * 0.3))}px`).setScrollFactor(0);
    if (this.playerCount) this.playerCount.setPosition(leftX, playerCountY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.2))}px`).setScrollFactor(0);
    if (this.slotName) this.slotName.setPosition(centerX * 0.7, slotInfoY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`).setScrollFactor(0);
    if (this.slotOdds) this.slotOdds.setPosition(centerX * 0.7, hud.height * 0.75).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`).setScrollFactor(0);
    if (this.spinButton?.bg) { this.spinButton.bg.setPosition(centerX * 0.35, hud.height * 0.65).setSize(Math.max(70, 100 * (hud.width / 960)), Math.max(28, 40 * (hud.height / 90))).setScrollFactor(0); this.spinButton.txt.setPosition(centerX * 0.35, hud.height * 0.65).setFontSize(`${Math.max(10, Math.min(17, hud.height * 0.2))}px`).setScrollFactor(0); }
    if (this.autoButton?.bg) { this.autoButton.bg.setPosition(centerX * 0.35, hud.height * 0.9).setSize(Math.max(70, 100 * (hud.width / 960)), Math.max(18, 25 * (hud.height / 90))).setScrollFactor(0); this.autoButton.txt.setPosition(centerX * 0.35, hud.height * 0.9).setFontSize(`${Math.max(8, Math.min(13, hud.height * 0.15))}px`).setScrollFactor(0); }

    // Enemy side (right)
    if (this.enemyGoldText) this.enemyGoldText.setPosition(rightX, playerGoldY).setFontSize(`${Math.max(12, Math.min(20, hud.height * 0.3))}px`).setScrollFactor(0);
    if (this.enemyCount) this.enemyCount.setPosition(rightX, playerCountY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.2))}px`).setScrollFactor(0);
    if (this.enemySlotName) this.enemySlotName.setPosition(centerX * 1.3, slotInfoY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`).setScrollFactor(0);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(centerX * 1.3, hud.height * 0.75).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`).setScrollFactor(0);
    if (this.resetButton?.bg) { this.resetButton.bg.setPosition(rightX - 35, hud.height * 0.9).setSize(Math.max(40, 60 * (hud.width / 960)), Math.max(18, 25 * (hud.height / 90))).setScrollFactor(0); this.resetButton.txt.setPosition(rightX - 35, hud.height * 0.9).setFontSize(`${Math.max(8, Math.min(13, hud.height * 0.15))}px`).setScrollFactor(0); }
  }

  repositionBattlefield(battlefield) {
    // Update camera viewport to battlefield area
    this.updateCameraViewport();

    // Reposition world background to cover battlefield area in screen space
    // Note: World graphics are in world coordinates, camera handles the view
    // We only need to update the camera viewport
  }

  repositionOverlays() {
    if (!this.layout) return;
    const { width, height, battlefield } = this.layout;

    // Status text above battlefield
    if (this.statusText) {
      this.statusText.setPosition(width / 2, battlefield.y + 20).setScrollFactor(0);
    }

    // Result overlay centered in battlefield
    if (this.resultOverlay) {
      this.resultOverlay.setPosition(width / 2, battlefield.y + battlefield.height / 2).setScrollFactor(0);
    }

    // Frontline text in world coordinates (center of world)
    if (this.frontlineText) {
      this.frontlineText.setPosition(this.battleWorldWidth / 2, this.laneY - 80);
    }

    // Army labels in world coordinates
    if (this.yourArmyText) {
      this.yourArmyText.setPosition(this.playerBaseX, this.laneY + 80);
    }
    if (this.opponentText) {
      this.opponentText.setPosition(this.enemyBaseX, this.laneY + 80);
    }
  }

  updateCameraViewport() {
    if (!this.layout) return;
    const { cameraViewport } = this.layout;
    this.cameras.main.setViewport(cameraViewport.x, cameraViewport.y, cameraViewport.width, cameraViewport.height);
  }

  createHud() {
    // HUD elements are created in repositionHUD, but we need initial references
    this.goldText = this.add.text(0, 0, '').setOrigin(0, 0.5).setScrollFactor(0);
    this.playerCount = this.add.text(0, 0, '').setOrigin(0, 0.5).setScrollFactor(0);
    this.enemyGoldText = this.add.text(0, 0, '').setOrigin(1, 0.5).setScrollFactor(0);
    this.enemyCount = this.add.text(0, 0, '').setOrigin(1, 0.5).setScrollFactor(0);
    this.slotName = this.add.text(0, 0, '').setOrigin(0.5).setScrollFactor(0);
    this.slotOdds = this.add.text(0, 0, '').setOrigin(0.5).setScrollFactor(0);
    this.enemySlotName = this.add.text(0, 0, '').setOrigin(0.5).setScrollFactor(0);
    this.enemySlotOdds = this.add.text(0, 0, '').setOrigin(0.5).setScrollFactor(0);
    this.statusText = this.add.text(0, 0, '', { fontSize: '16px', color: '#173d32', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 3 }).setOrigin(0.5).setScrollFactor(0);

    this.spinButton = this.makeButton(0, 0, 100, 40, '🎰 SPIN', 0xb52f3e, () => this.startPlayerSpin());
    this.autoButton = this.makeButton(0, 0, 100, 25, 'AUTO: OFF', 0x316d4c, () => this.toggleAuto());
    this.resetButton = this.makeButton(0, 0, 60, 25, 'RESET', 0x52645e, () => this.resetBattle());

    this.resultOverlay = this.add.container(0, 0).setDepth(200).setVisible(false).setScrollFactor(0);
    const panel = this.add.rectangle(0, 0, 400, 170, 0x09231d, 0.96).setStrokeStyle(4, 0xd8bd69);
    this.resultText = this.add.text(0, -25, '', { fontSize: '30px', color: '#ffe6a1', fontStyle: 'bold' }).setOrigin(0.5);
    this.resultSub = this.add.text(0, 25, '', { fontSize: '14px', color: '#ffffff' }).setOrigin(0.5);
    const again = this.makeButton(0, 65, 140, 35, 'PLAY AGAIN', 0xb52f3e, () => this.resetBattle(), this.resultOverlay);
    this.resultOverlay.add([panel, this.resultText, this.resultSub]);
  }

  createSlotMachineView() {
    const { slotMachine } = this.layout;
    this.slotMachineView = new SlotMachineView(this, slotMachine.x, slotMachine.y, {
      width: slotMachine.width,
      height: slotMachine.height
    });
    this.slotMachineView.setDepth(150);
    this.slotMachineView.setScrollFactor(0);
    this.slotMachineView.setSpinCallback(() => this.startPlayerSpin());
  }

  createMinimap() {
    const { minimap } = this.layout;
    this.minimap = new BattleMinimap(this, minimap.x, minimap.y, minimap.width, minimap.height, this.battleWorldWidth);
  }

  setupInput() {
    // Camera drag on battlefield area
    this.input.on('pointerdown', (pointer) => {
      if (!this.layout) return;
      const { battlefield } = this.layout;
      // Check if pointer is in battlefield area (accounting for camera viewport offset)
      if (pointer.y >= battlefield.y && pointer.y <= battlefield.y + battlefield.height) {
        this.isDraggingCamera = true;
        this.dragStartX = pointer.x;
        this.dragStartScrollX = this.cameras.main.scrollX;
      }
    });

    this.input.on('pointermove', (pointer) => {
      if (this.isDraggingCamera) {
        const deltaX = pointer.x - this.dragStartX;
        // Invert: dragging right moves camera left (world moves right)
        const targetScrollX = this.dragStartScrollX - deltaX;
        this.cameras.main.scrollX = Phaser.Math.Clamp(
          targetScrollX,
          this.battleWorldLeft,
          this.battleWorldRight - this.cameras.main.width
        );
      }
    });

    this.input.on('pointerup', () => {
      this.isDraggingCamera = false;
    });

    this.input.on('pointerupoutside', () => {
      this.isDraggingCamera = false;
    });
  }

  drawBattlefield() {
    // World background - covers entire world width
    this.worldBg = this.add.rectangle(this.battleWorldWidth / 2, this.battleWorldHeight / 2, this.battleWorldWidth, this.battleWorldHeight, 0x173d32).setOrigin(0.5).setDepth(0);

    // Snowy horizon hills (world coordinates)
    this.hill1 = this.add.ellipse(400, 180, 800, 250, 0x214b3b).setDepth(1);
    this.hill2 = this.add.ellipse(1600, 180, 900, 280, 0x214b3b).setDepth(1);

    // Ground
    this.ground = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 50, this.battleWorldWidth, 200, 0xe8f4ed).setOrigin(0.5).setDepth(2);
    this.groundLine = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 45, this.battleWorldWidth, 7, 0xd6e9e1).setOrigin(0.5).setDepth(3);

    // Lane (battle path)
    this.lane = this.add.rectangle(this.battleWorldWidth / 2, this.laneY, this.battleWorldWidth - 100, 90, 0xc6d9d1).setOrigin(0.5).setDepth(4);
    this.lane.setStrokeStyle(3, 0xffffff, 0.55);

    // Decorations along the lane (world coordinates)
    this.decorations = [];
    for (let i = 0; i < 30; i++) {
      const x = 50 + i * 78;
      const tri1 = this.add.triangle(x, this.laneY - 60, 0, -40, -20, 0, 20, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const tri2 = this.add.triangle(x, this.laneY - 45, 0, -40, -24, 0, 24, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const circle1 = this.add.circle(x, this.laneY - 68, 4, 0xf4f6ef).setDepth(5);
      const circle2 = this.add.circle(x, this.laneY + 56, 4, 0xd6b24e).setDepth(5);
      this.decorations.push(tri1, tri2, circle1, circle2);
    }

    // Falling snow (world coordinates, but we'll update them in update)
    this.snow = [];
    for (let i = 0; i < 100; i++) {
      const flake = this.add.circle(Phaser.Math.Between(0, this.battleWorldWidth), Phaser.Math.Between(0, this.battleWorldHeight), Phaser.Math.Between(1, 3), 0xffffff, 0.65).setDepth(6);
      this.snow.push({ obj: flake, speed: Phaser.Math.FloatBetween(15, 55), drift: Phaser.Math.FloatBetween(-10, 10) });
    }

    // Frontline text (world coordinates)
    this.frontlineText = this.add.text(this.battleWorldWidth / 2, this.laneY - 80, 'NORTH POLE FRONTLINE', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#f8fff8',
      stroke: '#16372a', strokeThickness: 5, letterSpacing: 3
    }).setOrigin(0.5).setAlpha(0.8).setDepth(7);

    // Army labels (world coordinates)
    this.yourArmyText = this.add.text(this.playerBaseX, this.laneY + 80, 'YOUR ARMY', { fontSize: '13px', color: '#236b48', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);
    this.opponentText = this.add.text(this.enemyBaseX, this.laneY + 80, 'OPPONENT', { fontSize: '13px', color: '#a62e39', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);

    // Base markers (visual indicators at base positions)
    this.playerBaseMarker = this.add.rectangle(this.playerBaseX, this.laneY, 30, 120, 0x33cc66, 0.5).setStrokeStyle(3, 0x33cc66).setDepth(8);
    this.enemyBaseMarker = this.add.rectangle(this.enemyBaseX, this.laneY, 30, 120, 0xff4444, 0.5).setStrokeStyle(3, 0xff4444).setDepth(8);
  }

  makeButton(x, y, w, h, label, color, callback, parent = this) {
    const bg = this.add.rectangle(x, y, w, h, color).setStrokeStyle(2, 0xf4dfaa).setInteractive({ useHandCursor: true }).setScrollFactor(0);
    const txt = this.add.text(x, y, label, { fontSize: h < 36 ? '13px' : '17px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setScrollFactor(0);
    bg.on('pointerdown', callback);
    bg.on('pointerover', () => bg.setAlpha(0.82));
    bg.on('pointerout', () => bg.setAlpha(1));
    if (parent !== this) {
      bg.x = x; bg.y = y; txt.x = x; txt.y = y;
      parent.add([bg, txt]);
    }
    return { bg, txt };
  }

  // ==================== RECRUITMENT SYSTEM ====================

  startPlayerSpin() {
    if (this.gameOver || this.slotMachineView.isSpinning) return;
    if (this.playerSpinInProgress) return;

    // Roll once for the actual unit
    const unit = rollUnit();

    if (this.playerGold < unit.cost) {
      this.statusText.setText(`Not enough gold for ${unit.name}!`);
      return;
    }

    this.playerSpinInProgress = true;
    this.playerGold -= unit.cost;
    this.updateHud();

    // Spin the visual slot machine with the pre-rolled unit
    this.slotMachineView.spin(unit, (resultUnit) => {
      try {
        // Recruit the exact unit that was rolled (no re-roll)
        this.recruitPlayerUnit(resultUnit);
      } finally {
        this.playerSpinInProgress = false;
      }
    });
  }

  recruitPlayerUnit(unit) {
    if (!unit) return;

    this.spawnPlayerUnit(unit);
    this.statusText.setText(`${unit.emoji} ${unit.name} joined your army!`);
    this.updateHud();

    // One successful player recruitment creates one AI opportunity
    this.grantAISpawnOpportunity();
  }

  grantAISpawnOpportunity() {
    // Never accumulate AI spawn opportunities
    if (this.aiSpawnPending) return;

    this.pendingAIUnit = rollUnit();
    this.aiSpawnPending = true;
    this.tryAISpawn();
  }

  tryAISpawn() {
    if (!this.aiSpawnPending || !this.pendingAIUnit) return;

    const unit = this.pendingAIUnit;

    if (this.enemyGold < unit.cost) {
      // Keep the pending opportunity, will retry when gold changes
      return;
    }

    this.enemyGold -= unit.cost;
    this.spawnEnemyUnit(unit);
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;
    this.updateHud();
  }

  spawnPlayerUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'player').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'player', definition, this.playerBaseX, y);
    this.units.push(unit);
    this.updateHud();
    return unit;
  }

  spawnEnemyUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'enemy').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'enemy', definition, this.enemyBaseX, y);
    this.units.push(unit);
    this.updateHud();
    return unit;
  }

  toggleAuto() {
    this.auto = !this.auto;
    this.autoButton.txt.setText(`AUTO: ${this.auto ? 'ON' : 'OFF'}`);
  }

  updateHud() {
    this.goldText?.setText(`🪙 ${Math.floor(this.playerGold)}`);
    this.enemyGoldText?.setText(`🪙 ${Math.floor(this.enemyGold)}`);
    this.playerCount?.setText(`Your units: ${this.units.filter(u => u.alive && u.team === 'player').length}`);
    this.enemyCount?.setText(`Enemy units: ${this.units.filter(u => u.alive && u.team === 'enemy').length}`);
    if (this.spinButton) {
      const affordable = this.playerGold >= (this.selectedUnit?.cost || 1);
      this.spinButton.bg.setAlpha(affordable && !this.gameOver ? 1 : 0.55);
    }
  }

  update(time, delta) {
    if (this.gameOver) return;

    // Update snow (world coordinates)
    for (const flake of this.snow || []) {
      flake.obj.y += flake.speed * delta / 1000;
      flake.obj.x += flake.drift * delta / 1000;
      if (flake.obj.y > this.battleWorldHeight + 10) {
        flake.obj.y = -10;
        flake.obj.x = Phaser.Math.Between(0, this.battleWorldWidth);
      }
    }

    // Symmetric economy
    this.playerGold = Math.min(BALANCE.maxGold, this.playerGold + BALANCE.goldPerSecond * delta / 1000);
    this.enemyGold = Math.min(BALANCE.maxGold, this.enemyGold + BALANCE.goldPerSecond * delta / 1000);

    // Try AI spawn if gold became available
    if (this.aiSpawnPending) {
      this.tryAISpawn();
    }

    // Auto-spawn for player
    if (this.auto && !this.slotMachineView.isSpinning && !this.playerSpinInProgress && time - this.lastPlayerSpawn >= BALANCE.recruitInterval) {
      this.startPlayerSpin();
      this.lastPlayerSpawn = time;
    }

    // Update units
    for (const unit of [...this.units]) unit.update(delta, this.units, time);
    if (this.units.length > 100) this.units = this.units.filter(u => u.alive);

    this.updateHud();

    // Update minimap with current unit positions
    if (this.minimap) {
      this.minimap.draw(this.units, this.playerBaseX, this.enemyBaseX, this.cameras.main);
    }

    // Victory/Defeat conditions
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
    this.playerGold = BALANCE.startingGold;
    this.enemyGold = BALANCE.startingGold;
    this.lastPlayerSpawn = 0;
    this.lastEnemySpawn = 0;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.enemySelectedUnit = UNITS[0];
    this.playerSpinInProgress = false;
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;

    this.autoButton.txt.setText('AUTO: OFF');
    this.resultOverlay.setVisible(false);
    this.slotName.setText('🎰 Ready to spin!');
    this.slotOdds.setText('The slot decides your next recruit');
    this.enemySlotName.setText('🎰 Waiting...');
    this.enemySlotOdds.setText('AI rolls same slot machine');
    this.statusText.setText('Tap SPIN to recruit your first unit!');

    if (this.slotMachineView) {
      this.slotMachineView.setSpinningState(false);
    }

    // Camera back to center
    this.cameras.main.scrollX = (this.battleWorldWidth - this.cameras.main.width) / 2;

    this.updateHud();
  }

  shutdown() {
    this.slot?.destroy();
    this.enemySlot?.destroy();
    this.slotMachineView?.destroy();
    this.minimap?.destroy();
    this.events.removeAllListeners();
  }
}