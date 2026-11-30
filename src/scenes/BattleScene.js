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

    // Camera control state - DIAGNOSTIC: auto-follow DISABLED
    this.cameraMode = CameraMode.MANUAL;
    this.cameraFollowTarget = null;
    this.cameraFollowSpeed = 0.08;
    this.cameraManualCooldownMs = 0;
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

    // Diagnostic elements
    this.diagPanel = null;
    this.diagText = null;
    this.diagButtons = null;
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
    this.uiCamera.setScroll(0, 0);

    // Initialize layout FIRST - before creating any UI
    this.updateLayout();
    this._layoutInitialized = true;

    // CRITICAL: Center battlefield camera on world middle initially
    this.centerCameraOnWorld();

    // ========== DIAGNOSTIC: INSPECT CAMERA ARCHITECTURE ==========
    this.inspectCameras();

    // Draw battlefield (world coordinates) - on battlefield camera
    this.drawBattlefield();

    // Create HUD (screen coordinates, fixed) - on UI camera
    this.createHud();

    // Create slot machine view (screen coordinates, fixed) - on UI camera
    this.createSlotMachineView();

    // Create minimap (screen coordinates, fixed) - on UI camera
    // Pass the ACTUAL battlefield camera reference directly
    this.createMinimap();

    // Create diagnostic UI
    this.createDiagnosticUI();

    // Set up camera ignore lists AFTER creating all objects
    this.setupCameraIgnore();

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
    this.input.keyboard?.on('keydown-D', () => this.toggleDiagnostic()); // D for diagnostic

    this.updateHud();
    this.statusText.setText('DIAGNOSTIC MODE: Auto-follow DISABLED. Use buttons to test camera.');
  }

  inspectCameras() {
    console.log('========== CAMERA ARCHITECTURE INSPECTION ==========');
    console.log('Total cameras:', this.cameras.cameras.length);
    
    this.cameras.cameras.forEach((cam, i) => {
      console.log(`Camera ${i}:`, {
        name: cam.name,
        id: cam.id,
        x: cam.x,
        y: cam.y,
        width: cam.width,
        height: cam.height,
        scrollX: cam.scrollX,
        scrollY: cam.scrollY,
        zoom: cam.zoom,
        rotation: cam.rotation,
        bounds: cam._bounds ? { x: cam._bounds.x, y: cam._bounds.y, width: cam._bounds.width, height: cam._bounds.height } : null,
        worldView: cam.worldView ? { x: cam.worldView.x, y: cam.worldView.y, width: cam.worldView.width, height: cam.worldView.height } : null,
        viewport: cam._customViewport ? { x: cam._x, y: cam._y, width: cam.width, height: cam.height } : 'default',
        ignoreList: cam._ignoreList ? cam._ignoreList.length : 0,
        renderFlags: cam.renderFlags,
        visible: cam.visible,
        active: cam.active
      });
    });

    console.log('battlefieldCamera reference:', this.battlefieldCamera?.name);
    console.log('uiCamera reference:', this.uiCamera?.name);
    console.log('battlefieldCamera === cameras.main:', this.battlefieldCamera === this.cameras.main);
    console.log('=====================================================');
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
      this.minimap?.hitZone,
      this.diagPanel,
      this.diagButtons,
      this.diagText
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
    const gap = 8;

    let hudHeight = Math.min(50, Math.max(40, height * 0.11));
    let slotHeight = Math.min(120, Math.max(100, height * 0.28));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.13));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12;

    if (totalFixed > height * 0.9) {
      const scale = (height * 0.9) / totalFixed;
      hudHeight = Math.max(36, hudHeight * scale);
      slotHeight = Math.max(90, slotHeight * scale);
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
      slotMachine: { x: width / 2, y: slotTop + slotHeight / 2, width: Math.min(380, width * 0.88), height: slotHeight },
      battlefield: { x: 0, y: battleY, width, height: Math.max(180, height - battleY - minimapHeight) },
      minimap: { x: 0, y: height - minimapHeight, width, height: minimapHeight },
      cameraViewport: { x: 0, y: battleY, width, height: battleH }
    };
  }

  calculatePortraitLayout(width, height) {
    const gap = 8;

    let hudHeight = Math.min(80, Math.max(60, height * 0.09));
    let slotHeight = Math.min(170, Math.max(140, height * 0.19));
    let minimapHeight = Math.min(55, Math.max(45, height * 0.06));

    const totalFixed = hudHeight + slotHeight + minimapHeight + 12;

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
    
    // Reposition diagnostic UI
    if (this.diagPanel) {
      this.repositionDiagnosticUI();
    }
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
    const goldY = hud.height * 0.20;
    const countY = hud.height * 0.45;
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

  createDiagnosticUI() {
    // Create diagnostic panel on UI camera
    this.diagPanel = this.add.container(0, 0).setDepth(300);
    
    const panelBg = this.add.rectangle(0, 0, 300, 280, 0x000000, 0.9).setStrokeStyle(2, 0x00ff00).setOrigin(0.5);
    this.diagPanel.add(panelBg);

    // Title
    const title = this.add.text(0, -120, 'CAMERA DIAGNOSTIC', {
      fontSize: '16px', color: '#00ff00', fontStyle: 'bold', fontFamily: 'monospace'
    }).setOrigin(0.5);
    this.diagPanel.add(title);

    // Camera info display
    this.diagText = this.add.text(0, -90, 'Initializing...', {
      fontSize: '11px', color: '#ffffff', fontFamily: 'monospace', align: 'left'
    }).setOrigin(0.5);
    this.diagPanel.add(this.diagText);

    // Test buttons
    const buttons = [
      { label: 'SCROLL TO 0 (Player Base)', action: () => this.testScrollToPosition(0) },
      { label: 'SCROLL TO MIDPOINT', action: () => this.testScrollToPosition(0.5) },
      { label: 'SCROLL TO MAX (Enemy Base)', action: () => this.testScrollToPosition(1) },
      { label: 'AUTO 0→MID→MAX SEQUENCE', action: () => this.runAutoScrollSequence() },
      { label: 'PRINT CAMERA STATE', action: () => this.printCameraState() }
    ];

    this.diagButtons = [];
    buttons.forEach((btn, i) => {
      const y = -50 + i * 35;
      const bg = this.add.rectangle(0, y, 260, 30, 0x004400).setStrokeStyle(1, 0x00ff00).setInteractive({ useHandCursor: true }).setOrigin(0.5);
      const txt = this.add.text(0, y, btn.label, { fontSize: '11px', color: '#00ff00', fontFamily: 'monospace' }).setOrigin(0.5);
      bg.on('pointerdown', btn.action);
      bg.on('pointerover', () => bg.setFillStyle(0x006600));
      bg.on('pointerout', () => bg.setFillStyle(0x004400));
      this.diagPanel.add([bg, txt]);
      this.diagButtons.push(bg);
    });

    // Close button
    const closeBg = this.add.rectangle(130, -120, 20, 20, 0x440000).setStrokeStyle(1, 0xff0000).setInteractive({ useHandCursor: true }).setOrigin(0.5);
    const closeTxt = this.add.text(130, -120, '×', { fontSize: '14px', color: '#ff0000', fontFamily: 'monospace' }).setOrigin(0.5);
    closeBg.on('pointerdown', () => this.toggleDiagnostic());
    this.diagPanel.add([closeBg, closeTxt]);

    // Initially visible
    this.diagPanel.setVisible(true);
    this.updateDiagnosticPosition();
  }

  toggleDiagnostic() {
    if (this.diagPanel) {
      this.diagPanel.setVisible(!this.diagPanel.visible);
    }
  }

  updateDiagnosticPosition() {
    if (!this.diagPanel || !this.layout) return;
    // Position in top-right of screen (UI coordinates)
    const x = this.scale.width - 160;
    const y = 150;
    this.diagPanel.setPosition(x, y);
  }

  repositionDiagnosticUI() {
    this.updateDiagnosticPosition();
  }

  // ========== DIAGNOSTIC CAMERA TEST METHODS ==========

  testScrollToPosition(normalizedPosition) {
    const cam = this.battlefieldCamera;
    const maxScrollX = this.battleWorldRight - cam.width;
    const targetScrollX = Phaser.Math.Clamp(normalizedPosition * maxScrollX, this.battleWorldLeft, maxScrollX);
    
    // DIRECT SET - no interpolation
    cam.scrollX = targetScrollX;
    
    this.logCameraState(`Direct scroll to ${Math.round(normalizedPosition * 100)}%`);
  }

  runAutoScrollSequence() {
    console.log('========== AUTO SCROLL SEQUENCE START ==========');
    
    const steps = [
      { pos: 0, label: 'Player Base (0%)', delay: 0 },
      { pos: 0.5, label: 'Midpoint (50%)', delay: 1000 },
      { pos: 1, label: 'Enemy Base (100%)', delay: 2000 }
    ];

    steps.forEach((step, i) => {
      this.time.delayedCall(step.delay, () => {
        this.testScrollToPosition(step.pos);
        console.log(`Step ${i+1}: ${step.label} - scrollX=${this.battlefieldCamera.scrollX}, worldView.x=${this.battlefieldCamera.worldView.x}`);
      });
    });

    // Final state log
    this.time.delayedCall(3000, () => {
      this.printCameraState();
      console.log('========== AUTO SCROLL SEQUENCE END ==========');
    });
  }

  printCameraState() {
    const cam = this.battlefieldCamera;
    const maxScrollX = this.battleWorldRight - cam.width;
    const normalized = maxScrollX > 0 ? cam.scrollX / maxScrollX : 0;
    
    const state = {
      cameraName: cam.name,
      cameraId: cam.id,
      scrollX: cam.scrollX,
      scrollY: cam.scrollY,
      worldViewX: cam.worldView?.x,
      worldViewY: cam.worldView?.y,
      worldViewWidth: cam.worldView?.width,
      worldViewHeight: cam.worldView?.height,
      viewportX: cam._x,
      viewportY: cam._y,
      viewportWidth: cam.width,
      viewportHeight: cam.height,
      zoom: cam.zoom,
      bounds: cam._bounds ? { x: cam._bounds.x, y: cam._bounds.y, width: cam._bounds.width, height: cam._bounds.height } : null,
      maxScrollX: maxScrollX,
      normalizedPosition: normalized,
      playerBaseX: this.playerBaseX,
      enemyBaseX: this.enemyBaseX,
      cameraMode: this.cameraMode,
      visibleUnits: this.units.filter(u => u.alive).length
    };
    
    console.log('========== CAMERA STATE ==========');
    console.log(JSON.stringify(state, null, 2));
    console.log('==================================');
    
    // Update diagnostic text
    if (this.diagText) {
      this.diagText.setText([
        `Camera: ${cam.name}`,
        `scrollX: ${Math.round(cam.scrollX)}`,
        `worldView.x: ${Math.round(cam.worldView?.x ?? 0)}`,
        `maxScrollX: ${Math.round(maxScrollX)}`,
        `normalized: ${(normalized * 100).toFixed(1)}%`,
        `mode: ${this.cameraMode}`,
        `viewport: ${cam.width}x${cam.height}`,
        `bounds: ${cam._bounds?.width ?? 'none'}x${cam._bounds?.height ?? 'none'}`,
        `units: ${state.visibleUnits}`
      ].join('\n'));
    }
  }

  logCameraState(action) {
    const cam = this.battlefieldCamera;
    const maxScrollX = this.battleWorldRight - cam.width;
    const normalized = maxScrollX > 0 ? cam.scrollX / maxScrollX : 0;
    console.log(`[${action}] scrollX=${Math.round(cam.scrollX)} worldView.x=${Math.round(cam.worldView?.x ?? 0)} normalized=${(normalized*100).toFixed(1)}% maxScrollX=${Math.round(maxScrollX)}`);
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
    // Pass the ACTUAL battlefield camera reference directly
    this.minimap = new BattleMinimap(this, minimap.x, minimap.y, minimap.width, minimap.height, this.battleWorldWidth, this.battlefieldCamera);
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
    this.cameraModeChangeTime = this.time.now;
  }

  isManualControlActive() {
    if (this.cameraMode === CameraMode.MANUAL) return true;
    // Cooldown period after manual control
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
    this.updateHud();
    return unit;
  }

  spawnEnemyUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'enemy').length;
    const y = this.laneY + (same % 3 - 1) * 27;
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
    // DIAGNOSTIC: Auto-follow completely disabled
    this.cameraFollowTarget = null;

    // Update minimap with current unit positions - pass the ACTUAL battlefield camera
    if (this.minimap) {
      this.minimap.draw(this.units, this.playerBaseX, this.enemyBaseX, this.battlefieldCamera);
    }

    // Update diagnostic display
    if (this.diagText && this.diagPanel.visible) {
      this.printCameraState();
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
    this.cameraMode = CameraMode.MANUAL;

    this.autoButton.txt.setText('AUTO: OFF');
    this.resultOverlay.setVisible(false);
    this.slotName.setText('🎰 Ready to spin!');
    this.slotOdds.setText('The slot decides your next recruit');
    this.enemySlotName.setText('🎰 Waiting...');
    this.enemySlotOdds.setText('AI rolls same slot machine');
    this.statusText.setText('DIAGNOSTIC MODE: Auto-follow DISABLED. Use buttons to test camera.');

    if (this.slotMachineView) {
      this.slotMachineView.setSpinningState(false);
    }

    this.centerCameraOnWorld();
    this.updateHud();
  }

  shutdown() {
    this.slot?.destroy();
    this.enemySlot?.destroy();
    this.slotMachineView?.destroy();
    this.minimap?.destroy();
    this.diagPanel?.destroy();
    this.events.removeAllListeners();
  }
}