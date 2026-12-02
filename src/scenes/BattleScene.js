import Phaser from 'phaser';
import { BALANCE } from '../data/balance.js';
import { UNITS, rollUnit } from '../data/units.js';
import { SlotMachine } from '../systems/SlotMachine.js';
import SlotMachineView from '../ui/SlotMachineView.js';
import BattleMinimap from '../ui/BattleMinimap.js';
import { Unit } from '../entities/Unit.js';

// Camera control modes
const CameraMode = {
  AUTO_FOLLOW: 'auto_follow',
  MANUAL: 'manual'
};

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.units = [];
    this.playerGold = BALANCE.startingGold;
    this.enemyGold = BALANCE.startingGold;
    // Fix: Initialize to current time to prevent immediate victory condition triggering
    const now = Date.now();
    this.lastPlayerSpawn = now;
    this.lastEnemySpawn = now;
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

    // Camera control state
    this.cameraMode = CameraMode.AUTO_FOLLOW;
    this.cameraFollowTarget = null;
    this.cameraFollowSpeed = 0.15;
    this.cameraManualCooldownMs = 2000;
    this.cameraModeChangeTime = 0;

    // Camera drag state
    this.isDraggingCamera = false;
    this.dragStartX = 0;
    this.dragStartScrollX = 0;

    // Layout cache - single source of truth
    this.layout = null;
    this._layoutInitialized = false;
    this._resizeDebounceTimer = 0;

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

  preload() {
    // Load sprite animations for units
    // Each character spriteId has 5 animation strips (idle, walk, attack, hurt, die)
    // Each strip is 256x64 containing 4 frames of 64x64 horizontally
    
    const spriteIds = [
      'gingerbread-fighter',
      'elf-archer',
      'snowman-soldier',
      'candy-cane-skeleton',
      'nutcracker-guard',
      'frost-wizard',
      'reindeer-lancer',
      'yeti-brute',
      'grinch-warrior',  // Elite unit
      'santa-warrior',   // Elite unit
      'ice-knight'       // Elite unit
    ];
    
    const animTypes = ['idle', 'walk', 'attack', 'hurt', 'die'];
    
    for (const spriteId of spriteIds) {
      for (const animType of animTypes) {
        const key = `${spriteId}-${animType}`;
        this.load.spritesheet(key, `assets/sprites/${spriteId}/${animType}.png`, {
          frameWidth: 64,
          frameHeight: 64
        });
      }
    }
  }
  
  create() {
    // ========== SET UP TWO CAMERAS ==========
    // IMPORTANT: Phaser's cameras.main is the DEFAULT camera created at scene start with id=0.
    // When we call cameras.add(), it creates additional cameras id=1, 2, etc.
    // 
    // Camera filter bitmask logic: object renders on camera if (cameraFilter & camera.id) !== 0
    // 
    // Strategy:
    //   - uiCamera = cameras.main (id=0): UI elements with cameraFilter=1 will NOT render (1 & 0 = 0)
    //   - battlefieldCamera = cameras.add() (id=1): world elements with cameraFilter=1 WILL render (1 & 1 = 1)
    // 
    // IMPORTANT: We keep the default main camera as UI camera for simplicity.
    // The battlefield camera is created separately and has its own viewport.
    
    // Use cameras.main as UI camera (id=0 by default)
    this.uiCamera = this.cameras.main;
    this.uiCamera.setName('UICamera');
    this.uiCamera.setScroll(0, 0);

    // Create battlefield camera (id=1, 2, etc.)
    this.battlefieldCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.battlefieldCamera.setName('BattlefieldCamera');
    this.battlefieldCamera.setBounds(
      this.battleWorldLeft,
      0,
      this.battleWorldWidth,
      this.battleWorldHeight
    );
    
    // Initialize layout FIRST - before creating any UI
    this.updateLayout();
    this._layoutInitialized = true;

    // CRITICAL: Center battlefield camera on world middle initially
    this.centerCameraOnWorld();

    // Apply camera viewport to restrict rendering to battlefield area
    this.updateCameraViewport();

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

    // Position UI elements according to layout
    this.repositionUI();

    // Set up input handlers with proper priority
    this.setupInput();

    // Handle orientation change - give browser time to settle (multiple passes)
    window.addEventListener('orientationchange', () => {
      this.scheduleLayoutRefresh(50);
      this.scheduleLayoutRefresh(300);
      this.scheduleLayoutRefresh(600);
    });

    // Also listen to visualViewport for mobile browser UI changes (address bar, etc.)
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.scheduleLayoutRefresh(50));
      window.visualViewport.addEventListener('scroll', () => this.scheduleLayoutRefresh(50));
    }

    // Fallback: window resize listener
    window.addEventListener('resize', () => this.scheduleLayoutRefresh(50));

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
    this.statusText.setText('Press SPACE or SPIN to recruit!');
  }

  scheduleLayoutRefresh(delayMs) {
    clearTimeout(this._resizeDebounceTimer);
    this._resizeDebounceTimer = setTimeout(() => {
      if (this._layoutInitialized && this.scene?.sys?.settings?.active) {
        this.forceLayoutRefresh();
      }
    }, delayMs);
  }

  setupCameraIgnore() {
    // With camera IDs: uiCamera=0, battlefieldCamera=1
    // 
    // Default cameraFilter=0 for all objects: renders on ALL cameras
    // 
    // Strategy:
    //   - Use setScrollFactor(0) for UI elements to keep them fixed while camera scrolls
    //   - Use camera.ignore() to have battlefieldCamera ignore UI elements
    //   - World elements render on both cameras, but have different viewports
    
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

    // UI elements: use setScrollFactor(0) to keep them fixed while camera scrolls
    // Have Battlefield camera ignore UI elements completely
    for (const el of uiElements) {
      if (el) {
        el.setScrollFactor(0);
        // Ensure depth is high enough for UI
        if (el.setDepth) el.setDepth(Math.max(el.depth || 0, 100));
        // Have battlefield camera ignore UI elements
        if (this.battlefieldCamera) {
          this.battlefieldCamera.ignore(el);
        }
      }
    }

    // World elements: default cameraFilter=0 renders on all cameras
    // They will only be visible through the battlefield camera's viewport
    const worldElements = [
      this.worldBg, this.hill1, this.hill2, this.ground, this.groundLine,
      this.lane, ...(this.decorations || []), ...(this.snow || []),
      this.frontlineText, this.yourArmyText, this.opponentText,
      this.playerBaseMarker, this.enemyBaseMarker,
      this.fullScreenBg
    ].filter(Boolean);

    for (const el of worldElements) {
      if (el) {
        // Ensure battlefield camera renders these
        if (this.battlefieldCamera) {
          this.battlefieldCamera.renderList.push(el);
        }
      }
    }
    
    // Units also render on battlefieldCamera
    for (const unit of this.units) {
      if (unit?.container) {
        if (this.battlefieldCamera) {
          this.battlefieldCamera.renderList.push(unit.container);
        }
      }
    }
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
    const gap = 8;

    let hudHeight = Math.min(50, Math.max(40, height * 0.11));
    let slotHeight = Math.min(140, Math.max(110, height * 0.32));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.13));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12;

    if (totalFixed > height * 0.9) {
      const scale = (height * 0.9) / totalFixed;
      hudHeight = Math.max(36, hudHeight * scale);
      slotHeight = Math.max(100, slotHeight * scale);
      minimapHeight = Math.max(40, minimapHeight * scale);
    }

    const slotTop = hudHeight + 4;
    const battleY = slotTop + slotHeight + 8;
    const battleH = Math.max(180, height - battleY - minimapHeight);

    return {
      width,
      height,
      isLandscape: true,
      hud: { x: 0, y: 0, width, height: hudHeight },
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(420, width * 0.9), height: slotHeight },
      battlefield: { x: 0, y: battleY, width, height: Math.max(180, height - battleY - minimapHeight) },
      minimap: { x: 0, y: height - minimapHeight, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battleY, width, height: battleH }
    };
  }

  calculatePortraitLayout(width, height) {
    const gap = 8;

    let hudHeight = Math.min(80, Math.max(60, height * 0.09));
    let slotHeight = Math.min(200, Math.max(160, height * 0.23));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.06));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12;

    if (totalFixed > height * 0.88) {
      const scale = (height * 0.88) / totalFixed;
      hudHeight = Math.max(50, hudHeight * scale);
      slotHeight = Math.max(140, slotHeight * scale);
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
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(450, width * 0.95), height: slotHeight },
      battlefield: { x: 0, y: battleY, width, height: Math.max(200, height - battleY - minimapHeight) },
      minimap: { x: 0, y: height - minimapHeight, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battleY, width, height: battleH }
    };
  }

  forceLayoutRefresh() {
    if (!this._layoutInitialized) return;
    const prevCameraWidth = this.battlefieldCamera?.width ?? 0;
    const prevScrollX = this.battlefieldCamera?.scrollX ?? 0;
    
    this.updateLayout();
    this.repositionUI();
    this.updateCameraViewport();
    
    if (this.battlefieldCamera) {
      const maxScrollX = this.battleWorldRight - this.battlefieldCamera.width;
      if (this.battlefieldCamera.width === prevCameraWidth) {
        this.battlefieldCamera.scrollX = Phaser.Math.Clamp(prevScrollX, this.battleWorldLeft, maxScrollX);
      } else {
        const relativePos = prevCameraWidth > 0 ? prevScrollX / prevCameraWidth : 0.5;
        this.battlefieldCamera.scrollX = Phaser.Math.Clamp(
          relativePos * this.battlefieldCamera.width,
          this.battleWorldLeft,
          maxScrollX
        );
      }
      // CRITICAL: Force worldView update
      if (this.battlefieldCamera._worldView) {
        this.battlefieldCamera._worldView.x = this.battlefieldCamera.scrollX;
        this.battlefieldCamera.dirty = true;
      }
    }
  }

  handleResize(gameSize) {
    if (!this._layoutInitialized) return;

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

  centerCameraOnWorld() {
    if (this.battlefieldCamera) {
      this.battlefieldCamera.scrollX = (this.battleWorldWidth - this.battlefieldCamera.width) / 2;
      // CRITICAL: Force worldView update
      if (this.battlefieldCamera._worldView) {
        this.battlefieldCamera._worldView.x = this.battlefieldCamera.scrollX;
        this.battlefieldCamera.dirty = true;
      }
    }
  }

  // Update camera to follow frontline - extracted to prevent minifier issues
  updateCameraFollow() {
    if (this.cameraMode === CameraMode.AUTO_FOLLOW && 
        this.cameraFollowTarget !== null && 
        !this.isDraggingCamera) {
      const targetScrollX = this.cameraFollowTarget - this.battlefieldCamera.width / 2;
      const clampedTarget = Phaser.Math.Clamp(
        targetScrollX,
        this.battleWorldLeft,
        this.battleWorldRight - this.battlefieldCamera.width
      );
      this.battlefieldCamera.scrollX = Phaser.Math.Linear(
        this.battlefieldCamera.scrollX,
        clampedTarget,
        this.cameraFollowSpeed
      );
      // CRITICAL: Force worldView update
      if (this.battlefieldCamera._worldView) {
        this.battlefieldCamera._worldView.x = this.battlefieldCamera.scrollX;
        this.battlefieldCamera.dirty = true;
      }
    }
  }

  repositionUI() {
    if (!this.layout) return;

    const { hud, slotMachine, battlefield, minimap } = this.layout;

    if (this.fullScreenBg) {
      this.fullScreenBg.setDisplaySize(this.scale.width, this.scale.height);
    }

    this.repositionHUD(hud);

    if (this.slotMachineView) {
      this.slotMachineView.resize(slotMachine.width, slotMachine.height, this.layout.isLandscape);
      this.slotMachineView.setPosition(slotMachine.x, slotMachine.y);
    }

    if (this.minimap) {
      this.minimap.setPosition(minimap.x, minimap.y);
      this.minimap.setSize(minimap.width, minimap.height);
    }

    this.repositionOverlays();
  }

  repositionHUD(hud) {
    const centerX = hud.width / 2;
    const leftX = Math.max(16, hud.width * 0.02);
    const rightX = Math.min(hud.width - 16, hud.width * 0.98);

    if (this.hudBg) {
      this.hudBg.setPosition(centerX, hud.height / 2);
      this.hudBg.setSize(Math.min(hud.width * 0.98, 920), Math.min(hud.height, 100));
    }

    if (this.titleText) {
      this.titleText.setPosition(leftX, Math.max(14, hud.height * 0.15));
      this.titleText.setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.25))}px`);
    }

    if (this.layout.isLandscape) {
      this.repositionHUDLandscape(hud, leftX, rightX, centerX);
    } else {
      this.repositionHUDPortrait(hud, leftX, rightX, centerX);
    }
  }

  repositionHUDLandscape(hud, leftX, rightX, centerX) {
    const goldY = hud.height * 0.25;
    const countY = hud.height * 0.50;
    const slotInfoY = hud.height * 0.35;
    const btnY = hud.height * 0.72;

    if (this.goldText) this.goldText.setPosition(leftX, goldY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.3))}px`).setOrigin(0, 0.5);
    if (this.playerCount) this.playerCount.setPosition(leftX, countY).setFontSize(`${Math.max(9, Math.min(12, hud.height * 0.2))}px`).setOrigin(0, 0.5);

    if (this.enemyGoldText) this.enemyGoldText.setPosition(rightX, goldY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.3))}px`).setOrigin(1, 0.5);
    if (this.enemyCount) this.enemyCount.setPosition(rightX, countY).setFontSize(`${Math.max(9, Math.min(12, hud.height * 0.2))}px`).setOrigin(1, 0.5);

    if (this.slotName) this.slotName.setPosition(centerX, slotInfoY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.25))}px`);
    if (this.slotOdds) this.slotOdds.setPosition(centerX, hud.height * 0.55).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.15))}px`);
    if (this.enemySlotName) this.enemySlotName.setPosition(centerX * 1.5, slotInfoY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.25))}px`);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(centerX * 1.5, hud.height * 0.55).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.15))}px`);

    const btnWidth = Math.max(60, 85 * (hud.width / 960));
    const btnHeight = Math.max(22, 30 * (hud.height / 90));

    if (this.autoButton?.bg) {
      this.autoButton.bg.setPosition(centerX * 0.3, btnY).setSize(btnWidth, btnHeight);
      this.autoButton.txt.setPosition(centerX * 0.3, btnY).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`);
    }

    if (this.resetButton?.bg) {
      this.resetButton.bg.setPosition(rightX - btnWidth / 2 - 10, btnY).setSize(btnWidth, btnHeight);
      this.resetButton.txt.setPosition(rightX - btnWidth / 2 - 10, btnY).setFontSize(`${Math.max(8, Math.min(11, hud.height * 0.15))}px`);
    }
  }

  repositionHUDPortrait(hud, leftX, rightX, centerX) {
    const titleY = hud.height * 0.10;
    const goldY = hud.height * 0.30;
    const countY = hud.height * 0.50;
    const slotInfoY = hud.height * 0.35;
    const btnY = hud.height * 0.82;

    if (this.titleText) {
      this.titleText.setPosition(centerX, titleY);
      this.titleText.setFontSize(`${Math.max(13, Math.min(20, hud.height * 0.3))}px`);
    }

    if (this.goldText) this.goldText.setPosition(leftX, goldY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`).setOrigin(0, 0.5);
    if (this.playerCount) this.playerCount.setPosition(leftX, countY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`).setOrigin(0, 0.5);

    if (this.enemyGoldText) this.enemyGoldText.setPosition(rightX, goldY).setFontSize(`${Math.max(12, Math.min(18, hud.height * 0.25))}px`).setOrigin(1, 0.5);
    if (this.enemyCount) this.enemyCount.setPosition(rightX, countY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`).setOrigin(1, 0.5);

    if (this.slotName) this.slotName.setPosition(centerX, slotInfoY).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.22))}px`);
    if (this.slotOdds) this.slotOdds.setPosition(centerX, hud.height * 0.55).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.14))}px`);
    if (this.enemySlotName) this.enemySlotName.setPosition(centerX, hud.height * 0.65).setFontSize(`${Math.max(11, Math.min(16, hud.height * 0.22))}px`);
    if (this.enemySlotOdds) this.enemySlotOdds.setPosition(centerX, hud.height * 0.75).setFontSize(`${Math.max(8, Math.min(10, hud.height * 0.14))}px`);

    const btnWidth = Math.max(70, 100 * (hud.width / 960));
    const btnHeight = Math.max(28, 36 * (hud.height / 90));

    if (this.autoButton?.bg) {
      this.autoButton.bg.setPosition(leftX + btnWidth / 2 + 10, btnY).setSize(btnWidth, btnHeight);
      this.autoButton.txt.setPosition(leftX + btnWidth / 2 + 10, btnY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`);
    }

    if (this.resetButton?.bg) {
      this.resetButton.bg.setPosition(rightX - btnWidth / 2 - 10, btnY).setSize(btnWidth, btnHeight);
      this.resetButton.txt.setPosition(rightX - btnWidth / 2 - 10, btnY).setFontSize(`${Math.max(10, Math.min(14, hud.height * 0.18))}px`);
    }
  }

  repositionOverlays() {
    if (!this.layout) return;
    const { width, height, battlefield, slotMachine, hud } = this.layout;

    if (this.statusText) {
      this.statusText.setPosition(width / 2, slotMachine.y + slotMachine.height / 2 + 16);
    }

    if (this.resultOverlay) {
      if (this.layout.isLandscape) {
        this.resultOverlay.setPosition(width / 2, slotMachine.y + slotMachine.height / 2 + 80);
      } else {
        this.resultOverlay.setPosition(width / 2, slotMachine.y - slotMachine.height / 2 - 20);
      }
    }

    if (this.frontlineText) {
      this.frontlineText.setPosition(this.battleWorldWidth / 2, this.laneY - 80);
    }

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
    this.battlefieldCamera.setViewport(cameraViewport.x, cameraViewport.y, cameraViewport.width, cameraViewport.height);

    if (this.uiCamera) {
      this.uiCamera.setViewport(0, 0, this.scale.width, this.scale.height);
    }
  }

  createHud() {
    this.goldText = this.add.text(0, 0, '').setOrigin(0, 0.5).setDepth(100);
    this.playerCount = this.add.text(0, 0, '').setOrigin(0, 0.5).setDepth(100);
    this.enemyGoldText = this.add.text(0, 0, '').setOrigin(1, 0.5).setDepth(100);
    this.enemyCount = this.add.text(0, 0, '').setOrigin(1, 0.5).setDepth(100);
    this.slotName = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.slotOdds = this.add.text(0, 0, '').setDepth(100);
    this.enemySlotName = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.enemySlotOdds = this.add.text(0, 0, '').setOrigin(0.5).setDepth(100);
    this.statusText = this.add.text(0, 0, '', { fontSize: '16px', color: '#173d32', fontStyle: 'bold', stroke: '#ffffff', strokeThickness: 3 }).setOrigin(0.5).setDepth(100);

    this.autoButton = this.makeButton(0, 0, 100, 25, 'AUTO: OFF', 0x316d4c, () => this.toggleAuto());
    this.resetButton = this.makeButton(0, 0, 60, 25, 'RESET', 0x52645e, () => this.resetBattle());

    this.resultOverlay = this.add.container(0, 0).setDepth(200).setVisible(false);
    const panel = this.add.rectangle(0, 0, 400, 170, 0x09231d, 0.96).setStrokeStyle(4, 0xd8bd69);
    this.resultText = this.add.text(0, -25, '', { fontSize: '30px', color: '#ffe6a1', fontStyle: 'bold' }).setOrigin(0.5);
    this.resultSub = this.add.text(0, 25, '', { fontSize: '14px', color: '#ffffff' }).setOrigin(0.5);
    const again = this.makeButton(0, 65, 140, 35, 'PLAY AGAIN', 0xb52f3e, () => this.resetBattle(), this.resultOverlay);
    this.resultOverlay.add([panel, this.resultText, this.resultSub]);

    this.hudBg = this.add.rectangle(0, 0, 100, 100, 0x09231d, 0.92).setStrokeStyle(2, 0xd8bd69).setDepth(99);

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
    // Use layout if available, otherwise fallback to defaults
    let minimapLayout = null;
    if (this.layout && this.layout.minimap) {
      minimapLayout = this.layout.minimap;
    } else {
      // Fallback: bottom 50px of canvas
      minimapLayout = {
        x: 0,
        y: this.scale.height - 50,
        width: this.scale.width,
        height: 50
      };
    }
    try {
      this.minimap = new BattleMinimap(this, minimapLayout.x, minimapLayout.y, minimapLayout.width, minimapLayout.height, this.battleWorldWidth, this.battlefieldCamera);
      console.log('[BattleScene] Minimap created successfully');
    } catch (error) {
      console.error('[BattleScene] Failed to create minimap:', error);
      this.minimap = null;
    }
  }

  setupInput() {
    this.input.on('pointerdown', (pointer) => {
      if (!this.layout) return;
      const { battlefield } = this.layout;
      
      if (pointer.y >= battlefield.y && pointer.y <= battlefield.y + battlefield.height &&
          pointer.x >= battlefield.x && pointer.x <= battlefield.x + battlefield.width) {
        const minimap = this.layout.minimap;
        const slotMachine = this.layout.slotMachine;
        
        const overMinimap = pointer.y >= minimap.y && pointer.y <= minimap.y + minimap.height &&
                           pointer.x >= minimap.x && pointer.x <= minimap.x + minimap.width;
        const overSlotMachine = pointer.y >= (slotMachine.y - slotMachine.height / 2) && 
                               pointer.y <= (slotMachine.y + slotMachine.height / 2) &&
                               pointer.x >= (slotMachine.x - slotMachine.width / 2) && 
                               pointer.x <= (slotMachine.x + slotMachine.width / 2);
        
        if (!overMinimap && !overSlotMachine) {
          this.enterManualMode();
          this.isDraggingCamera = true;
          this.dragStartX = pointer.x;
          this.dragStartScrollX = this.battlefieldCamera.scrollX;
        }
      }
    });

    this.input.on('pointermove', (pointer) => {
      if (this.isDraggingCamera) {
        const deltaX = pointer.x - this.dragStartX;
        const targetScrollX = this.dragStartScrollX - deltaX;
        this.battlefieldCamera.scrollX = Phaser.Math.Clamp(
          targetScrollX,
          this.battleWorldLeft,
          this.battleWorldRight - this.battlefieldCamera.width
        );
        // CRITICAL: Force worldView update
        if (this.battlefieldCamera._worldView) {
          this.battlefieldCamera._worldView.x = this.battlefieldCamera.scrollX;
          this.battlefieldCamera.dirty = true;
        }
      }
    });

    this.input.on('pointerup', () => {
      if (this.isDraggingCamera) {
        this.isDraggingCamera = false;
        this.exitManualMode();
      }
    });

    this.input.on('pointerupoutside', () => {
      if (this.isDraggingCamera) {
        this.isDraggingCamera = false;
        this.exitManualMode();
      }
    });
  }

  // Camera mode management
  enterManualMode() {
    this.cameraMode = CameraMode.MANUAL;
    this.cameraModeChangeTime = this.time.now;
    this.cameraFollowTarget = null;
  }

  exitManualMode() {
    // Exit manual mode - start cooldown timer, but don't immediately switch to AUTO_FOLLOW
    // The cooldown logic in update() will handle switching back after cameraManualCooldownMs
    this.cameraModeChangeTime = this.time.now;
  }

  isManualControlActive() {
    // Manual control is active if in MANUAL mode, OR within cooldown after exiting manual mode
    if (this.cameraMode === CameraMode.MANUAL) return true;
    return this.time.now < this.cameraModeChangeTime + this.cameraManualCooldownMs;
  }

  drawBattlefield() {
    this.fullScreenBg = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x173d32).setOrigin(0).setDepth(-1);
    this.fullScreenBg.setDisplaySize(this.scale.width, this.scale.height);

    this.worldBg = this.add.rectangle(this.battleWorldWidth / 2, this.battleWorldHeight / 2, this.battleWorldWidth, this.battleWorldHeight, 0x173d32).setOrigin(0.5).setDepth(0);

    this.hill1 = this.add.ellipse(400, 150, 800, 200, 0x214b3b).setDepth(1);
    this.hill2 = this.add.ellipse(1600, 150, 900, 220, 0x214b3b).setDepth(1);

    this.ground = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 50, this.battleWorldWidth, 200, 0xe8f4ed).setOrigin(0.5).setDepth(2);
    this.groundLine = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 45, this.battleWorldWidth, 7, 0xd6e9e1).setOrigin(0.5).setDepth(3);

    this.lane = this.add.rectangle(this.battleWorldWidth / 2, this.laneY, this.battleWorldWidth - 100, 90, 0xc6d9d1).setOrigin(0.5).setDepth(4);
    this.lane.setStrokeStyle(3, 0xffffff, 0.55);

    this.decorations = [];
    for (let i = 0; i < 30; i++) {
      const x = 50 + i * 78;
      const tri1 = this.add.triangle(x, this.laneY - 60, 0, -40, -20, 0, 20, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const tri2 = this.add.triangle(x, this.laneY - 45, 0, -40, -24, 0, 24, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const circle1 = this.add.circle(x, this.laneY - 68, 4, 0xf4f6ef).setDepth(5);
      const circle2 = this.add.circle(x, this.laneY + 56, 4, 0xd6b24e).setDepth(5);
      this.decorations.push(tri1, tri2, circle1, circle2);
    }

    this.snow = [];
    for (let i = 0; i < 100; i++) {
      const flake = this.add.circle(Phaser.Math.Between(0, this.battleWorldWidth), Phaser.Math.Between(0, this.battleWorldHeight), Phaser.Math.Between(1, 3), 0xffffff, 0.65).setDepth(6);
      this.snow.push({ obj: flake, speed: Phaser.Math.FloatBetween(15, 55), drift: Phaser.Math.FloatBetween(-10, 10) });
    }

    this.frontlineText = this.add.text(this.battleWorldWidth / 2, this.laneY - 80, 'NORTH POLE FRONTLINE', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#f8fff8',
      stroke: '#16372a', strokeThickness: 5, letterSpacing: 3
    }).setOrigin(0.5).setAlpha(0.8).setDepth(7);

    this.yourArmyText = this.add.text(this.playerBaseX, this.laneY + 80, 'YOUR ARMY', { fontSize: '13px', color: '#236b48', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);
    this.opponentText = this.add.text(this.enemyBaseX, this.laneY + 80, 'OPPONENT', { fontSize: '13px', color: '#a62e39', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);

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

    const unit = rollUnit();

    if (this.playerGold < unit.cost) {
      this.statusText.setText(`Not enough gold for ${unit.name}!`);
      return;
    }

    this.playerSpinInProgress = true;
    this.playerGold -= unit.cost;
    this.updateHud();

    this.slotMachineView.spin(unit, (resultUnit) => {
      try {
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
    this.grantAISpawnOpportunity();
  }

  grantAISpawnOpportunity() {
    if (this.aiSpawnPending) return;
    this.pendingAIUnit = rollUnit();
    this.aiSpawnPending = true;
    this.tryAISpawn();
  }

  tryAISpawn() {
    if (!this.aiSpawnPending || !this.pendingAIUnit) return;

    const unit = this.pendingAIUnit;

    if (this.enemyGold < unit.cost) return;

    this.enemyGold -= unit.cost;
    this.spawnEnemyUnit(unit);
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;
    this.updateHud();
  }

  spawnPlayerUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'player').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'player', definition, this.playerSpawnX, y, this.battleWorldLeft, this.battleWorldRight);
    this.units.push(unit);
    // Add to battlefield camera render list
    if (unit.container && this.battlefieldCamera) {
      this.battlefieldCamera.renderList.push(unit.container);
    }
    this.lastPlayerSpawn = this.time.now;
    this.updateHud();
    return unit;
  }

  spawnEnemyUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'enemy').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'enemy', definition, this.enemySpawnX, y, this.battleWorldLeft, this.battleWorldRight);
    this.units.push(unit);
    // Add to battlefield camera render list
    if (unit.container && this.battlefieldCamera) {
      this.battlefieldCamera.renderList.push(unit.container);
    }
    this.lastEnemySpawn = this.time.now;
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
    console.log('[BattleScene] update: START, cameraMode:', this.cameraMode, 'units:', this.units.length);
    const isManualActive = this.isManualControlActive();

    // Switch back to auto-follow after cooldown expires
    if (this.cameraMode === CameraMode.MANUAL) {
      const cooldownExpired = this.time.now >= this.cameraModeChangeTime + this.cameraManualCooldownMs;
      if (cooldownExpired) {
        this.cameraMode = CameraMode.AUTO_FOLLOW;
      }
    }

    // FORCE camera follow target calculation in AUTO_FOLLOW mode
    // This runs every frame to ensure camera follows battle frontline
    console.log('[BattleScene] update: calling calculateCameraFollowTarget');
    this.calculateCameraFollowTarget();
    console.log('[BattleScene] update: after calculateCameraFollowTarget, cameraFollowTarget:', this.cameraFollowTarget);

    // Update camera position
    this.updateCameraFollow();

    // Update minimap with current unit positions - pass the ACTUAL battlefield camera
    if (this.minimap) {
      this.minimap.draw(this.units, this.playerBaseX, this.enemyBaseX, this.battlefieldCamera);
    }

    // Victory/Defeat conditions
    const players = this.units.filter(u => u.alive && u.team === 'player').length;
    const enemies = this.units.filter(u => u.alive && u.team === 'enemy').length;
    
    // Player wins: have units, enemy has none, and enough time has passed since enemy last spawned
    if (players > 0 && enemies === 0 && this.lastEnemySpawn > 0 && time - this.lastEnemySpawn > BALANCE.victoryHoldMs) {
      this.endBattle(true);
    }
    // Enemy wins: enemy has units, player has none, and game has been running
    if (enemies > 0 && players === 0 && time > 12000 && this.lastPlayerSpawn > 0) {
      this.endBattle(false);
    }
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
    // Fix: Use Phaser game time to prevent immediate victory condition triggering
    this.lastPlayerSpawn = this.time.now;
    this.lastEnemySpawn = this.time.now;
    this.auto = false;
    this.gameOver = false;
    this.selectedUnit = UNITS[0];
    this.enemySelectedUnit = UNITS[0];
    this.playerSpinInProgress = false;
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;
    this.cameraFollowTarget = null;
    this.cameraMode = CameraMode.AUTO_FOLLOW;

    this.autoButton.txt.setText('AUTO: OFF');
    this.resultOverlay.setVisible(false);
    this.slotName.setText('🎰 Ready to spin!');
    this.slotOdds.setText('The slot decides your next recruit');
    this.enemySlotName.setText('🎰 Waiting...');
    this.enemySlotOdds.setText('AI rolls same slot machine');
    this.statusText.setText('Press SPACE or SPIN to recruit!');

    if (this.slotMachineView) {
      this.slotMachineView.setSpinningState(false);
    }

    this.centerCameraOnWorld();
    this.updateHud();
  }

  // Calculate camera follow target - called every frame in AUTO_FOLLOW mode
  calculateCameraFollowTarget() {
    console.log('[BattleScene] calculateCameraFollowTarget called, cameraMode:', this.cameraMode, 'units.length:', this.units.length);
    if (this.cameraMode !== CameraMode.AUTO_FOLLOW || this.units.length === 0) {
      console.log('[BattleScene] Early return - cameraMode check failed or no units');
      this.cameraFollowTarget = null;
      return;
    }

    const aliveUnits = this.units.filter(u => u.alive);
    console.log('[BattleScene] aliveUnits:', aliveUnits.length);
    if (aliveUnits.length === 0) {
      console.log('[BattleScene] Early return - no alive units');
      this.cameraFollowTarget = null;
      return;
    }

    const playerUnits = aliveUnits.filter(u => u.team === 'player');
    const enemyUnits = aliveUnits.filter(u => u.team === 'enemy');
    console.log('[BattleScene] playerUnits:', playerUnits.length, 'enemyUnits:', enemyUnits.length);

    if (playerUnits.length > 0 && enemyUnits.length > 0) {
      const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
      const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
      const frontlineX = (rightmostPlayer.x + leftmostEnemy.x) / 2;
      this.cameraFollowTarget = frontlineX;
      console.log('[BattleScene] Set cameraFollowTarget to frontlineX:', frontlineX);
    } else if (playerUnits.length > 0) {
      const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
      this.cameraFollowTarget = Math.min(rightmostPlayer.x + 300, this.battleWorldRight - this.battlefieldCamera.width / 2);
      console.log('[BattleScene] Set cameraFollowTarget to player-only:', this.cameraFollowTarget);
    } else if (enemyUnits.length > 0) {
      const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
      this.cameraFollowTarget = Math.max(leftmostEnemy.x - 300, this.battleWorldLeft + this.battlefieldCamera.width / 2);
      console.log('[BattleScene] Set cameraFollowTarget to enemy-only:', this.cameraFollowTarget);
    } else {
      this.cameraFollowTarget = null;
      console.log('[BattleScene] Set cameraFollowTarget to null (else)');
    }
  }

  shutdown() {
    this.slot?.destroy();
    this.enemySlot?.destroy();
    this.slotMachineView?.destroy();
    this.minimap?.destroy();
    this.events.removeAllListeners();
  }
}