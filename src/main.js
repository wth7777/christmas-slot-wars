import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene.js';
import { BattleScene } from './scenes/BattleScene.js';

const config = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#102b25',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 960,
    height: 600,
    min: { width: 320, height: 200 },
    max: { width: 1920, height: 1080 },
    parent: 'game',
    expandParent: true
  },
  render: { antialias: true, pixelArt: false },
  physics: { default: 'arcade', arcade: { debug: false } },
  scene: [BootScene, BattleScene]
};

const game = new Phaser.Game(config);
window.game = game;

// Handle resize for responsive layout
game.scale.on('resize', (gameSize, baseSize, displaySize, resolution) => {
  const scene = game.scene.getScene('BattleScene');
  if (scene && scene.sys && scene.sys.settings && scene.sys.settings.active) {
    scene.handleResize(gameSize.width, gameSize.height);
  }
});

// Request fullscreen on user interaction (mobile landscape)
document.addEventListener('pointerdown', () => {
  if (!document.fullscreenElement && screen.orientation && screen.orientation.type.startsWith('landscape')) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
}, { once: false, passive: true });
