import { rollUnit } from '../data/units.js';

export class SlotMachine {
  constructor(scene) {
    this.scene = scene;
    this.spinning = false;
    this.spinTimer = null;
  }

  spin(onResult) {
    if (this.spinning) return;
    this.spinning = true;
    const candidates = Array.from({ length: 9 }, () => rollUnit());
    let index = 0;
    this.scene.events.emit('slot:update', candidates[0], true);
    this.spinTimer = this.scene.time.addEvent({
      delay: 95,
      repeat: 12,
      callback: () => {
        this.scene.events.emit('slot:update', candidates[Math.min(index, 8)], true);
        index++;
      }
    });
    this.scene.time.delayedCall(1350, () => {
      const result = rollUnit();
      this.spinning = false;
      this.scene.events.emit('slot:update', result, false);
      onResult(result);
    });
  }

  destroy() {
    this.spinTimer?.remove(false);
  }
}
