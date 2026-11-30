import Phaser from 'phaser';

export default class BattleMinimap {
  constructor(scene, x, y, width, height, worldWidth) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.worldWidth = worldWidth;
    this.visible = true;

    // Graphics for drawing - fixed to screen, highest depth
    this.graphics = scene.add.graphics();
    this.graphics.setScrollFactor(0);
    this.graphics.setDepth(1000); // Above HUD (100), slot (150), result overlay (200), battlefield (0-10)
    this.graphics.setVisible(true);

    // Interactive hit area for camera control via minimap
    this.hitZone = scene.add.zone(x, y, width, height)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true, draggable: false })
      .setScrollFactor(0)
      .setDepth(1001);
    this.hitZone.setVisible(true);

    // Make hitZone capture all pointer events to prevent pass-through
    this.hitZone.on('pointerdown', (pointer) => {
      // Stop propagation so battlefield drag doesn't also trigger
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
    });

    this.hitZone.on('pointerupoutside', (pointer) => {
      if (pointer.event && typeof pointer.event.stopPropagation === 'function') {
        pointer.event.stopPropagation();
      }
    });

    // Ensure minimap stays on top by bringing to top on each update
    scene.events.on('postupdate', () => {
      if (this.visible) {
        this.graphics.setDepth(1000);
        this.hitZone.setDepth(1001);
      }
    });
  }

  onMinimapPointerDown(pointer) {
    const worldX = this.minimapToWorldX(pointer.x);
    this.scrollCameraTo(worldX);
  }

  onMinimapPointerMove(pointer) {
    if (pointer.isDown) {
      const worldX = this.minimapToWorldX(pointer.x);
      this.scrollCameraTo(worldX);
    }
  }

  minimapToWorldX(screenX) {
    const localX = screenX - this.x;
    return (localX / this.width) * this.worldWidth;
  }

  scrollCameraTo(worldX) {
    const camera = this.scene.battlefieldCamera;
    const targetScrollX = worldX - camera.width / 2;
    camera.scrollX = Phaser.Math.Clamp(
      targetScrollX,
      this.scene.battleWorldLeft,
      this.scene.battleWorldRight - camera.width
    );
    // Trigger manual control cooldown on the scene
    this.scene.cameraManualControlUntil = this.scene.time.now + this.scene.cameraManualCooldownMs;
    this.scene.cameraFollowTarget = null; // Clear follow target so camera stays where user put it
    
    // Debug log
    console.log('[Minimap] scrollCameraTo:', { worldX, targetScrollX, cameraScrollX: camera.scrollX, cameraWidth: camera.width });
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

    // Main camera viewing window - use the ACTUAL battlefield camera scrollX
    const viewX = this.worldToMinimapX(camera.scrollX);
    const viewWidth = (camera.width / this.worldWidth) * this.width;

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
    // Graphics position is handled in draw() via this.x/this.y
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