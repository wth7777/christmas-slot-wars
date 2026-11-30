import Phaser from 'phaser';

export default class UnitSelectionPanel extends Phaser.GameObjects.Container {
  constructor(scene, x, y, options = {}) {
    super(scene, x, y);

    this.scene = scene;
    this.width = options.width ?? 500;
    this.height = options.height ?? 100;
    this.isLandscape = options.isLandscape ?? (this.width > this.height);
    this.units = options.units ?? [];

    scene.add.existing(this);

    this.onUnitSelect = null;

    this.buildPanel();
    this.buildUnitButtons();

    this.setSize(this.width, this.height);
  }

  buildPanel() {
    const g = this.scene.add.graphics();

    // Outer gold trim
    g.lineStyle(3, 0xf4d58a, 1);
    g.strokeRoundedRect(
      -this.width / 2,
      -this.height / 2,
      this.width,
      this.height,
      16
    );

    // Inner panel background
    g.fillStyle(0x0f2a1f, 0.95);
    g.fillRoundedRect(
      -this.width / 2 + 3,
      -this.height / 2 + 3,
      this.width - 6,
      this.height - 6,
      13
    );

    // Gold inner trim
    g.lineStyle(2, 0xd8bd69, 0.8);
    g.strokeRoundedRect(
      -this.width / 2 + 6,
      -this.height / 2 + 6,
      this.width - 12,
      this.height - 12,
      10
    );

    this.add(g);

    // Title
    const titleY = -this.height / 2 + 18;
    const titleSize = this.isLandscape ? '12px' : '14px';
    this.title = this.scene.add.text(
      0,
      titleY,
      '⚔  UNIT SELECTION  ⚔',
      {
        fontFamily: 'Arial',
        fontSize: titleSize,
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 2
      }
    ).setOrigin(0.5);

    this.add(this.title);

    // Resource display
    this.resourceText = this.scene.add.text(
      0,
      titleY + 22,
      '🪙 Gold: 0  |  💙 Mana: 0',
      {
        fontFamily: 'Arial',
        fontSize: this.isLandscape ? '10px' : '11px',
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 2
      }
    ).setOrigin(0.5);

    this.add(this.resourceText);
  }

  buildUnitButtons() {
    this.unitButtons = [];

    // Filter to spawnable units (exclude bosses)
    const spawnableUnits = this.units.filter(u => u.role !== 'boss' && u.cost > 0);
    
    const buttonWidth = this.isLandscape ? 68 : 56;
    const buttonHeight = this.isLandscape ? 60 : 52;
    const spacing = this.isLandscape ? 8 : 6;
    const startX = -((spawnableUnits.length * (buttonWidth + spacing) - spacing) / 2);
    const buttonY = this.isLandscape ? 12 : 8;

    spawnableUnits.forEach((unit, index) => {
      const x = startX + index * (buttonWidth + spacing);
      const y = this.isLandscape ? 20 : 16;

      const btn = this.createUnitButton(unit, x, y, buttonWidth, buttonHeight);
      this.unitButtons.push(btn);
    });
  }

  createUnitButton(unit, x, y, width, height) {
    const container = this.scene.add.container(x, y);

    // Button background
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x1a3a2a, 1);
    bg.fillRoundedRect(-width / 2, -height / 2, width, height, 8);
    bg.lineStyle(2, 0x4a8a5a, 1);
    bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 8);
    container.add(bg);

    // Unit emoji/name
    const emojiSize = this.isLandscape ? '24px' : '20px';
    const nameSize = this.isLandscape ? '9px' : '8px';
    const costSize = this.isLandscape ? '8px' : '7px';

    const emojiText = this.scene.add.text(
      0,
      -height / 2 + 18,
      unit.emoji,
      {
        fontFamily: 'Arial',
        fontSize: emojiSize,
        color: '#ffffff'
      }
    ).setOrigin(0.5);

    const nameText = this.scene.add.text(
      0,
      -height / 2 + 42,
      unit.name,
      {
        fontFamily: 'Arial',
        fontSize: nameSize,
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 2,
        wordWrap: { width: width - 8 }
      }
    ).setOrigin(0.5);

    // Cost display
    const costText = this.scene.add.text(
      0,
      height / 2 - 14,
      `🪙 ${unit.cost}${unit.manaCost ? ` 💙 ${unit.manaCost}` : ''}`,
      {
        fontFamily: 'Arial',
        fontSize: costSize,
        fontStyle: 'bold',
        color: '#f4d58a',
        stroke: '#071b13',
        strokeThickness: 2
      }
    ).setOrigin(0.5);

    // Counter indicator
    const counterText = this.scene.add.text(
      0,
      height / 2 - 28,
      this.getCounterText(unit),
      {
        fontFamily: 'Arial',
        fontSize: this.isLandscape ? '7px' : '6px',
        fontStyle: 'bold',
        color: '#ff6b6b',
        stroke: '#071b13',
        strokeThickness: 1
      }
    ).setOrigin(0.5);

    container.add([bg, emojiText, nameText, costText, counterText]);

    // Interactive area
    const hitArea = this.scene.add.zone(0, 0, width, height)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    
    hitArea.on('pointerdown', () => {
      if (this.onUnitSelect) {
        this.onUnitSelect(unit);
      }
    });

    hitArea.on('pointerover', () => {
      bg.clear();
      bg.fillStyle(0x2a5a3a, 1);
      bg.fillRoundedRect(-width / 2, -height / 2, width, height, 8);
      bg.lineStyle(2, 0x6acc6a, 1);
      bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 8);
    });

    hitArea.on('pointerout', () => {
      bg.clear();
      bg.fillStyle(0x1a3a2a, 1);
      bg.fillRoundedRect(-width / 2, -height / 2, width, height, 8);
      bg.lineStyle(2, 0x4a8a5a, 1);
      bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 8);
    });

    container.add(hitArea);

    this.add(container);
    return { container, unit };
  }

  getCounterText(unit) {
    const counters = {
      melee: '→ Ranged',
      ranged: '→ Flying',
      cavalry: '→ Melee',
      tank: '→ Magic',
      ranged: '→ Flying',
      elite: '→ All',
      magic: '→ Tank'
    };
    return counters[unit.role] || '';
  }

  resize(width, height, isLandscape) {
    const wasLandscape = this.isLandscape;
    this.width = width;
    this.height = height;
    this.isLandscape = isLandscape;

    if (wasLandscape !== this.isLandscape || Math.abs(this.width - width) > 20 || Math.abs(this.height - height) > 20) {
      this.removeAll(true);
      this.buildPanel();
      this.buildUnitButtons();
      this.setSize(width, height);
    }
  }

  getUnitData() {
    // Return the currently selected unit data
    // This would need to track which button was clicked
    return this.selectedUnit || this.units[0];
  }
}