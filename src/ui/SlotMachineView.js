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

    // Reel window background
    g.fillStyle(0x071b13, 1);
    g.fillRoundedRect(
      -this.width / 2 + 20,
      -this.height / 2 + 48,
      this.width - 40,
      88,
      12
    );

    // Decorative reel separators
    g.lineStyle(2, 0xb88a3d, 1);
    g.lineBetween(-this.width / 6, -this.height / 2 + 55,
                 -this.width / 6, -this.height / 2 + 129);
    g.lineBetween(this.width / 6, -this.height / 2 + 55,
                  this.width / 6, -this.height / 2 + 129);

    this.add(g);

    this.title = this.scene.add.text(
      0,
      -this.height / 2 + 27,
      '❄  NORTH POLE JACKPOT  ❄',
      {
        fontFamily: 'Arial',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 3
      }
    ).setOrigin(0.5);

    this.add(this.title);
  }

  buildReels() {
    this.reels = [];

    const reelY = -this.height / 2 + 91;
    const spacing = this.width / 3.4;

    for (let i = 0; i < 3; i++) {
      const reel = this.scene.add.text(
        (i - 1) * spacing,
        reelY,
        SYMBOLS[i],
        {
          fontFamily: 'Arial',
          fontSize: '52px',
          color: '#ffffff',
          align: 'center'
        }
      ).setOrigin(0.5);

      this.add(reel);
      this.reels.push(reel);
    }
  }

  buildSpinButton() {
    const buttonY = this.height / 2 - 19;

    this.spinButtonBg = this.scene.add.graphics();
    this.spinButtonBg.fillStyle(0xc83232, 1);
    this.spinButtonBg.fillRoundedRect(-82, buttonY - 15, 164, 34, 12);
    this.spinButtonBg.lineStyle(2, 0xf4d58a, 1);
    this.spinButtonBg.strokeRoundedRect(-82, buttonY - 15, 164, 34, 12);

    this.add(this.spinButtonBg);

    this.spinLabel = this.scene.add.text(
      0,
      buttonY + 1,
      '🎰  SPIN  🎰',
      {
        fontFamily: 'Arial',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#fff8e7'
      }
    ).setOrigin(0.5);

    this.add(this.spinLabel);

    // Store button geometry for hit zone positioning
    this.spinButtonY = buttonY;
    this.spinButtonWidth = 164;
    this.spinButtonHeight = 34;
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
      if (spinning) {
        this.spinButtonBg.fillStyle(0x8a2323, 1);
      } else {
        this.spinButtonBg.fillStyle(0xc83232, 1);
      }
      this.spinButtonBg.fillRoundedRect(-82, this.spinButtonY - 15, 164, 34, 12);
      this.spinButtonBg.lineStyle(2, 0xf4d58a, 1);
      this.spinButtonBg.strokeRoundedRect(-82, this.spinButtonY - 15, 164, 34, 12);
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

  resize(width, height) {
    this.width = width;
    this.height = height;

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