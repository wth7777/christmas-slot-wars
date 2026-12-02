import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene.js';
import { christmasAudio } from './audio/christmas-audio.js';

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
window.christmasAudio = christmasAudio;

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

// ---------------- AUDIO UNLOCK ----------------
// Android Chrome (and iOS Safari) suspend AudioContexts until a genuine user
// gesture. The first real touch/click/keypress unlocks the shared engine and
// starts the music. Listeners remove themselves after the first fire, so no
// duplicates can accumulate — and main.js only ever runs once per page load.
function unlockAudio() {
  christmasAudio.unlock();
  if (christmasAudio.unlocked) {
    window.removeEventListener('pointerdown', unlockAudio, true);
    window.removeEventListener('touchend', unlockAudio, true);
    window.removeEventListener('keydown', unlockAudio, true);
  }
}
window.addEventListener('pointerdown', unlockAudio, true);
window.addEventListener('touchend', unlockAudio, true);
window.addEventListener('keydown', unlockAudio, true);

// ---------------- AUDIO SETTINGS PANEL GLUE ----------------
// The panel itself is plain DOM (index.html) — native inputs give reliable
// touch sliders with zero Phaser input conflicts. Wired exactly once here.
function initAudioSettingsPanel() {
  const panel = document.getElementById('audio-settings');
  if (!panel) return;

  const musicToggle = document.getElementById('as-music-enabled');
  const sfxToggle = document.getElementById('as-sfx-enabled');
  const musicVol = document.getElementById('as-music-volume');
  const sfxVol = document.getElementById('as-sfx-volume');
  const masterVol = document.getElementById('as-master-volume');
  const closeBtn = document.getElementById('as-close');

  // Reflect the engine's persisted state into the controls
  musicToggle.checked = christmasAudio.musicEnabled;
  sfxToggle.checked = christmasAudio.sfxEnabled;
  musicVol.value = String(Math.round(christmasAudio.musicVolume * 100));
  sfxVol.value = String(Math.round(christmasAudio.sfxVolume * 100));
  masterVol.value = String(Math.round(christmasAudio.masterVolume * 100));

  musicToggle.addEventListener('change', () => christmasAudio.setMusicEnabled(musicToggle.checked));
  sfxToggle.addEventListener('change', () => christmasAudio.setSfxEnabled(sfxToggle.checked));
  musicVol.addEventListener('input', () => christmasAudio.setMusicVolume(Number(musicVol.value) / 100));
  sfxVol.addEventListener('input', () => christmasAudio.setSfxVolume(Number(sfxVol.value) / 100));
  masterVol.addEventListener('input', () => christmasAudio.setMasterVolume(Number(masterVol.value) / 100));

  // Persist on any change (closed panel or page leave saves the same state)
  panel.addEventListener('change', () => christmasAudio.persist());
  panel.addEventListener('input', () => christmasAudio.persist());

  closeBtn.addEventListener('click', () => panel.classList.add('hidden'));
}
initAudioSettingsPanel();
