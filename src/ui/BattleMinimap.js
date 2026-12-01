import Phaser from 'phaser';

export default class BattleMinimap {
  constructor(scene, x, y, width, height, worldWidth, battlefieldCamera) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.worldWidth = worldWidth;
    this.visible = true;

    // Store reference to the ACTUAL battlefield camera
    this.battlefieldCamera = battlefieldCamera;

    // Graphics for drawing - fixed to screen, highest depth
    this.graphics = scene.add.graphics();
    this.graphics.setScrollFactor(0);
    this.graphics.setDepth(1000);
    this.graphics.setVisible(true);

    // Interactive hit area for camera control via minimap
    this.hitZone = scene.add.zone(x, y, width, height)
      .setOrigin(0)
      .setInteractive({ 
        useHandCursor: true, 
        draggable: false,
        hitArea: new Phaser.Geom.Rectangle(0, 0, width, height),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains
      })
      .setScrollFactor(0)
      .setDepth(1001);
    this.hitZone.setVisible(true);

    // Handle pointer events with proper propagation control
    // Works for both mouse and touch
    this.hitZone.on('pointerdown', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.onMinimapPointerDown(pointer);
    });

    this.hitZone.on('pointermove', (pointer) => {
      if (pointer.isDown) {
        if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
          pointer.event.stopPropagation();
        }
        this.onMinimapPointerMove(pointer);
      }
    });

    this.hitZone.on('pointerup', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.scene.exitManualMode();
    });

    this.hitZone.on('pointerupoutside', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.scene.exitManualMode();
    });

    // Also handle touch events explicitly for mobile
    this.hitZone.on('touchstart', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.onMinimapPointerDown(pointer);
    });

    this.hitZone.on('touchmove', (pointer) => {
      if (pointer.isDown) {
        if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
          pointer.event.stopPropagation();
        }
        this.onMinimapPointerMove(pointer);
      }
    });

    this.hitZone.on('touchend', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.scene.exitManualMode();
    });

    this.hitZone.on('touchcancel', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
      this.scene.exitManualMode();
    });

    // Ensure minimap stays on top
    scene.events.on('postupdate', () => {
      if (this.visible) {
        this.graphics.setDepth(1000);
        this.hitZone.setDepth(1001);
      }
    });
  }

  onMinimapPointerDown(pointer) {
    this.enterManualMode();
    const worldX = this.minimapToWorldX(pointer.x);
    this.scrollCameraTo(worldX);
  }

  onMinimapPointerMove(pointer) {
    if (pointer.isDown) {
      const worldX = this.minimapToWorldX(pointer.x);
      this.scrollCameraTo(worldX);
    }
  }

  enterManualMode() {
    // Signal to scene that manual control is active
    this.scene.enterManualMode();
  }

  minimapToWorldX(screenX) {
    const localX = screenX - this.x;
    // Clamp localX to minimap bounds
    const clampedX = Phaser.Math.Clamp(localX, 0, this.width);
    return (clampedX / this.width) * this.worldWidth;
  }

  scrollCameraTo(worldX) {
    // Use the STORED battlefield camera reference directly
    const camera = this.battlefieldCamera;
    const targetScrollX = worldX - camera.width / 2;
    camera.scrollX = Phaser.Math.Clamp(
      targetScrollX,
      this.scene.battleWorldLeft,
      this.scene.battleWorldRight - camera.width
    );
    // CRITICAL: Force worldView update - Phaser scrollX setter may not update worldView in this version
    if (camera._worldView) {
      camera._worldView.x = camera.scrollX;
      camera.dirty = true;
    }

    // Debug log
    console.log('[Minimap] scrollCameraTo:', { 
      worldX, 
      targetScrollX, 
      cameraScrollX: camera.scrollX, 
      cameraWorldViewX: camera._worldView?.x,
      cameraWidth: camera.width,
      minScroll: this.scene.battleWorldLeft,
      maxScroll: this.scene.battleWorldRight - camera.width
    });
  }

  worldToMinimapX(worldX) {
    return this.x + (worldX / this.worldWidth) * this.width;
  }

  draw(units, playerBaseX, enemyBaseX, camera) {
    if (!this.visible) return;

    const g = this.graphics;
    g.clear();

    // Background
    g.fillStyle(0x1a1a2e, 0.95);
    g.fillRect(this.x, this.y, this.width, this.height);

    // Border
    g.lineStyle(2, 0xd8bd69, 1);
    g.strokeRect(this.x, this.y, this.width, this.height);

    // Bases
    this.drawBase(playerBaseX, 0x33cc66);
    this.drawBase(enemyBaseX, 0xff4444);

    // Units
    for (const unit of units) {
      if (!unit.alive) continue;
      const mapX = this.worldToMinimapX(unit.x);
      const color = unit.team === 'player' ? 0x33cc66 : 0xff4444;

      g.fillStyle(color, 1);
      g.fillCircle(mapX, this.y + this.height / 2, 3);
    }

    // Main camera viewing window - ALWAYS derived from the ACTUAL battlefield camera's scrollX
    // Use the stored reference, not the passed camera parameter (which might be different)
    const actualCamera = this.battlefieldCamera;
    const viewX = this.worldToMinimapX(actualCamera.scrollX);
    const viewWidth = (actualCamera.width / this.worldWidth) * this.width;

    g.lineStyle(2, 0xffffff, 0.9);
    g.strokeRect(viewX, this.y, viewWidth, this.height);

    // Semi-transparent fill for camera view
    g.fillStyle(0xffffff, 0.15);
    g.fillRect(viewX, this.y, viewWidth, this.height);
  }

  drawBase(worldX, color) {
    const mapX = this.worldToMinimapX(worldX);
    this.graphics.fillStyle(color, 1);
    this.graphics.fillRect(
      mapX - 4,
      this.y + 3,
      8,
      this.height - 6
    );
  }

  setPosition(x, y) {
    this.x = x;
    this.y = y;
    this.hitZone.setPosition(x, y);
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
    this.hitZone.setSize(width, height);
  }

  setVisible(visible) {
    this.visible = visible;
    this.graphics.setVisible(visible);
    this.hitZone.setVisible(visible);
  }

  destroy() {
    this.hitZone.destroy();
    this.graphics.destroy();
  }
}