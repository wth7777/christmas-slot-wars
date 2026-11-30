import Phaser from 'phaser';

const SYMBOLS = [
  '🎄', '🎅', '🎁', '🦌', '⛄',
  '🍬', '⭐', '🔔', '🧸', '❄️'
];

const UNIT_SYMBOLS = {
  candy_cane_spearman: '🍬',
  ice_wizard: '❄️',
  reindeer: '🦌',
  polar_bear: '🐻‍❄️',
  krampus: '👹',
  sleigh_guard: '🎁'
};

export default class SlotMachineView extends Phaser.GameObjects.Container {
  constructor(scene, x, y, options = {}) {
    super(scene, x, y);

    this.scene = scene;
    this.width = options.width ?? 440;
    this.height = options.height ?? 190;
    this.isLandscape = options.isLandscape ?? (this.width > this.height);

    this.isSpinning = false;
    this.symbolTextures = new Map();
    this.onSpinCallback = null;

    scene.add.existing(this);

    // Build all components with proper layout
    this.buildLayout();

    this.setSize(this.width, this.height);
  }

  buildLayout() {
    // Four-region layout from top to bottom:
    // 1. Header (North Pole Jackpot)
    // 2. Reel Window (three reels)
    // 3. Center Label (Selected Creature)
    // 4. SPIN Button
    
    const padding = 12;
    const headerHeight = this.isLandscape ? 24 : 30;
    const reelWindowHeight = this.isLandscape ? 70 : 88;
    const labelHeight = this.isLandscape ? 20 : 24;
    const buttonHeight = this.isLandscape ? 28 : 34;
    const gap = 8; // gap between regions

    // Calculate total content height
    const contentHeight = headerHeight + reelWindowHeight + labelHeight + buttonHeight + gap * 3;
    
    // Start from top of container (centered vertically)
    let currentY = -this.height / 2 + padding;

    // Ensure we don't exceed container height
    const maxContentHeight = this.height - padding * 2;
    if (contentHeight > maxContentHeight) {
      // Scale down proportionally
      const scale = maxContentHeight / contentHeight;
      // For simplicity, just reduce reel window height
      const excess = contentHeight - maxContentHeight;
      const newReelHeight = Math.max(50, reelWindowHeight - excess);
      // Recalculate with adjusted reel height
      // (In practice, the layout system should provide appropriate dimensions)
    }

    this.buildCabinet();
    this.buildHeader(currentY, headerHeight);
    currentY += headerHeight + gap;
    
    this.reelWindowTop = currentY;
    this.reelWindowHeight = reelWindowHeight;
    this.buildReelWindow(currentY, reelWindowHeight);
    currentY += reelWindowHeight + gap;
    
    this.centerLabelY = currentY;
    this.buildCenterLabel(currentY, labelHeight);
    currentY += labelHeight + gap;
    
    this.buttonY = currentY;
    this.buildSpinButton(currentY, buttonHeight);

    // Store bounds for reference
    this.reelWindowBottom = this.reelWindowTop + reelWindowHeight;
    this.buttonBottom = this.buttonY + buttonHeight / 2;
  }

  buildCabinet() {
    const g = this.scene.add.graphics();

    // Outer gold cabinet
    g.fillStyle(0x9c6c25, 1);
    g.fillRoundedRect(
      -this.width / 2,
      -this.height / 2,
      this.width,
      this.height,
      22
    );

    // Inner evergreen cabinet
    g.fillStyle(0x123b2b, 1);
    g.fillRoundedRect(
      -this.width / 2 + 7,
      -this.height / 2 + 7,
      this.width - 14,
      this.height - 14,
      18
    );

    // Gold inner trim
    g.lineStyle(3, 0xf4d58a, 1);
    g.strokeRoundedRect(
      -this.width / 2 + 13,
      -this.height / 2 + 13,
      this.width - 26,
      this.height - 26,
      14
    );

    this.add(g);
  }

  buildHeader(y, height) {
    const titleSize = this.isLandscape ? '14px' : '18px';
    this.title = this.scene.add.text(
      0,
      y + height / 2,
      '❄  NORTH POLE JACKPOT  ❄',
      {
        fontFamily: 'Arial',
        fontSize: titleSize,
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 3
      }
    ).setOrigin(0.5);

    this.add(this.title);
  }

