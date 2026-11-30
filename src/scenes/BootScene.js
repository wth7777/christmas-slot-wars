import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() { super('BootScene'); }
  preload() {
    // No assets to preload - all procedural
  }
  create() { 
    // Use delayed call to ensure scene manager is ready
    this.time.delayedCall(0, () => {
      this.scene.start('BattleScene');
      this.scene.stop('BootScene');
    });
  }
}