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

    // Base positions at opposite ends
    this.playerBaseX = 100;
    this.enemyBaseX = 2300;

    // Spawn positions slightly in front of bases
    this.playerSpawnX = this.playerBaseX + 80;
    this.enemySpawnX = this.enemyBaseX - 80;

    this.laneY = 250;

    // Camera follow state
    this.cameraFollowTarget = null;
    this.cameraFollowSpeed = 0.08; // Smooth follow speed

    // Camera drag state
    this.isDraggingCamera = false;
    this.dragStartX = 0;
    this.dragStartScrollX = 0;

    // Camera manual control cooldown (prevents auto-follow from immediately overriding user input)
    this.cameraManualControlUntil = 0;
    this.cameraManualCooldownMs = 2000; // 2 seconds after manual control

    // Layout cache - single source of truth
    this.layout = null;
    this._layoutInitialized = false;

    // UI element references (created once, repositioned on resize)
    this.hudBg = null;
    this.titleText = null;
    this.goldText = null;
    this.playerCount = null;
    this.enemyGoldText = null;
    this.enemyCount = null;
    this.slotName = null;
    this.slotOdds = null;
    this.enemySlotName = null;
    this.enemySlotOdds = null;
    this.statusText = null;
    this.autoButton = null;
    this.resetButton = null;
    this.resultOverlay = null;
    this.resultText = null;
    this.resultSub = null;
    this.slotMachineView = null;
    this.minimap = null;

    // Camera references
    this.battlefieldCamera = null;
    this.uiCamera = null;

    // World graphics (created once)
    this.fullScreenBg = null;
    this.worldBg = null;
    this.hill1 = null;
    this.hill2 = null;
    this.ground = null;
    this.groundLine = null;
    this.lane = null;
    this.decorations = null;
    this.snow = null;
    this.frontlineText = null;
    this.yourArmyText = null;
    this.opponentText = null;
    this.playerBaseMarker = null;
    this.enemyBaseMarker = null;
  }

  create() {
    // ========== SET UP TWO CAMERAS ==========
    
    // Main camera = Battlefield Camera (scrolls, limited to battlefield area)
    this.battlefieldCamera = this.cameras.main;
    this.battlefieldCamera.setName('BattlefieldCamera');
    this.battlefieldCamera.setBounds(
      this.battleWorldLeft,
      0,
      this.battleWorldWidth,
      this.battleWorldHeight
    );

    // Create UI Camera (covers full canvas, fixed, no scroll)
    this.uiCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCamera.setName('UICamera');
    this.uiCamera.setScroll(0, 0); // Fixed position, no scroll
    
    // Initialize layout FIRST - before creating any UI
    this.updateLayout();
    this._layoutInitialized = true;

    // CRITICAL: Center battlefield camera on world middle initially
    this.battlefieldCamera.scrollX = (this.battleWorldWidth - this.battlefieldCamera.width) / 2;

    // Draw battlefield (world coordinates) - on battlefield camera
    this.drawBattlefield();

    // Create HUD (screen coordinates, fixed) - on UI camera
    this.createHud();

    // Create slot machine view (screen coordinates, fixed) - on UI camera
    this.createSlotMachineView();

    // Create minimap (screen coordinates, fixed) - on UI camera
    this.createMinimap();

    // Set up camera ignore lists AFTER creating all objects
    this.setupCameraIgnore();

    // Set up input handlers with proper priority
    this.setupInput();

    // Handle orientation change - give browser time to settle (multiple passes)
    window.addEventListener('orientationchange', () => {
      // First quick pass
      setTimeout(() => this.forceLayoutRefresh(), 50);
      // Second pass after browser finishes adjusting viewport
      setTimeout(() => this.forceLayoutRefresh(), 300);
      // Third pass to be safe
      setTimeout(() => this.forceLayoutRefresh(), 600);
    });

    // Also listen to visualViewport for mobile browser UI changes (address bar, etc.)
    // Debounce to avoid excessive layout refreshes
    let vvDebounceTimer = 0;
    const vvDebouncedRefresh = () => {
      clearTimeout(vvDebounceTimer);
      vvDebounceTimer = setTimeout(() => {
        if (this._layoutInitialized && this.scene && this.scene.sys && this.scene.sys.settings.active) {
          this.forceLayoutRefresh();
        }
      }, 50);
    };
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', vvDebouncedRefresh);
      window.visualViewport.addEventListener('scroll', vvDebouncedRefresh);
    }

    // Fallback: window resize listener (catches cases where Phaser resize doesn't fire)
    let winResizeDebounceTimer = 0;
    const winResizeDebouncedRefresh = () => {
      clearTimeout(winResizeDebounceTimer);
      winResizeDebounceTimer = setTimeout(() => {
        if (this._layoutInitialized && this.scene && this.scene.sys && this.scene.sys.settings.active) {
          this.forceLayoutRefresh();
        }
      }, 50);
    };
    window.addEventListener('resize', winResizeDebouncedRefresh);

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

  setupCameraIgnore() {
    // Battlefield camera ignores UI elements
    const uiElements = [
      this.hudBg, this.titleText, this.goldText, this.playerCount,
      this.enemyGoldText, this.enemyCount, this.slotName, this.slotOdds,
      this.enemySlotName, this.enemySlotOdds, this.statusText,
      this.autoButton?.bg, this.autoButton?.txt,
      this.resetButton?.bg, this.resetButton?.txt,
      this.resultOverlay,
      this.slotMachineView,
      this.minimap?.graphics,
      this.minimap?.hitZone
    ].filter(Boolean);

    this.battlefieldCamera.ignore(uiElements);

    // UI camera ignores battlefield world objects
    const worldElements = [
      this.worldBg, this.hill1, this.hill2, this.ground, this.groundLine,
      this.lane, ...(this.decorations || []), ...(this.snow || []),
      this.frontlineText, this.yourArmyText, this.opponentText,
      this.playerBaseMarker, this.enemyBaseMarker,
      this.playerBaseMarker, this.enemyBaseMarker
    ].filter(Boolean);

    // Also ignore all unit containers
    this.units.forEach(unit => {
      if (unit.container) {
        this.uiCamera.ignore(unit.container);
      }
    });

    this.uiCamera.ignore(worldElements.filter(Boolean));
  }

  // Use Phaser's scale dimensions directly (RESIZE mode already handles device pixels correctly)
  getCanvasSize() {
    return { width: this.scale.width, height: this.scale.height };
  }

  updateLayout() {
    const { width, height } = this.getCanvasSize();
    const isLandscape = width > height;

    if (isLandscape) {
      this.layout = this.calculateLandscapeLayout(width, height);
    } else {
      this.layout = this.calculatePortraitLayout(width, height);
    }

    // Layout diagnostics
    console.log('[Layout]', {
      canvasWidth: width,
      canvasHeight: height,
      orientation: width > height ? 'landscape' : 'portrait',
      hud: this.layout.hud,
      slotMachine: this.layout.slotMachine,
      battlefield: this.layout.battlefield,
      minimap: this.layout.minimap,
      cameraViewport: this.layout.cameraViewport,
      cameraScrollX: this.battlefieldCamera.scrollX,
      cameraWidth: this.battlefieldCamera.width,
      cameraHeight: this.battlefieldCamera.height
    });

    // Verify all sections fit within canvas
    this.validateLayout(width, height);
  }

  validateLayout(canvasWidth, canvasHeight) {
    const sections = [
      { name: 'hud', bounds: this.layout.hud },
      { name: 'slotMachine', bounds: this.layout.slotMachine },
      { name: 'battlefield', bounds: this.layout.battlefield },
      { name: 'minimap', bounds: this.layout.minimap }
    ];

    for (const section of sections) {
      const b = section.bounds;
      if (b.x < 0 || b.y < 0 || b.x + b.width > canvasWidth || b.y + b.height > canvasHeight) {
        console.warn(`[Layout] ${section.name} out of bounds:`, b, 'canvas:', canvasWidth, 'x', canvasHeight);
      }
    }
  }

  calculateLandscapeLayout(width, height) {
    // Landscape: HUD top, slot machine, GAP, battlefield LARGE, minimap bottom
    // For mobile landscape (e.g., 844x390): compact HUD, smaller slot, large battlefield, visible minimap
    const gap = 8;

    // Target heights for ~390px mobile landscape:
    // HUD ~44px, Slot ~110px, Gap 8px, Minimap ~50px, Battlefield = rest
    let hudHeight = Math.min(50, Math.max(40, height * 0.11));
    let slotHeight = Math.min(120, Math.max(100, height * 0.28));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.13));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12; // gap + 4

    // Scale down if too tall, prioritize battlefield
    if (totalFixed > height * 0.9) {
      const scale = (height * 0.9) / totalFixed;
      hudHeight = Math.max(36, hudHeight * scale);
      slotHeight = Math.max(90, slotHeight * scale);
      minimapHeight = Math.max(40, minimapHeight * scale);
    }

    const slotTop = hudHeight + 4;
    const battleY = slotTop + slotHeight + 8; // 8px gap
    const battleH = Math.max(180, height - battleY - minimapHeight);

    return {
      width,
      height,
      isLandscape: true,
      hud: { x: 0, y: 0, width, height: hudHeight },
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(380, width * 0.88), height: slotHeight },
      battlefield: { x: 0, y: battleY, width, height: Math.max(180, height - battleY - minimapHeight) },
      minimap: { x: 0, y: height - minimapHeight, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battleY, width, height: battleH }
    };
  }

  calculatePortraitLayout(width, height) {
    // Portrait: Stack vertically - HUD, slot machine (taller), GAP, battlefield, minimap bottom
    const gap = 8;

    // Target heights for ~844px portrait:
    // HUD ~70px, Slot ~160px, Gap 8px, Minimap ~50px, Battlefield = rest
    let hudHeight = Math.min(80, Math.max(60, height * 0.09));
    let slotHeight = Math.min(170, Math.max(140, height * 0.19));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.06));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12; // gap + 4

    if (totalFixed > height * 0.88) {
      const scale = (height * 0.88) / totalFixed;
      hudHeight = Math.max(50, hudHeight * scale);
      slotHeight = Math.max(120, slotHeight * scale);
      minimapHeight = Math.max(40, minimapHeight * scale);
    }

    const slotTop = hudHeight + 4;
    const battleY = slotTop + slotHeight + 8;
    const battleH = Math.max(200, height - battleY - minimapHeight);

    return {
      width,
      height,
      isLandscape: false,
      hud: { x: 0, y: 0, width, height: hudHeight },
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(400, width * 0.95), height: slotHeight },
      battlefield: { x: 0, y: battleY, width, height: Math.max(200, height - battleY - minimapHeight) },
      minimap: { x: 0, y: height - minimapHeight, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battleY, width, height: battleH }
    };
  }

  forceLayoutRefresh() {
    if (!this._layoutInitialized) return;
    this.updateLayout();
    this.repositionUI();
    this.updateCameraViewport();
    // Keep camera looking at valid position
    if (this.battlefieldCamera) {
      this.battlefieldCamera.scrollX = Phaser.Math.Clamp(
        this.battlefieldCamera.scrollX,
        this.battleWorldLeft,
        this.battleWorldRight - this.battlefieldCamera.width
      );
    }
  }

  handleResize(gameSize) {
    if (!this._layoutInitialized) return;

    // Update UI camera size to match new canvas size
    if (this.uiCamera) {
      this.uiCamera.setSize(this.scale.width, this.scale.height);
    }

    this.forceLayoutRefresh();

    console.log('[Layout]', {
      width: this.scale.width,
      height: this.scale.height,
      cameraViewport: this.layout.cameraViewport,
      battlefieldHeight: this.layout.battlefield.height,
      cameraScrollX: this.battlefieldCamera.scrollX
    });
  }

  repositionUI() {
    if (!this.layout) return;

    const { hud, slotMachine, battlefield, minimap } = this.layout;

    // Update full-screen background to cover new canvas size
    if (this.fullScreenBg) {
      this.fullScreenBg.setDisplaySize(this.scale.width, this.scale.height);
    }

    // Reposition HUD elements (reuse existing, don't recreate)
    this.repositionHUD(hud);

    // Reposition slot machine view
    if (this.slotMachineView) {
      this.slotMachineView.resize(slotMachine.width, slotMachine.height, this.layout.isLandscape);
      this.slotMachineView.setPosition(slotMachine.x, slotMachine.y);
    }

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
    const leftX = Math.max(16, hud.width * 0.02);
    const rightX = Math.min(hud.width - 16, hud.width * 0.98);

    // HUD background - update position/size, don't recreate
    if (this.hudBg) {
      this.hudBg.setPosition(centerX, hud.height / 2);
      this.hudBg.setSize(Math.min(hud.width * 0.98, 920), Math.min(hud.height, 100));
    }

    // Title - top left, small
    if (this.titleText) {
      this.titleText.setPosition(leftX, Math.max(14, hud.height * 0.15));
      this.titleText.setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.25))}px`);
    }

    // Layout depends on orientation
    if (this.layout.isLandscape) {
      this.repositionHUDLandscape(hud, leftX, rightX, centerX);
    } else {
      this.repositionHUDPortrait(hud, leftX, rightX, centerX);
    }
  }

  repositionHUDLandscape(hud, leftX, rightX, centerX) {
    // Landscape: compact horizontal layout
    // Player gold: top-left
    // Enemy gold: top-right
    // AUTO button: left side, middle
    // RESET button: right side, middle
    // Slot info: center area

    const goldY = hud.height * 0.35;
    const countY = hud.height * 0.65;
    const slotInfoY = hud.height * 0.35;
    const btnY = hud.height * 0.75;

    if (this.goldText) this.goldText.setPosition(leftX, goldY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.3))}px`);
    if (this.playerCount) this.playerCount.setPosition(leftX, countY).setFontSize(`${Math.max(9, Math.min(12, hud.height * 0.2))}px`);
    if (this.slotName) this.slotName.setPosition(centerX, slotInfoY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.25))}px`);
    if (this.slotOdds) this.slotOdds.setPosition(centerX, hud.height * 0.6).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.15))}px`);

    const btnWidth = Math.max(60, 85 * (hud.width / 960));
    const btnHeight = Math.max(22, 30 * (hud.height / 90));

    // Auto button - left side
    if (this.autoButton?.bg) {
      this.autoButton.bg.setPosition(centerX * 0.3, btnY).setSize(btnWidth, btnHeight);
      this.autoButton.txt.setPosition(centerX * 0.3, btnY).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`);
    }

    // Enemy side (right)
    if (this.enemyGoldText) this.enemyGoldText.setPosition(rightX, goldY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.3))}px`).setOrigin(1, 0.5);
    if (this.enemyCount) this.enemyCount.setPosition(rightX, countY).setFontSize(`${Math.max(9, Math.min(12, hud.height * 0.2))}px`).setOrigin(1, 0.5);
    if (this.enemySlotName) this.enemySlotName.setPosition(centerX * 1.7, slotInfoY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.25))}px`);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(centerX * 1.7, hud.height * 0.6).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.15))}px`);

    // Reset button - right side
    if (this.resetButton?.bg) {
      this.resetButton.bg.setPosition(rightX - 30, btnY).setSize(Math.max(35, 50 * (hud.width / 960)), btnHeight);
      this.resetButton.txt.setPosition(rightX - 30, btnY).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`);
    }
  }

  repositionHUDPortrait(hud, leftX, rightX, centerX) {
    // Portrait: vertical stack with clear separation
    // Title at top
    // Player gold + count on left
    // Enemy gold + count on right
    // Slot info in middle
    // AUTO button below slot info (left)
    // RESET button below enemy gold (right)

    const titleY = hud.height * 0.12;
    const goldY = hud.height * 0.35;
    const countY = hud.height * 0.55;
    const slotInfoY = hud.height * 0.35;
    const btnY = hud.height * 0.8;

    // Title
    if (this.titleText) {
      this.titleText.setPosition(centerX, titleY);
      this.titleText.setFontSize(`${Math.max(13, Math.min(20, hud.height * 0.3))}px`);
    }

    // Player side (left)
    if (this.goldText) this.goldText.setPosition(leftX, goldY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`);
    if (this.playerCount) this.playerCount.setPosition(leftX, countY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`);
    if (this.slotName) this.slotName.setPosition(centerX, slotInfoY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.22))}px`);
    if (this.slotOdds) this.slotOdds.setPosition(centerX, hud.height * 0.5).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.14))}px`);

    // Enemy side (right)
    if (this.enemyGoldText) this.enemyGoldText.setPosition(rightX, goldY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`).setOrigin(1, 0.5);
    if (this.enemyCount) this.enemyCount.setPosition(rightX, countY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`).setOrigin(1, 0.5);
    if (this.enemySlotName) this.enemySlotName.setPosition(centerX, hud.height * 0.65).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.22))}px`);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(centerX, hud.height * 0.75).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.14))}px`);

    // Buttons at bottom
    const btnWidth = Math.max(70, 100 * (hud.width / 960));
    const btnHeight = Math.max(28, 36 * (hud.height / 90));

    // Auto button - left bottom
    if (this.autoButton?.bg) {
      this.autoButton.bg.setPosition(leftX + btnWidth / 2 + 10, btnY).setSize(btnWidth, btnHeight);
      this.autoButton.txt.setPosition(leftX + btnWidth / 2 + 10, btnY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`);
    }

    // Reset button - right bottom
    if (this.resetButton?.bg) {
      this.resetButton.bg.setPosition(rightX - btnWidth / 2 - 10, btnY).setSize(btnWidth, btnHeight);
      this.resetButton.txt.setPosition(rightX - btnWidth / 2 - 10, btnY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`);
    }
  }

  repositionOverlays() {
    if (!this.layout) return;
    const { width, height, battlefield, slotMachine, hud } = this.layout;

    // Status text above battlefield (below slot machine)
    if (this.statusText) {
      this.statusText.setPosition(width / 2, slotMachine.y + slotMachine.height / 2 + 16);
    }

    // Result overlay positioning: in landscape, place below slot machine; in portrait, above
    if (this.resultOverlay) {
      if (this.layout.isLandscape) {
        // Landscape: place below slot machine, above battlefield
        this.resultOverlay.setPosition(width / 2, slotMachine.y + slotMachine.height / 2 + 80);
      } else {
        // Portrait: place above slot machine
        this.resultOverlay.setPosition(width / 2, slotMachine.y - slotMachine.height / 2 - 20);
      }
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
    // Only set viewport on battlefield camera - UI camera covers full canvas
    this.battlefieldCamera.setViewport(cameraViewport.x, cameraViewport.y, cameraViewport.width, cameraViewport.height);

    // Ensure UI camera covers full canvas
    if (this.uiCamera) {
      this.uiCamera.setViewport(0, 0, this.scale.width, this.scale.height);
    }
  }

  createHud() {
    // Create HUD elements ONCE, position them in repositionHud
    // NO setScrollFactor(0) - they'll be on UI camera which doesn't scroll
    this.goldText = this.add.text(0, 0, '').setOrigin(0, 0.5).setDepth(100);
    this.playerCount = this.add.text(0, 0, '').setOrigin(0, 0.5).setDepth(100);
    this.enemyGoldText = this.add.text(0, 0, '').setOrigin(1, 0.5).setDepth(100);
    this.enemyCount = this.add.text(0, 0, '').setOrigin(1, 0.5).setDepth(100);
    this.slotName = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.slotOdds = this.add.text(0, 0, '').setDepth(100);
    this.enemySlotName = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.enemySlotOdds = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.statusText = this.add.text(0, 0, '', { fontSize: '16px', color: '#173d32', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 3 }).setOrigin(0.5).setDepth(100);

    // SPIN button is now in SlotMachineView; HUD only has AUTO and RESET
    this.autoButton = this.makeButton(0, 0, 100, 25, 'AUTO: OFF', 0x316d4c, () => this.toggleAuto());
    this.resetButton = this.makeButton(0, 0, 60, 25, 'RESET', 0x52645e, () => this.resetBattle());

    this.resultOverlay = this.add.container(0, 0).setDepth(200).setVisible(false);
    const panel = this.add.rectangle(0, 0, 400, 170, 0x09231d, 0.96).setStrokeStyle(4, 0xd8bd69);
    this.resultText = this.add.text(0, -25, '', { fontSize: '30px', color: '#ffe6a1', fontStyle: 'bold' }).setOrigin(0.5);
    this.resultSub = this.add.text(0, 25, '', { fontSize: '14px', color: '#ffffff' }).setOrigin(0.5);
    const again = this.makeButton(0, 65, 140, 35, 'PLAY AGAIN', 0xb52f3e, () => this.resetBattle(), this.resultOverlay);
    this.resultOverlay.add([panel, this.resultText, this.resultSub]);

    // HUD background - created once
    this.hudBg = this.add.rectangle(0, 0, 100, 100, 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69).setDepth(99);

    // Title
    this.titleText = this.add.text(0, 0, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: '20px', color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: 3
    }).setDepth(100);
  }

  createSlotMachineView() {
    const { slotMachine } = this.layout;
    this.slotMachineView = new SlotMachineView(this, slotMachine.x, slotMachine.y, {
      width: slotMachine.width,
      height: slotMachine.height,
      isLandscape: this.layout.isLandscape
    });
    this.slotMachineView.setDepth(150);
    this.slotMachineView.setSpinCallback(() => this.startPlayerSpin());
  }

  createMinimap() {
    const { minimap } = this.layout;
    this.minimap = new BattleMinimap(this, minimap.x, minimap.y, minimap.width, minimap.height, this.battleWorldWidth);
    // BattleMinimap handles its own depth (1000/1001) internally
  }

  setupInput() {
    // Use input priority: minimap and slot machine have their own hit zones
    // Battlefield drag only triggers when pointer is in battlefield area AND not over UI
    
    this.input.on('pointerdown', (pointer) => {
      if (!this.layout) return;
      const { battlefield } = this.layout;
      
      // Check if pointer is in battlefield area (screen coordinates)
      // The pointer position is in screen space, compare with layout bounds
      if (pointer.y >= battlefield.y && pointer.y <= battlefield.y + battlefield.height &&
          pointer.x >= battlefield.x && pointer.x <= battlefield.x + battlefield.width) {
        // Additional check: make sure we're not over the minimap or slot machine
        const minimap = this.layout.minimap;
        const slotMachine = this.layout.slotMachine;
        
        const overMinimap = pointer.y >= minimap.y && pointer.y <= minimap.y + minimap.height &&
                           pointer.x >= minimap.x && pointer.x <= minimap.x + minimap.width;
        const overSlotMachine = pointer.y >= (slotMachine.y - slotMachine.height / 2) && 
                               pointer.y <= (slotMachine.y + slotMachine.height / 2) &&
                               pointer.x >= (slotMachine.x - slotMachine.width / 2) && 
                               pointer.x <= (slotMachine.x + slotMachine.width / 2);
        
        if (!overMinimap && !overSlotMachine) {
          this.isDraggingCamera = true;
          this.dragStartX = pointer.x;
          this.dragStartScrollX = this.battlefieldCamera.scrollX;
          // Trigger manual control cooldown
          this.cameraManualControlUntil = this.time.now + this.cameraManualCooldownMs;
          this.cameraFollowTarget = null;
        }
      }
    });

    this.input.on('pointermove', (pointer) => {
      if (this.isDraggingCamera) {
        const deltaX = pointer.x - this.dragStartX;
        // Invert: dragging right moves camera left (world moves right)
        const targetScrollX = this.dragStartScrollX - deltaX;
        this.battlefieldCamera.scrollX = Phaser.Math.Clamp(
          targetScrollX,
          this.battleWorldLeft,
          this.battleWorldRight - this.battlefieldCamera.width
        );
      }
    });

    this.input.on('pointerup', () => {
      if (this.isDraggingCamera) {
        this.isDraggingCamera = false;
        // Trigger manual control cooldown on release too
        this.cameraManualControlUntil = this.time.now + this.cameraManualCooldownMs;
      }
    });

    this.input.on('pointerupoutside', () => {
      if (this.isDraggingCamera) {
        this.isDraggingCamera = false;
        this.cameraManualControlUntil = this.time.now + this.cameraManualCooldownMs;
      }
    });
  }

  drawBattlefield() {
    // Full-screen background that covers entire canvas (not clipped by camera)
    // This prevents the dark green (#102b25) from showing outside the battlefield viewport
    this.fullScreenBg = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x173d32).setOrigin(0).setDepth(-1);
    this.fullScreenBg.setDisplaySize(this.scale.width, this.scale.height);

    // World background - covers entire world width (visible through battlefield camera)
    this.worldBg = this.add.rectangle(this.battleWorldWidth / 2, this.battleWorldHeight / 2, this.battleWorldWidth, this.battleWorldHeight, 0x173d32).setOrigin(0.5).setDepth(0);

    // Snowy horizon hills (world coordinates)
    this.hill1 = this.add.ellipse(400, 150, 800, 200, 0x214b3b).setDepth(1);
    this.hill2 = this.add.ellipse(1600, 150, 900, 220, 0x214b3b).setDepth(1);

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

    // Falling snow (world coordinates)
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
    const bg = this.add.rectangle(x, y, w, h, color).setStrokeStyle(2, 0xf4dfaa).setInteractive({ useHandCursor: true }).setDepth(100);
    const txt = this.add.text(x, y, label, { fontSize: h < 36 ? '13px' : '17px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5).setDepth(100);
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
    // Pass world bounds to Unit for proper clamping
    const unit = new Unit(this, 'player', definition, this.playerSpawnX, y, this.battleWorldLeft, this.battleWorldRight);
    this.units.push(unit);
    this.updateHud();
    return unit;
  }

  spawnEnemyUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'enemy').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    // Pass world bounds to Unit for proper clamping
    const unit = new Unit(this, 'enemy', definition, this.enemySpawnX, y, this.battleWorldLeft, this.battleWorldRight);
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
    // SPIN button is now in SlotMachineView; update its visual state
    if (this.slotMachineView) {
      const affordable = this.playerGold >= (this.selectedUnit?.cost || 1);
      // The SlotMachineView handles its own button alpha via setSpinningState
      // We could add a method to update affordability, but for now spinning state covers it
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

    // ========== CAMERA FOLLOW LOGIC ==========
    // Follow the battle frontline - midpoint between leading player and enemy units
    // Respect manual control cooldown: don't auto-follow if user recently controlled camera
    const isManualControlActive = this.time.now < this.cameraManualControlUntil;

    // Only calculate follow target if NOT in manual control cooldown
    if (this.units.length > 0 && !isManualControlActive) {
      const aliveUnits = this.units.filter(u => u.alive);
      if (aliveUnits.length > 0) {
        const playerUnits = aliveUnits.filter(u => u.team === 'player');
        const enemyUnits = aliveUnits.filter(u => u.team === 'enemy');

        if (playerUnits.length > 0 && enemyUnits.length > 0) {
          // Find frontline: rightmost player unit and leftmost enemy unit
          const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
          const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
          
          // Frontline is midpoint between opposing front lines
          const frontlineX = (rightmostPlayer.x + leftmostEnemy.x) / 2;
          this.cameraFollowTarget = frontlineX;
        } else if (playerUnits.length > 0) {
          // Only player units alive - follow rightmost player
          const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
          this.cameraFollowTarget = Math.min(rightmostPlayer.x + 300, this.battleWorldRight - this.battlefieldCamera.width / 2);
        } else if (enemyUnits.length > 0) {
          // Only enemy units alive - follow leftmost enemy
          const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
          this.cameraFollowTarget = Math.max(leftmostEnemy.x - 300, this.battleWorldLeft + this.battlefieldCamera.width / 2);
        }
      }
    } else if (isManualControlActive) {
      // During manual control, don't update follow target at all
      // Keep cameraFollowTarget as null so camera stays put
      this.cameraFollowTarget = null;
    }

    // Smooth camera follow (only when not in manual control cooldown and not dragging)
    if (this.cameraFollowTarget !== null && !this.isDraggingCamera && !isManualControlActive) {
      const targetScrollX = this.cameraFollowTarget - this.battlefieldCamera.width / 2;
      const clampedTarget = Phaser.Math.Clamp(
        targetScrollX,
        this.battleWorldLeft,
        this.battleWorldRight - this.battlefieldCamera.width
      );
      // Smooth interpolation
      this.battlefieldCamera.scrollX = Phaser.Math.Linear(
        this.battlefieldCamera.scrollX,
        clampedTarget,
        this.cameraFollowSpeed
      );
    }

    // Update minimap with current unit positions - pass the ACTUAL battlefield camera
    if (this.minimap) {
      this.minimap.draw(this.units, this.playerBaseX, this.enemyBaseX, this.battlefieldCamera);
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
    this.cameraFollowTarget = null;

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
    this.battlefieldCamera.scrollX = (this.battleWorldWidth - this.battlefieldCamera.width) / 2;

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