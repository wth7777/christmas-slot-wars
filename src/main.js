import Phaser from 'phaser';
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
  scene: [BattleScene]
};

const game = new Phaser.Game(config);
window.game = game;

// Explicitly start the scene to ensure it's in the scene manager
game.events.once('ready', () => {
  game.scene.start('BattleScene');
});

// Handle resize for responsive layout
game.scale.on('resize', (gameSize, baseSize, displaySize, resolution) => {
  const scene = game.scene.getScene('BattleScene');
  if (scene && scene.sys && scene.sys.settings && scene.sys.settings.active) {
    scene.handleResize(gameSize);
  }
});

// Request fullscreen on user interaction (mobile landscape)
document.addEventListener('pointerdown', () => {
  if (!document.fullscreenElement && screen.orientation && screen.orientation.type.startsWith('landscape')) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
}, { once: false, passive: true });