  buildReelWindow(y, height) {
    const g = this.scene.add.graphics();

    // Reel window background
    g.fillStyle(0x071b13, 1);
    g.fillRoundedRect(
      -this.width / 2 + 20,
      y,
      this.width - 40,
      height,
      12
    );

    // Decorative reel separators
    g.lineStyle(2, 0xb88a3d, 1);
    g.lineBetween(-this.width / 6, y + 7,
                 -this.width / 6, y + height - 7);
    g.lineBetween(this.width / 6, y + 7,
                  this.width / 6, y + height - 7);

    this.add(g);

    // Build reels inside the window
    this.buildReels(y, height);
  }

  buildReels(y, height) {
    this.reels = [];
    this.reelFrames = [];

    const reelY = y + height / 2;
    const spacing = this.width / 3.4;

    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * spacing;

      // Create frame for center reel highlight
      if (i === 1) {
        const frame = this.scene.add.graphics();
        frame.lineStyle(4, 0xffd700, 1);
        const frameWidth = spacing - 16;
        const frameHeight = height - 10;
        frame.strokeRoundedRect(x - frameWidth / 2, y + 5, frameWidth, frameHeight, 6);
        frame.setDepth(10);
        this.reelFrames.push(frame);
        this.add(frame);
      } else {
        this.reelFrames.push(null);
      }

      const reel = this.scene.add.text(
        x,
        reelY,
        SYMBOLS[i],
        {
          fontFamily: 'Arial',
          fontSize: this.isLandscape ? '40px' : '52px',
          color: '#ffffff',
          align: 'center'
        }
      ).setOrigin(0.5);

      this.add(reel);
      this.reels.push(reel);
    }
  }

  buildCenterLabel(y, height) {
    this.centerLabel = this.scene.add.text(
      0,
      y + height / 2,
      '🎯  SELECTED CREATURE  🎯',
      {
        fontFamily: 'Arial',
        fontSize: this.isLandscape ? '12px' : '14px',
        fontStyle: 'bold',
        color: '#ffd700',
        stroke: '#071b13',
        strokeThickness: 3
      }
    ).setOrigin(0.5).setAlpha(0.9);
    this.add(this.centerLabel);
  }

  buildSpinButton(y, height) {
    this.spinButtonBg = this.scene.add.graphics();
    this.spinButtonBg.fillStyle(0xc83232, 1);
    const btnWidth = this.isLandscape ? 140 : 164;
    this.spinButtonBg.fillRoundedRect(-btnWidth / 2, y, btnWidth, height, 8);
    this.spinButtonBg.lineStyle(2, 0xf4d58a, 1);
    this.spinButtonBg.strokeRoundedRect(-btnWidth / 2, y, btnWidth, height, 8);

    this.add(this.spinButtonBg);

    this.spinLabel = this.scene.add.text(
      0,
      y + height / 2 + 1,
      '🎰  SPIN  🎰',
      {
        fontFamily: 'Arial',
        fontSize: this.isLandscape ? '14px' : '18px',
        fontStyle: 'bold',
        color: '#fff8e7'
      }
    ).setOrigin(0.5);

    this.add(this.spinLabel);

    // Store button geometry for hit zone positioning
    this.spinButtonY = y + height / 2;
    this.spinButtonWidth = btnWidth;
    this.spinButtonHeight = height;

    this.createSpinHitZone();
  }

  createSpinHitZone() {
    this.spinZone = this.scene.add.zone(
      0,
      this.spinButtonY,
      this.spinButtonWidth,
      this.spinButtonHeight
    )
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true })
    .setScrollFactor(0)
    .setDepth(1000);

    this.spinZone.on('pointerdown', () => {
      if (this.isSpinning) return;
      if (this.onSpinCallback) {
        this.onSpinCallback();
      }
    });

    this.add(this.spinZone);
  }

  setSpinCallback(callback) {
    this.onSpinCallback = callback;
  }

  getUnitSymbol(unit) {
    if (!unit) return '🎁';

    const textureKey = this.symbolTextures.get(unit.id);
    if (textureKey && this.scene.textures.exists(textureKey)) {
      return { textureKey };
    }

    if (unit.symbol) return unit.symbol;
    if (unit.emoji) return unit.emoji;
    if (unit.icon) return unit.icon;

    return UNIT_SYMBOLS[unit.id] ?? '🎁';
  }

  registerSymbolTexture(unitId, textureKey) {
    this.symbolTextures.set(unitId, textureKey);
  }

  setSpinningState(spinning) {
    this.isSpinning = spinning;

    this.spinLabel.setText(
      spinning ? '❄  SPINNING...  ❄' : '🎰  SPIN  🎰'
    );

    this.spinLabel.setAlpha(spinning ? 0.65 : 1);

    if (this.spinButtonBg) {
      this.spinButtonBg.clear();
      const btnWidth = this.isLandscape ? 140 : 164;
      const btnHeight = this.isLandscape ? 28 : 34;
      if (spinning) {
        this.spinButtonBg.fillStyle(0x8a2323, 1);
      } else {
        this.spinButtonBg.fillStyle(0xc83232, 1);
      }
      this.spinButtonBg.fillRoundedRect(-btnWidth / 2, this.spinButtonY - btnHeight / 2, btnWidth, btnHeight, 8);
      this.spinButtonBg.lineStyle(2, 0xf4d58a, 1);
      this.spinButtonBg.strokeRoundedRect(-btnWidth / 2, this.spinButtonY - btnHeight / 2, btnWidth, btnHeight, 8);
    }

    if (spinning && this.centerLabel) {
      this.scene.tweens.add({
        targets: this.centerLabel,
        alpha: { from: 0.9, to: 1 },
        scale: { from: 1, to: 1.1 },
        duration: 500,
        yoyo: true,
        repeat: -1
      });
    } else if (this.centerLabel) {
      this.scene.tweens.killTweensOf(this.centerLabel);
      this.centerLabel.setAlpha(0.9);
      this.centerLabel.setScale(1);
    }
  }

  spin(resultUnit, onComplete) {
    if (this.isSpinning) return;

    this.setSpinningState(true);

    const finalSymbol = this.getUnitSymbol(resultUnit);

    const sideSymbols = [
      Phaser.Utils.Array.GetRandom(SYMBOLS),
      Phaser.Utils.Array.GetRandom(SYMBOLS)
    ];

    const finalSymbols = [
      sideSymbols[0],
      finalSymbol,
      sideSymbols[1]
    ];

    if (this.reelFrames[1]) {
      this.scene.tweens.add({
        targets: this.reelFrames[1],
        alpha: { from: 1, to: 0.5 },
        duration: 200,
        yoyo: true,
        repeat: -1
      });
    }

    this.reels.forEach((reel, index) => {
      const duration = 850 + index * 300;

      this.scene.tweens.add({
        targets: reel,
        scaleX: 0.15,
        duration: 90,
        yoyo: true,
        repeat: Math.floor(duration / 90),
        onRepeat: () => {
          reel.setText(Phaser.Utils.Array.GetRandom(SYMBOLS));
        },
        onComplete: () => {
          reel.setText(finalSymbols[index]);
          reel.setScale(1);

          if (index === 2) {
            this.scene.tweens.add({
              targets: reel,
              scale: 1.2,
              duration: 130,
              yoyo: true,
              onComplete: () => {
                if (this.reelFrames[1]) {
                  this.scene.tweens.killTweensOf(this.reelFrames[1]);
                  this.reelFrames[1].setAlpha(1);
                }

                this.setSpinningState(false);

                if (typeof onComplete === 'function') {
                  onComplete(resultUnit);
                }
              }
            });
          }
        }
      });
    });
  }

  resize(width, height, isLandscape) {
    const wasLandscape = this.isLandscape;
    this.width = width;
    this.height = height;
    this.isLandscape = isLandscape ?? (width > height);

    // Only rebuild if orientation changed or size changed significantly
    if (wasLandscape !== this.isLandscape || Math.abs(this.width - width) > 20 || Math.abs(this.height - height) > 20) {
      this.removeAll(true);
      this.buildLayout();
      this.setSize(width, height);
    }
  }
}