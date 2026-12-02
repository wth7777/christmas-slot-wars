import Phaser from 'phaser';
import { RECRUITABLE_UNITS } from '../data/units.js';

const PLAYER_THEME = {
  frame: 0x9c6c25,
  cabinet: 0x123b2b,
  trim: 0xf4d58a,
  windowBg: 0x071b13,
  accent: 0xffd700,
  headerColor: '#f4d58a',
  spinUp: 0xc83232,
  spinDown: 0x8a2323,
  btnColor: 0x316d4c
};

const AI_THEME = {
  frame: 0x5a2430,
  cabinet: 0x241019,
  trim: 0xff9c9c,
  windowBg: 0x14060b,
  accent: 0xff6b6b,
  headerColor: '#ffb3b3',
  spinUp: 0xc83232,
  spinDown: 0x8a2323,
  btnColor: 0x7a2836
};

// A single reel: holds both a sprite image and an emoji fallback text and
// switches between them depending on whether the unit's sprite sheet loaded.
class ReelSlot {
  constructor(scene, parent, x, y, size) {
    this.scene = scene;
    this.size = size;
    this.holder = scene.add.container(x, y);
    this.img = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.txt = scene.add.text(0, 0, '🎁', {
      fontFamily: 'Arial', fontSize: '40px', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setVisible(false);
    this.holder.add([this.img, this.txt]);
    parent.add(this.holder);
    this.display = null;
  }

  setDisplay(display) {
    this.display = display;
    if (display && display.kind === 'sprite') {
      this.img.setTexture(display.key, 0).setVisible(true);
      this.img.setScale(this.size / 64);
      this.txt.setVisible(false);
    } else {
      const char = display ? display.char : '🎁';
      this.txt.setText(char).setFontSize(this.size * 0.85).setVisible(true);
      this.img.setVisible(false);
    }
  }

  setRandom(pool) {
    if (pool.length > 0) {
      this.setDisplay(Phaser.Utils.Array.GetRandom(pool));
    }
  }

  setX(x) { this.holder.x = x; }
  destroy() { this.holder.destroy(); }
}

export default class SlotMachineView extends Phaser.GameObjects.Container {
  constructor(scene, options = {}) {
    super(scene, options.x ?? 0, options.y ?? 0);

    this.scene = scene;
    this.mode = options.mode ?? 'player';      // 'player' | 'ai'
    this.width = options.width ?? 240;
    this.height = options.height ?? 280;
    this.isLandscape = options.isLandscape ?? true;
    this.theme = this.mode === 'ai' ? AI_THEME : PLAYER_THEME;

    this.isSpinning = false;
    this.onSpinCallback = null;
    this.onAutoCallback = null;
    this.onResetCallback = null;
    this.pendingSpin = null;
    this.reels = [];

    // Reel cycle pool: sprite displays for every recruitable unit whose
    // sheet is loaded, emoji displays otherwise.
    this.spinPool = [];
    for (const unit of RECRUITABLE_UNITS) {
      const key = unit.spriteId && scene.textures.exists(`${unit.spriteId}-idle`)
        ? `${unit.spriteId}-idle` : null;
      this.spinPool.push(key ? { kind: 'sprite', key } : { kind: 'emoji', char: unit.emoji ?? '🎁' });
    }

    scene.add.existing(this);
    this.buildLayout();
    this.setSize(this.width, this.height);
  }

  // Layout: 'tall' side panel (landscape) vs 'wide' strip (portrait)
  get isTall() {
    return this.height >= this.width * 0.85;
  }

  buildLayout() {
    this.removeAll(true);
    this.reels = [];

    this.buildCabinet();

    if (this.isTall) {
      this.buildTallLayout();
    } else {
      this.buildWideLayout();
    }
  }

  buildCabinet() {
    const g = this.scene.add.graphics();
    g.fillStyle(this.theme.frame, 1);
    g.fillRoundedRect(-this.width / 2, -this.height / 2, this.width, this.height, 16);
    g.fillStyle(this.theme.cabinet, 1);
    g.fillRoundedRect(-this.width / 2 + 5, -this.height / 2 + 5, this.width - 10, this.height - 10, 13);
    g.lineStyle(2, this.theme.trim, 1);
    g.strokeRoundedRect(-this.width / 2 + 9, -this.height / 2 + 9, this.width - 18, this.height - 18, 10);
    this.add(g);
  }

  buildHeader(y, height) {
    const title = this.mode === 'ai' ? '🤖 AI OPPONENT' : '🎄 YOUR ARMY';
    const size = this.isTall ? '13px' : '12px';
    this.headerText = this.scene.add.text(0, y + height / 2, title, {
      fontFamily: 'Arial', fontSize: size, fontStyle: 'bold',
      color: this.theme.headerColor, stroke: '#071b13', strokeThickness: 3
    }).setOrigin(0.5, 0.5);
    this.add(this.headerText);

    this.countText = this.scene.add.text(0, y + height / 2, '', {
      fontFamily: 'Arial', fontSize: size, fontStyle: 'bold', color: '#ffffff',
      stroke: '#071b13', strokeThickness: 3
    }).setOrigin(0.5, 0.5);
    this.add(this.countText);
  }

  // Right-aligned count inside the header row
  updateHeaderText() {
    if (!this.headerText) return;
    const title = this.mode === 'ai' ? '🤖 AI OPPONENT' : '🎄 YOUR ARMY';
    const half = this.width / 2 - 14;
    this.headerText.setPosition(-half + this.headerText.width / 2 + 2, this.headerText.y);
    if (this.countText) {
      this.countText.setPosition(half - this.countText.width / 2 - 2, this.headerText.y);
    }
  }

  buildGoldRow(y, height) {
    this.goldText = this.scene.add.text(0, y + height / 2, '', {
      fontFamily: 'Arial', fontSize: this.isTall ? '16px' : '14px', fontStyle: 'bold',
      color: '#ffe6a1', stroke: '#071b13', strokeThickness: 3
    }).setOrigin(0.5, 0.5);
    this.add(this.goldText);
  }

  buildReelWindow(y, height) {
    const g = this.scene.add.graphics();
    g.fillStyle(this.theme.windowBg, 1);
    g.fillRoundedRect(-this.width / 2 + 14, y, this.width - 28, height, 8);
    g.lineStyle(1, this.theme.trim, 0.6);
    g.strokeRoundedRect(-this.width / 2 + 14, y, this.width - 28, height, 8);
    this.add(g);

    const reelY = y + height / 2;
    const spacing = (this.width - 28) / 3;
    const reelSize = Math.min(height - 10, spacing - 8);

    // Center-reel highlight frame: centered exactly on the middle reel (x=0),
    // sized to enclose the displayed sprite. All character contents are
    // centered within their 64x64 frames (measured +/-0.5px), so a frame-
    // centered border is creature-centered for every character.
    const frame = this.scene.add.graphics();
    frame.lineStyle(3, this.theme.accent, 1);
    const borderWidth = Math.min(reelSize + 8, spacing);
    frame.strokeRoundedRect(-borderWidth / 2, y + 4, borderWidth, height - 8, 5);
    this.add(frame);

    for (let i = 0; i < 3; i++) {
      const x = -spacing + i * spacing;
      const reel = new ReelSlot(this.scene, this, x, reelY, reelSize);
      reel.setRandom(this.spinPool);
      this.reels.push(reel);
    }
  }

  buildNameLabel(y, height) {
    this.nameLabel = this.scene.add.text(0, y + height / 2, '', {
      fontFamily: 'Arial', fontSize: this.isTall ? '13px' : '12px', fontStyle: 'bold',
      color: '#ffffff', stroke: '#071b13', strokeThickness: 3,
      wordWrap: { width: this.width - 24 }
    }).setOrigin(0.5, 0.5);
    this.add(this.nameLabel);
  }

  buildStatus(y, height) {
    this.statusText = this.scene.add.text(0, y + height / 2, '', {
      fontFamily: 'Arial', fontSize: this.isTall ? '10px' : '10px',
      color: '#cfe8d8', stroke: '#071b13', strokeThickness: 2,
      wordWrap: { width: this.width - 22 }, align: 'center'
    }).setOrigin(0.5, 0.5);
    this.add(this.statusText);
  }

  buildSpinButton(y, height, cx = 0, widthLimit = null) {
    this.spinButtonY = y + height / 2;
    this.spinButtonW = Math.min((widthLimit ?? this.width) - 28, this.isTall ? 170 : 200);
    this.spinButtonH = height;
    this.spinButtonCx = cx;

    this.spinButtonBg = this.scene.add.graphics();
    this.drawSpinButton(this.theme.spinUp);
    this.add(this.spinButtonBg);

    this.spinLabel = this.scene.add.text(cx, this.spinButtonY, '🎰  SPIN  🎰', {
      fontFamily: 'Arial', fontSize: this.isTall ? '15px' : '14px', fontStyle: 'bold', color: '#fff8e7'
    }).setOrigin(0.5, 0.5);
    this.add(this.spinLabel);

    this.spinZone = this.scene.add.zone(cx, this.spinButtonY, this.spinButtonW + 10, height + 8)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    this.spinZone.on('pointerdown', () => {
      if (this.isSpinning) return;
      this.onSpinCallback?.();
    });
    this.add(this.spinZone);
  }

  drawSpinButton(color) {
    this.spinButtonBg.clear();
    this.spinButtonBg.fillStyle(color, 1);
    const cx = this.spinButtonCx ?? 0;
    this.spinButtonBg.fillRoundedRect(cx - this.spinButtonW / 2, this.spinButtonY - this.spinButtonH / 2, this.spinButtonW, this.spinButtonH, 7);
    this.spinButtonBg.lineStyle(2, this.theme.trim, 1);
    this.spinButtonBg.strokeRoundedRect(cx - this.spinButtonW / 2, this.spinButtonY - this.spinButtonH / 2, this.spinButtonW, this.spinButtonH, 7);
  }

  buildSmallButtons(y, height, cx = 0, span = null) {
    const half = (span ?? (this.width - 28)) / 2;
    this.autoBtn = this.makeSmallButton(cx - half / 2, y + height / 2, half - 4, height, 'AUTO: OFF', () => this.onAutoCallback?.());
    this.resetBtn = this.makeSmallButton(cx + half / 2, y + height / 2, half - 4, height, 'RESET', () => this.onResetCallback?.());
  }

  makeSmallButton(x, y, w, h, label, cb) {
    const bg = this.scene.add.graphics();
    bg.fillStyle(this.theme.btnColor, 1);
    bg.fillRoundedRect(x - w / 2, y - h / 2, w, h, 6);
    bg.lineStyle(1, this.theme.trim, 0.9);
    bg.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 6);
    this.add(bg);

    const txt = this.scene.add.text(x, y, label, {
      fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#ffffff'
    }).setOrigin(0.5, 0.5);
    this.add(txt);

    const zone = this.scene.add.zone(x, y, w + 8, h + 6).setOrigin(0.5).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', cb);
    this.add(zone);

    return { bg, txt, zone, x, y, w, h };
  }

  // ---- Tall (landscape side panel): vertical stack ----
  buildTallLayout() {
    const pad = 10;
    const gap = 5;
    let y = -this.height / 2 + pad;

    const headerH = 18;
    const goldH = 20;
    const nameH = 16;
    const statusH = 24;
    const spinH = 30;
    const smallH = 22;
    const hasControls = this.mode === 'player';

    const fixed = headerH + goldH + nameH + statusH + spinH + (hasControls ? smallH : 0) + gap * (hasControls ? 6 : 5);
    const reelH = Phaser.Math.Clamp(this.height - pad * 2 - fixed, 44, 78);

    this.buildHeader(y, headerH); y += headerH + gap;
    this.buildGoldRow(y, goldH); y += goldH + gap;
    this.buildReelWindow(y, reelH); y += reelH + gap;
    this.buildNameLabel(y, nameH); y += nameH + gap;
    this.buildStatus(y, statusH); y += statusH + gap;

    if (hasControls) {
      this.buildSpinButton(y, spinH); y += spinH + gap;
      this.buildSmallButtons(y, smallH);
    } else {
      this.spinButtonBg = null;
      this.spinLabel = null;
    }
    this.updateHeaderText();
  }

  // ---- Wide (portrait strip): reels left, info right ----
  buildWideLayout() {
    const pad = 8;
    const gap = 4;
    const top = -this.height / 2 + pad;

    const headerH = 16;
    this.buildHeader(top, headerH);

    const contentTop = top + headerH + gap;
    const contentH = this.height - pad * 2 - headerH - gap;

    const hasControls = this.mode === 'player';
    const rightW = this.width * 0.46;
    const reelW = this.width - rightW - pad * 2 - gap;

    // Reel window on the left
    const reelH = Math.min(contentH, 96);
    const reelCenterY = contentTop + contentH / 2;
    const reelWinY = reelCenterY - reelH / 2;

    const g = this.scene.add.graphics();
    g.fillStyle(this.theme.windowBg, 1);
    g.fillRoundedRect(-this.width / 2 + pad, reelWinY, reelW, reelH, 8);
    this.add(g);

    const frame = this.scene.add.graphics();
    frame.lineStyle(3, this.theme.accent, 1);
    const spacing = reelW / 3;
    const reelSize = Math.min(reelH - 8, spacing - 6);
    // Highlight centered exactly on the middle reel (same rule as tall mode):
    // x of middle reel = -width/2 + pad + 1.5*spacing; sized to enclose it.
    const borderWidth = Math.min(reelSize + 8, spacing);
    const centerReelX = -this.width / 2 + pad + spacing * 1.5;
    frame.strokeRoundedRect(centerReelX - borderWidth / 2, reelWinY + 4, borderWidth, reelH - 8, 5);
    this.add(frame);

    for (let i = 0; i < 3; i++) {
      const x = -this.width / 2 + pad + spacing * (i + 0.5);
      const reel = new ReelSlot(this.scene, this, x, reelCenterY, reelSize);
      reel.setRandom(this.spinPool);
      this.reels.push(reel);
    }

    // Right column
    const colLeft = -this.width / 2 + pad + reelW + gap;
    const colWidth = rightW;
    let cy = contentTop;
    const goldH = 16;
    const nameH = 15;
    const spinH = hasControls ? 26 : 0;
    const smallH = hasControls ? 20 : 0;
    const statusH = Math.max(14, contentH - goldH - nameH - spinH - smallH - gap * (hasControls ? 4 : 2));

    this.goldText = this.scene.add.text(colLeft + colWidth / 2, cy + goldH / 2, '', {
      fontFamily: 'Arial', fontSize: '13px', fontStyle: 'bold',
      color: '#ffe6a1', stroke: '#071b13', strokeThickness: 3
    }).setOrigin(0.5, 0.5);
    this.add(this.goldText);
    cy += goldH + gap;

    this.nameLabel = this.scene.add.text(colLeft + colWidth / 2, cy + nameH / 2, '', {
      fontFamily: 'Arial', fontSize: '11px', fontStyle: 'bold', color: '#ffffff',
      stroke: '#071b13', strokeThickness: 3, wordWrap: { width: colWidth }
    }).setOrigin(0.5, 0.5);
    this.add(this.nameLabel);
    cy += nameH + gap;

    this.statusText = this.scene.add.text(colLeft + colWidth / 2, cy + statusH / 2, '', {
      fontFamily: 'Arial', fontSize: '9px', color: '#cfe8d8',
      stroke: '#071b13', strokeThickness: 2, wordWrap: { width: colWidth }, align: 'center'
    }).setOrigin(0.5, 0.5);
    this.add(this.statusText);
    cy += statusH + gap;

    if (hasControls) {
      const btnCx = colLeft + colWidth / 2;
      this.buildSpinButton(cy, spinH, btnCx, colWidth);
      cy += spinH + gap;
      this.buildSmallButtons(cy, smallH, btnCx, colWidth);
    } else {
      this.spinButtonBg = null;
      this.spinLabel = null;
    }
    this.updateHeaderText();
  }

  // ---------- Public API ----------

  setSpinCallback(cb) { this.onSpinCallback = cb; }
  setAutoCallback(cb) { this.onAutoCallback = cb; }
  setResetCallback(cb) { this.onResetCallback = cb; }

  setGold(amount) {
    if (this.goldText) this.goldText.setText(`🪙 ${amount}`);
  }

  setCount(n) {
    if (this.countText) {
      this.countText.setText(this.mode === 'ai' ? `x${n}` : `Units: ${n}`);
      this.updateHeaderText();
    }
  }

  setAutoLabel(label) {
    if (this.autoBtn) this.autoBtn.txt.setText(label);
  }

  setStatus(text) {
    if (this.statusText) this.statusText.setText(text);
  }

  setUnitName(unit, spinning) {
    if (!this.nameLabel) return;
    if (!unit) {
      this.nameLabel.setText(this.mode === 'ai' ? 'Waiting...' : 'Ready to spin!');
    } else {
      this.nameLabel.setText(spinning ? `${unit.name}...` : `${unit.name}`);
    }
  }

  resetReels() {
    for (const reel of this.reels) {
      reel.setRandom(this.spinPool);
      reel.holder.setScale(1);
    }
    this.setUnitName(null, false);
  }

  setSpinningState(spinning) {
    this.isSpinning = spinning;

    if (this.spinLabel) {
      this.spinLabel.setText(spinning ? '❄  SPINNING  ❄' : '🎰  SPIN  🎰');
      this.spinLabel.setAlpha(spinning ? 0.65 : 1);
    }
    if (this.spinButtonBg && this.spinButtonY !== undefined) {
      this.drawSpinButton(spinning ? this.theme.spinDown : this.theme.spinUp);
    }
  }

  resolveDisplay(unit) {
    if (!unit) return { kind: 'emoji', char: '🎁' };
    const key = unit.spriteId && this.scene.textures.exists(`${unit.spriteId}-idle`)
      ? `${unit.spriteId}-idle` : null;
    return key ? { kind: 'sprite', key } : { kind: 'emoji', char: unit.emoji ?? '🎁' };
  }

  // Spin animation: reels cycle random recruits, center reel settles on the
  // result. If a spin is already running, the result is queued.
  spin(resultUnit, onComplete) {
    if (this.isSpinning) {
      this.pendingSpin = { resultUnit, onComplete };
      return;
    }

    this.setSpinningState(true);
    const finalDisplay = this.resolveDisplay(resultUnit);
    const sidePool = this.spinPool.length ? this.spinPool : [finalDisplay];
    let finished = 0;

    this.reels.forEach((reel, index) => {
      const isCenter = index === 1;
      const cycles = 6 + index * 2;
      const timer = this.scene.time.addEvent({
        delay: 70,
        repeat: cycles,
        callback: () => reel.setRandom(sidePool)
      });

      this.scene.tweens.add({
        targets: reel.holder,
        scaleX: 0.15,
        duration: 80,
        yoyo: true,
        repeat: cycles,
        onComplete: () => {
          timer.remove();
          reel.setDisplay(isCenter ? finalDisplay : reel.display || finalDisplay);
          reel.holder.setScale(1);

          this.scene.tweens.add({
            targets: reel.holder,
            scale: 1.18,
            duration: 120,
            yoyo: true,
            onComplete: () => {
              reel.holder.setScale(1);
              finished++;
              if (finished === this.reels.length) {
                this.setSpinningState(false);
                this.setUnitName(resultUnit, false);
                onComplete?.(resultUnit);

                if (this.pendingSpin) {
                  const next = this.pendingSpin;
                  this.pendingSpin = null;
                  this.scene.time.delayedCall(150, () => this.spin(next.resultUnit, next.onComplete));
                }
              }
            }
          });
        }
      });
    });

    this.setUnitName(resultUnit, true);
  }

  resize(width, height, isLandscape) {
    const sizeChanged = Math.abs(this.width - width) > 10 || Math.abs(this.height - height) > 10;
    const orientationChanged = isLandscape !== undefined && isLandscape !== this.isLandscape;
    if (!sizeChanged && !orientationChanged) return;

    this.width = width;
    this.height = height;
    if (isLandscape !== undefined) this.isLandscape = isLandscape;
    this.buildLayout();
    this.setSize(width, height);
  }

  destroy(fromScene) {
    this.reels = [];
    super.destroy(fromScene);
  }
}
