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

    this.buildCabinet();
    this.buildReels();
    this.buildSpinButton();
    this.createSpinHitZone();

    this.setSize(this.width, this.height);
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

    // Reel window background - centered in the cabinet
    const reelWindowTop = -this.height / 2 + 40;
    const reelWindowHeight = this.isLandscape ? 70 : 88;
    g.fillStyle(0x071b13, 1);
    g.fillRoundedRect(
      -this.width / 2 + 20,
      reelWindowTop,
      this.width - 40,
      reelWindowHeight,
      12
    );

    // Decorative reel separators
    g.lineStyle(2, 0xb88a3d, 1);
    g.lineBetween(-this.width / 6, reelWindowTop + 7,
                 -this.width / 6, reelWindowTop + reelWindowHeight - 7);
    g.lineBetween(this.width / 6, reelWindowTop + 7,
                  this.width / 6, reelWindowTop + reelWindowHeight - 7);

    this.add(g);

    // Title - above reel window
    const titleY = reelWindowTop - 22;
    const titleSize = this.isLandscape ? '14px' : '18px';
    this.title = this.scene.add.text(
      0,
      titleY,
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

    // Store reel window bounds for layout reference
    this.reelWindowTop = reelWindowTop;
    this.reelWindowHeight = reelWindowHeight;
    this.reelWindowBottom = reelWindowTop + reelWindowHeight;
  }

  buildReels() {
    this.reels = [];
    this.reelFrames = [];

    const reelWindowTop = this.reelWindowTop;
    const reelWindowHeight = this.reelWindowHeight;
    const reelY = reelWindowTop + reelWindowHeight / 2;
    const spacing = this.width / 3.4;

    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * spacing;

      // Create frame for center reel highlight
      if (i === 1) {
        const frame = this.scene.add.graphics();
        frame.lineStyle(4, 0xffd700, 1);
        const frameWidth = spacing - 16;
        const frameHeight = reelWindowHeight - 10;
        frame.strokeRoundedRect(x - frameWidth / 2, reelWindowTop + 5, frameWidth, frameHeight, 6);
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

    // Add center reel label - below reel window in both orientations
    this.centerLabel = this.scene.add.text(
      0,
      this.reelWindowBottom + 18,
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

  buildSpinButton() {
    // SPIN button position: BELOW center label with gap
    const labelBottom = this.reelWindowBottom + 18 + (this.isLandscape ? 8 : 10); // label height approx
    const buttonY = labelBottom + 20; // gap below label

    this.spinButtonBg = this.scene.add.graphics();
    this.spinButtonBg.fillStyle(0xc83232, 1);
    const btnWidth = this.isLandscape ? 140 : 164;
    const btnHeight = this.isLandscape ? 28 : 34;
    this.spinButtonBg.fillRoundedRect(-btnWidth / 2, buttonY - btnHeight / 2, btnWidth, btnHeight, 8);
    this.spinButtonBg.lineStyle(2, 0xf4d58a, 1);
    this.spinButtonBg.strokeRoundedRect(-btnWidth / 2, buttonY - btnHeight / 2, btnWidth, btnHeight, 8);

    this.add(this.spinButtonBg);

    this.spinLabel = this.scene.add.text(
      0,
      buttonY + 1,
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
    this.spinButtonY = buttonY;
    this.spinButtonWidth = btnWidth;
    this.spinButtonHeight = btnHeight;
    this.buttonBottom = buttonY + btnHeight / 2;
  }

  createSpinHitZone() {
    // Create a dedicated interactive zone for the SPIN button
    // Positioned relative to container center (0,0)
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

    // Future sprite integration can register a texture for each unit ID.
    const textureKey = this.symbolTextures.get(unit.id);
    if (textureKey && this.scene.textures.exists(textureKey)) {
      return { textureKey };
    }

    // Prefer an explicit symbol supplied by the unit definition.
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

    // Visual feedback on button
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

    // Pulse center label when spinning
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

    // Side reels are decorative. The center reel displays the
    // actual unit returned by the game's existing random roll.
    const sideSymbols = [
      Phaser.Utils.Array.GetRandom(SYMBOLS),
      Phaser.Utils.Array.GetRandom(SYMBOLS)
    ];

    const finalSymbols = [
      sideSymbols[0],
      finalSymbol,
      sideSymbols[1]
    ];

    // Highlight center reel frame during spin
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

          // Staggered stop: left, center, right.
          if (index === 2) {
            this.scene.tweens.add({
              targets: reel,
              scale: 1.2,
              duration: 130,
              yoyo: true,
              onComplete: () => {
                // Stop center frame highlight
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
      // Rebuild the component at the new dimensions.
      // Integration should call this only when layout changes,
      // not on every frame.
      this.removeAll(true);

      this.buildCabinet();
      this.buildReels();
      this.buildSpinButton();
      this.createSpinHitZone();

      this.setSize(width, height);
    }
  }
}