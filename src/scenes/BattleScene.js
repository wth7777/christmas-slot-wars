import Phaser from 'phaser';
import { BALANCE } from '../data/balance.js';
import { UNITS, rollUnit } from '../data/units.js';
import SlotMachineView from '../ui/SlotMachineView.js';
import BattleMinimap from '../ui/BattleMinimap.js';
import { Unit } from '../entities/Unit.js';
import { christmasAudio } from '../audio/christmas-audio.js';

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

    // Camera layer registries.
    // ef9f86c fix preserved: battlefieldCamera.ignore(UI) + scrollFactor 0 +
    // forced _worldView sync. Extended: the UI camera also ignores every world
    // object, so each camera renders exactly its own layer and neither can
    // paint over the other.
    this.uiObjects = [];     // rendered ONLY by the UI camera
    this.worldObjects = [];  // rendered ONLY by the battlefield camera

    // UI element references
    this.titleText = null;
    this.resultOverlay = null;
    this.resultText = null;
    this.resultSub = null;
    this.playerMachine = null;
    this.aiMachine = null;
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
    // Store sprite metadata for manual loading
    this.spriteMetadata = [];

    const spriteIds = [
      'gingerbread-fighter',
      'elf-archer',
      'snowman-soldier',
      'candy-cane-skeleton',
      'nutcracker-guard',
      'frost-wizard',
      'reindeer-lancer',
      'yeti-brute',
      'grinch-warrior',  // Elite unit (loaded for future use, not in pool)
      'santa-warrior',   // Elite unit (loaded for future use, not in pool)
      'ice-knight'       // Elite unit (loaded for future use, not in pool)
    ];

    const animTypes = ['idle', 'walk', 'attack', 'hurt', 'die'];

    // Collect sprite metadata - will load manually
    // Use import.meta.env.BASE_URL for correct base path (GitHub Pages, etc.)
    const BASE_URL = import.meta.env.BASE_URL || '/';
    for (const spriteId of spriteIds) {
      for (const animType of animTypes) {
        const key = `${spriteId}-${animType}`;
        const url = `${BASE_URL}assets/sprites/${spriteId}/${animType}.png`;
        this.spriteMetadata.push({ key, url });
      }
    }
  }

  create() {
    // Scene-restart safety: scene.restart() re-enters create() with this scene
    // INSTANCE still holding the previous run's units and camera registries.
    // Clear stale state synchronously HERE — before the update loop resumes —
    // so the async loader delay can't leave destroyed units in play (the
    // update loop would otherwise touch destroyed sprites and crash). On a
    // fresh boot this is a no-op.
    if (this.units && this.units.length) {
      this.units.forEach(u => u.destroy?.());
      this.units = [];
    }
    this.uiObjects = [];
    this.worldObjects = [];
    this.playerGold = BALANCE.startingGold;
    this.enemyGold = BALANCE.startingGold;
    const bootTime = Date.now();
    this.lastPlayerSpawn = bootTime;
    this.lastEnemySpawn = bootTime;
    this.auto = false;
    this.gameOver = false;
    this.playerSpinInProgress = false;
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;
    this.isDraggingCamera = false;
    this.cameraFollowTarget = null;
    this.cameraMode = CameraMode.AUTO_FOLLOW;
    // Block update() while the scene re-initialises (async loader gap after a
    // restart would otherwise tick destroyed machines/minimap references)
    this._layoutInitialized = false;

    // First, manually load all sprites before proceeding
    this.loadSpritesManually().then(() => {
      this.loadComplete = true;
      this.initGame();
    }).catch(error => {
      console.error('[BattleScene] Failed to load sprites:', error);
    });
  }

  // Manual sprite loading to bypass broken Phaser.loader with Vite
  async loadSpritesManually() {
    for (const { key, url } of this.spriteMetadata) {
      try {
        // Fetch the sprite image
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} for ${url}`);
        }

        // Verify it's actually a PNG image
        const contentType = response.headers.get('content-type');
        if (contentType && !contentType.includes('image')) {
          throw new Error(`Expected image, got ${contentType} for ${url}`);
        }

        // Convert to Image
        const img = new Image();
        const blob = await response.blob();
        img.src = URL.createObjectURL(blob);

        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        // Add to Phaser's texture manager as a spritesheet
        // Frame: 64x64, 4 frames horizontally
        this.textures.addSpriteSheet(key, img, {
          frameWidth: 64,
          frameHeight: 64
        });
      } catch (error) {
        console.error('[loadSpritesManually] ERROR loading', key, ':', error.message);
      }
    }
  }

  initGame() {
    // ========== TWO-CAMERA ARCHITECTURE (extends ef9f86c) ==========
    // cameras.main is the battlefield camera: created first, rendered FIRST
    // (bottom). The UI camera is added last and rendered LAST (on top), so UI
    // can never be painted over by the battlefield - even transiently during
    // resizes. Each camera renders only its own layer via ignore():
    //   - battlefieldCamera ignores every UI object (ef9f86c behavior kept)
    //   - uiCamera ignores every world object (the previously missing half)
    this.battlefieldCamera = this.cameras.main;
    this.battlefieldCamera.setName('BattlefieldCamera');
    this.battlefieldCamera.setBounds(
      this.battleWorldLeft,
      0,
      this.battleWorldWidth,
      this.battleWorldHeight
    );

    this.uiCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCamera.setName('UICamera');
    this.uiCamera.setScroll(0, 0);

    // One shared audio engine for the whole game (module singleton — scene
    // restarts never create a second instance or duplicate listeners)
    this.audio = christmasAudio;

    // Initialize layout FIRST - before creating any UI
    this.updateLayout();
    this._layoutInitialized = true;

    // CRITICAL: Center battlefield camera on world middle initially
    this.centerCameraOnWorld();

    // Apply camera viewport to restrict rendering to battlefield area
    this.updateCameraViewport();

    // Draw battlefield (world coordinates) - battlefield camera only
    this.drawBattlefield();

    // Create the two slot machines + title + result overlay (UI camera only)
    this.createUi();

    // Create minimap (screen coordinates, fixed) - UI camera only
    this.createMinimap();

    // Apply camera layer separation AFTER creating all objects
    this.applyCameraLayers();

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

    // Keyboard shortcuts
    this.input.keyboard?.on('keydown-SPACE', () => this.startPlayerSpin());
    this.input.keyboard?.on('keydown-A', () => this.toggleAuto());
    this.input.keyboard?.on('keydown-R', () => this.resetBattle());

    this.updateHud();
    this.playerMachine?.setStatus('Press SPIN to recruit!');
    this.aiMachine?.setStatus('AI recruits after each of your spins.');
  }

  // ---------- Camera layer registration ----------

  // UI objects: fixed to screen, rendered only by the UI camera
  registerUiObject(obj) {
    if (!obj) return;
    this.uiObjects.push(obj);
    this.battlefieldCamera?.ignore(obj);
  }

  // World objects: rendered only by the battlefield camera
  registerWorldObject(obj) {
    if (!obj) return;
    this.worldObjects.push(obj);
    this.uiCamera?.ignore(obj);
  }

  applyCameraLayers() {
    for (const el of this.uiObjects) {
      if (el && el.active !== false) this.battlefieldCamera?.ignore(el);
    }
    for (const el of this.worldObjects) {
      if (el && el.active !== false) this.uiCamera?.ignore(el);
    }
  }

  scheduleLayoutRefresh(delayMs) {
    clearTimeout(this._resizeDebounceTimer);
    this._resizeDebounceTimer = setTimeout(() => {
      if (this._layoutInitialized && this.scene?.sys?.settings?.active) {
        this.forceLayoutRefresh();
      }
    }, delayMs);
  }

  // ---------- Layout ----------
  // Regions are computed to be strictly non-overlapping: slim title bar on
  // top, player machine LEFT and AI machine RIGHT flanking the battlefield in
  // landscape (stacked in portrait), minimap full-width at the bottom. No
  // magic minimum heights that overflow into neighbouring regions.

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

    this.validateLayout(width, height);
  }

  validateLayout(canvasWidth, canvasHeight) {
    const sections = [
      { name: 'playerMachine', bounds: this.layout.playerMachine },
      { name: 'aiMachine', bounds: this.layout.aiMachine },
      { name: 'battlefield', bounds: this.layout.battlefield },
      { name: 'minimap', bounds: this.layout.minimap }
    ];

    for (const section of sections) {
      const b = section.bounds;
      if (b.x < 0 || b.y < 0 || b.x + b.width > canvasWidth || b.y + b.height > canvasHeight) {
        console.warn(`[Layout] ${section.name} out of bounds:`, b, 'canvas:', canvasWidth, 'x', canvasHeight);
      }
    }

    const overlap = (a, b) =>
      a.x < b.x + b.width && b.x < a.x + a.width &&
      a.y < b.y + b.height && b.y < a.y + a.height;

    if (overlap(this.layout.playerMachine, this.layout.battlefield) ||
        overlap(this.layout.aiMachine, this.layout.battlefield) ||
        overlap(this.layout.minimap, this.layout.battlefield)) {
      console.warn('[Layout] UI regions overlap the battlefield:', this.layout);
    }
  }

  calculateLandscapeLayout(width, height) {
    const margin = 6;
    const gap = 6;

    const titleH = Math.min(28, Math.max(20, Math.round(height * 0.07)));
    const minimapH = Phaser.Math.Clamp(Math.round(height * 0.12), 34, 48);

    const machineTop = titleH + gap;
    const machineBottom = height - minimapH - gap - 4;
    const machineH = Math.max(120, machineBottom - machineTop);

    const playerW = Phaser.Math.Clamp(Math.round(width * 0.30), 176, 252);
    const aiW = Phaser.Math.Clamp(Math.round(width * 0.27), 156, 224);

    const fieldLeft = margin + playerW + gap;
    const fieldRight = width - margin - aiW - gap;
    const fieldW = Math.max(120, fieldRight - fieldLeft);

    const battlefield = {
      x: fieldLeft, y: machineTop, width: fieldW, height: machineH
    };

    return {
      width,
      height,
      isLandscape: true,
      title: { x: width / 2, y: titleH / 2 + 2 },
      playerMachine: { x: margin + playerW / 2, y: machineTop + machineH / 2, width: playerW, height: machineH },
      aiMachine: { x: width - margin - aiW / 2, y: machineTop + machineH / 2, width: aiW, height: machineH },
      battlefield,
      minimap: { x: margin, y: height - minimapH - 4, width: width - margin * 2, height: minimapH },
      cameraViewport: { ...battlefield }
    };
  }

  calculatePortraitLayout(width, height) {
    const margin = 6;
    const gap = 6;

    const titleH = Math.min(26, Math.max(18, Math.round(height * 0.035)));
    const minimapH = 40;

    const playerH = Phaser.Math.Clamp(Math.round(height * 0.20), 122, 168);
    const aiH = Phaser.Math.Clamp(Math.round(height * 0.16), 98, 136);

    let y = titleH + gap;

    const playerMachine = { x: width / 2, y: y + playerH / 2, width: width - margin * 2, height: playerH };
    y += playerH + gap;

    const aiMachine = { x: width / 2, y: y + aiH / 2, width: width - margin * 2, height: aiH };
    y += aiH + gap;

    const fieldBottom = height - minimapH - gap - 4;
    const battlefield = {
      x: margin, y, width: width - margin * 2, height: Math.max(120, fieldBottom - y)
    };

    return {
      width,
      height,
      isLandscape: false,
      title: { x: width / 2, y: titleH / 2 + 2 },
      playerMachine,
      aiMachine,
      battlefield,
      minimap: { x: margin, y: height - minimapH - 4, width: width - margin * 2, height: minimapH },
      cameraViewport: { ...battlefield }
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
          this.battleWorldRight - this.battlefieldCamera.width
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

  // Update camera to follow frontline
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

    const { title, playerMachine, aiMachine, battlefield, minimap } = this.layout;

    if (this.fullScreenBg) {
      this.fullScreenBg.setDisplaySize(this.scale.width, this.scale.height);
    }

    if (this.titleText) {
      this.titleText.setPosition(title.x, title.y);
    }

    if (this.gearButton) {
      const gearX = this.layout.width - 22;
      this.gearButton.bg.setPosition(gearX, title.y);
      this.gearButton.txt.setPosition(gearX, title.y);
      this.gearButton.zone.setPosition(gearX, title.y);
    }

    if (this.playerMachine) {
      this.playerMachine.setPosition(playerMachine.x, playerMachine.y);
      this.playerMachine.resize(playerMachine.width, playerMachine.height, this.layout.isLandscape);
    }

    if (this.aiMachine) {
      this.aiMachine.setPosition(aiMachine.x, aiMachine.y);
      this.aiMachine.resize(aiMachine.width, aiMachine.height, this.layout.isLandscape);
    }

    if (this.minimap) {
      this.minimap.setPosition(minimap.x, minimap.y);
      this.minimap.setSize(minimap.width, minimap.height);
    }

    this.repositionOverlays();
    this.applyCameraLayers();
  }

  repositionOverlays() {
    if (!this.layout) return;
    const { battlefield } = this.layout;

    if (this.resultOverlay) {
      this.resultOverlay.setPosition(
        battlefield.x + battlefield.width / 2,
        battlefield.y + battlefield.height / 2
      );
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

  // ---------- UI creation ----------

  createUi() {
    const { playerMachine, aiMachine } = this.layout;

    this.titleText = this.add.text(0, 0, '🎄 CHRISTMAS SLOT WARS', {
      fontFamily: 'Georgia, serif', fontSize: '18px', color: '#ffe6a1',
      stroke: '#40251d', strokeThickness: 3
    }).setOrigin(0.5).setDepth(100).setScrollFactor(0);
    this.registerUiObject(this.titleText);

    // Audio settings gear (opens the DOM settings popup — music/SFX toggles
    // and volume sliders live there to keep the title bar uncluttered)
    const gearX = this.layout.width - 22;
    const gearBg = this.add.rectangle(gearX, this.layout.title.y, 26, 20, 0x316d4c)
      .setStrokeStyle(1, 0xf4d58a, 0.9).setDepth(101).setScrollFactor(0);
    const gearTxt = this.add.text(gearX, this.layout.title.y, '⚙', {
      fontFamily: 'Arial', fontSize: '13px', color: '#ffe6a1'
    }).setOrigin(0.5).setDepth(102).setScrollFactor(0);
    const gearZone = this.add.zone(gearX, this.layout.title.y, 34, 30)
      .setOrigin(0.5).setDepth(103).setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    gearZone.on('pointerdown', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      // Toggle the DOM audio settings panel (defined in index.html)
      const panel = document.getElementById('audio-settings');
      if (panel) panel.classList.toggle('hidden');
    });
    this.gearButton = { bg: gearBg, txt: gearTxt, zone: gearZone };
    this.registerUiObject(gearBg);
    this.registerUiObject(gearTxt);
    this.registerUiObject(gearZone);

    // Player machine (left) - the only interactive machine
    this.playerMachine = new SlotMachineView(this, {
      mode: 'player',
      x: playerMachine.x,
      y: playerMachine.y,
      width: playerMachine.width,
      height: playerMachine.height,
      isLandscape: this.layout.isLandscape
    });
    this.playerMachine.setDepth(150);
    this.playerMachine.setSpinCallback(() => this.startPlayerSpin());
    this.playerMachine.setAutoCallback(() => this.toggleAuto());
    this.playerMachine.setResetCallback(() => this.resetBattle());
    this.playerMachine.setAutoLabel('AUTO: OFF');
    this.registerUiObject(this.playerMachine);

    // AI machine (right) - display only, visually distinct
    this.aiMachine = new SlotMachineView(this, {
      mode: 'ai',
      x: aiMachine.x,
      y: aiMachine.y,
      width: aiMachine.width,
      height: aiMachine.height,
      isLandscape: this.layout.isLandscape
    });
    this.aiMachine.setDepth(150);
    this.aiMachine.setUnitName(null, false);
    this.registerUiObject(this.aiMachine);

    // Battle result overlay (end screen)
    this.resultOverlay = this.add.container(0, 0).setDepth(200).setVisible(false).setScrollFactor(0);
    const panel = this.add.rectangle(0, 0, 400, 170, 0x09231d, 0.96).setStrokeStyle(4, 0xd8bd69);
    this.resultText = this.add.text(0, -25, '', { fontSize: '30px', color: '#ffe6a1', fontStyle: 'bold' }).setOrigin(0.5);
    this.resultSub = this.add.text(0, 25, '', { fontSize: '14px', color: '#ffffff' }).setOrigin(0.5);
    const again = this.makeButton(0, 65, 140, 35, 'PLAY AGAIN', 0xb52f3e, () => this.resetBattle(), this.resultOverlay);
    this.resultOverlay.add([panel, this.resultText, this.resultSub]);
    this.registerUiObject(this.resultOverlay);
  }

  createMinimap() {
    const minimapLayout = this.layout?.minimap ?? {
      x: 0,
      y: this.scale.height - 50,
      width: this.scale.width,
      height: 50
    };
    try {
      this.minimap = new BattleMinimap(this, minimapLayout.x, minimapLayout.y, minimapLayout.width, minimapLayout.height, this.battleWorldWidth, this.battlefieldCamera);
      this.registerUiObject(this.minimap.graphics);
      this.registerUiObject(this.minimap.hitZone);
    } catch (error) {
      console.error('[BattleScene] Failed to create minimap:', error);
      this.minimap = null;
    }
  }

  setupInput() {
    this.input.on('pointerdown', (pointer) => {
      if (!this.layout) return;
      const { battlefield, minimap } = this.layout;

      const inBattlefield = pointer.x >= battlefield.x && pointer.x <= battlefield.x + battlefield.width &&
                            pointer.y >= battlefield.y && pointer.y <= battlefield.y + battlefield.height;
      const overMinimap = pointer.x >= minimap.x && pointer.x <= minimap.x + minimap.width &&
                          pointer.y >= minimap.y && pointer.y <= minimap.y + minimap.height;

      // Only battlefield drags (machines and minimap handle their own input)
      if (inBattlefield && !overMinimap) {
        this.enterManualMode();
        this.isDraggingCamera = true;
        this.dragStartX = pointer.x;
        this.dragStartScrollX = this.battlefieldCamera.scrollX;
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
    this.registerWorldObject(this.fullScreenBg);

    this.worldBg = this.add.rectangle(this.battleWorldWidth / 2, this.battleWorldHeight / 2, this.battleWorldWidth, this.battleWorldHeight, 0x173d32).setOrigin(0.5).setDepth(0);
    this.registerWorldObject(this.worldBg);

    this.hill1 = this.add.ellipse(400, 150, 800, 200, 0x214b3b).setDepth(1);
    this.hill2 = this.add.ellipse(1600, 150, 900, 220, 0x214b3b).setDepth(1);
    this.registerWorldObject(this.hill1);
    this.registerWorldObject(this.hill2);

    this.ground = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 50, this.battleWorldWidth, 200, 0xe8f4ed).setOrigin(0.5).setDepth(2);
    this.groundLine = this.add.rectangle(this.battleWorldWidth / 2, this.laneY + 45, this.battleWorldWidth, 7, 0xd6e9e1).setOrigin(0.5).setDepth(3);
    this.registerWorldObject(this.ground);
    this.registerWorldObject(this.groundLine);

    this.lane = this.add.rectangle(this.battleWorldWidth / 2, this.laneY, this.battleWorldWidth - 100, 90, 0xc6d9d1).setOrigin(0.5).setDepth(4);
    this.lane.setStrokeStyle(3, 0xffffff, 0.55);
    this.registerWorldObject(this.lane);

    this.decorations = [];
    for (let i = 0; i < 30; i++) {
      const x = 50 + i * 78;
      const tri1 = this.add.triangle(x, this.laneY - 60, 0, -40, -20, 0, 20, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const tri2 = this.add.triangle(x, this.laneY - 45, 0, -40, -24, 0, 24, 0, i % 2 ? 0x1c6b48 : 0x277d50).setDepth(5);
      const circle1 = this.add.circle(x, this.laneY - 68, 4, 0xf4f6ef).setDepth(5);
      const circle2 = this.add.circle(x, this.laneY + 56, 4, 0xd6b24e).setDepth(5);
      this.decorations.push(tri1, tri2, circle1, circle2);
      this.registerWorldObject(tri1);
      this.registerWorldObject(tri2);
      this.registerWorldObject(circle1);
      this.registerWorldObject(circle2);
    }

    this.snow = [];
    for (let i = 0; i < 100; i++) {
      const flake = this.add.circle(Phaser.Math.Between(0, this.battleWorldWidth), Phaser.Math.Between(0, this.battleWorldHeight), Phaser.Math.Between(1, 3), 0xffffff, 0.65).setDepth(6);
      this.snow.push({ obj: flake, speed: Phaser.Math.FloatBetween(15, 55), drift: Phaser.Math.FloatBetween(-10, 10) });
      this.registerWorldObject(flake);
    }

    this.frontlineText = this.add.text(this.battleWorldWidth / 2, this.laneY - 80, 'NORTH POLE FRONTLINE', {
      fontFamily: 'Georgia, serif', fontSize: '24px', color: '#f8fff8',
      stroke: '#16372a', strokeThickness: 5, letterSpacing: 3
    }).setOrigin(0.5).setAlpha(0.8).setDepth(7);
    this.registerWorldObject(this.frontlineText);

    this.yourArmyText = this.add.text(this.playerBaseX, this.laneY + 80, 'YOUR ARMY', { fontSize: '13px', color: '#236b48', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);
    this.opponentText = this.add.text(this.enemyBaseX, this.laneY + 80, 'OPPONENT', { fontSize: '13px', color: '#a62e39', fontStyle: 'bold' }).setOrigin(0.5).setDepth(7);
    this.registerWorldObject(this.yourArmyText);
    this.registerWorldObject(this.opponentText);

    this.playerBaseMarker = this.add.rectangle(this.playerBaseX, this.laneY, 30, 120, 0x33cc66, 0.5).setStrokeStyle(3, 0x33cc66).setDepth(8);
    this.enemyBaseMarker = this.add.rectangle(this.enemyBaseX, this.laneY, 30, 120, 0xff4444, 0.5).setStrokeStyle(3, 0xff4444).setDepth(8);
    this.registerWorldObject(this.playerBaseMarker);
    this.registerWorldObject(this.enemyBaseMarker);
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
  // The slot machine is the ONLY way the player recruits. The AI recruits via
  // the same rollUnit() pool with identical weights; the AI machine only
  // visualises those decisions.

  startPlayerSpin() {
    if (this.gameOver || this.playerMachine?.isSpinning) return;
    if (this.playerSpinInProgress) return;

    const unit = rollUnit();

    if (this.playerGold < unit.cost) {
      this.playerMachine?.setStatus(`Not enough gold for ${unit.name}!`);
      return;
    }

    this.playerSpinInProgress = true;
    this.playerGold -= unit.cost;
    this.updateHud();

    this.playerMachine.spin(unit, (resultUnit) => {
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
    // Audio: successful player recruitment (AI recruitment stays silent to
    // avoid sound spam in large battles)
    this.audio?.play('recruit');
    this.playerMachine?.setStatus(`${unit.emoji} ${unit.name} joined your army!`);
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
    // Visual reveal on the AI machine (display only - the spawn has already
    // happened; AI timing, decisions and probabilities are unchanged)
    this.aiMachine?.spin(unit);
    this.aiMachine?.setStatus(`AI deployed ${unit.name}!`);
    this.aiSpawnPending = false;
    this.pendingAIUnit = null;
    this.updateHud();
  }

  spawnPlayerUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'player').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'player', definition, this.playerSpawnX, y, this.battleWorldLeft, this.battleWorldRight);
    this.units.push(unit);
    this.registerWorldObject(unit.container);
    this.lastPlayerSpawn = this.time.now;
    this.updateHud();
    return unit;
  }

  spawnEnemyUnit(definition) {
    const same = this.units.filter(u => u.alive && u.team === 'enemy').length;
    const y = this.laneY + (same % 3 - 1) * 27;
    const unit = new Unit(this, 'enemy', definition, this.enemySpawnX, y, this.battleWorldLeft, this.battleWorldRight);
    this.units.push(unit);
    this.registerWorldObject(unit.container);
    this.lastEnemySpawn = this.time.now;
    this.updateHud();
    return unit;
  }

  toggleAuto() {
    this.auto = !this.auto;
    this.playerMachine?.setAutoLabel(`AUTO: ${this.auto ? 'ON' : 'OFF'}`);
  }

  updateHud() {
    const playerCount = this.units.filter(u => u.alive && u.team === 'player').length;
    const enemyCount = this.units.filter(u => u.alive && u.team === 'enemy').length;
    this.playerMachine?.setGold(Math.floor(this.playerGold));
    this.playerMachine?.setCount(playerCount);
    this.aiMachine?.setGold(Math.floor(this.enemyGold));
    this.aiMachine?.setCount(enemyCount);
  }

  update(time, delta) {
    if (this.gameOver) return;
    // Scene not fully (re)initialised yet — nothing safe to tick
    if (!this._layoutInitialized) return;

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
    if (this.auto && !this.playerMachine?.isSpinning && !this.playerSpinInProgress && time - this.lastPlayerSpawn >= BALANCE.recruitInterval) {
      this.startPlayerSpin();
      this.lastPlayerSpawn = time;
    }

    // Update units
    for (const unit of [...this.units]) unit.update(delta, this.units, time);
    if (this.units.length > 100) this.units = this.units.filter(u => u.alive);

    this.updateHud();

    const isManualActive = this.isManualControlActive();

    // Switch back to auto-follow after cooldown expires
    if (this.cameraMode === CameraMode.MANUAL) {
      const cooldownExpired = this.time.now >= this.cameraModeChangeTime + this.cameraManualCooldownMs;
      if (cooldownExpired) {
        this.cameraMode = CameraMode.AUTO_FOLLOW;
      }
    }

    this.calculateCameraFollowTarget();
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
    this.playerMachine?.setAutoLabel('AUTO: OFF');
    this.resultText.setText(won ? '🎄 VICTORY!' : '💔 DEFEAT');
    this.resultSub.setText(won ? 'The North Pole is safe... for now!' : 'The enemy overran your toy workshop.');
    this.resultOverlay.setVisible(true);
    this.playerMachine?.setStatus(won ? 'You won the battle!' : 'Your army has fallen!');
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

    this.playerMachine?.setAutoLabel('AUTO: OFF');
    this.resultOverlay?.setVisible(false);
    this.playerMachine?.setStatus('Press SPIN to recruit!');
    this.playerMachine?.resetReels();
    this.aiMachine?.setStatus('AI recruits after each of your spins.');
    this.aiMachine?.resetReels();

    this.centerCameraOnWorld();
    this.updateHud();
  }

  // Calculate camera follow target - called every frame in AUTO_FOLLOW mode
  calculateCameraFollowTarget() {
    if (this.cameraMode !== CameraMode.AUTO_FOLLOW || this.units.length === 0) {
      this.cameraFollowTarget = null;
      return;
    }

    const aliveUnits = this.units.filter(u => u.alive);
    if (aliveUnits.length === 0) {
      this.cameraFollowTarget = null;
      return;
    }

    const playerUnits = aliveUnits.filter(u => u.team === 'player');
    const enemyUnits = aliveUnits.filter(u => u.team === 'enemy');

    if (playerUnits.length > 0 && enemyUnits.length > 0) {
      const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
      const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
      const frontlineX = (rightmostPlayer.x + leftmostEnemy.x) / 2;
      this.cameraFollowTarget = frontlineX;
    } else if (playerUnits.length > 0) {
      const rightmostPlayer = playerUnits.reduce((max, u) => u.x > max.x ? u : max, playerUnits[0]);
      this.cameraFollowTarget = Math.min(rightmostPlayer.x + 300, this.battleWorldRight - this.battlefieldCamera.width / 2);
    } else if (enemyUnits.length > 0) {
      const leftmostEnemy = enemyUnits.reduce((min, u) => u.x < min.x ? u : min, enemyUnits[0]);
      this.cameraFollowTarget = Math.max(leftmostEnemy.x - 300, this.battleWorldLeft + this.battlefieldCamera.width / 2);
    } else {
      this.cameraFollowTarget = null;
    }
  }

  shutdown() {
    this.playerMachine = null;
    this.aiMachine = null;
    this.minimap?.destroy();
    this.events.removeAllListeners();
  }
}
