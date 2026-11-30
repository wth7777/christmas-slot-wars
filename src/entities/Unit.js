import Phaser from 'phaser';
import { getCounterMultiplier } from '../data/units.js';

export class Unit {
  constructor(scene, team, definition, x, y, worldLeft = 0, worldRight = 2400) {
    this.scene = scene;
    this.team = team;
    this.definition = definition;
    this.maxHp = definition.hp;
    this.hp = definition.hp;
    this.lastAttack = 0;
    this.alive = true;
    this.x = x;
    this.y = y;
    this.worldLeft = worldLeft;
    this.worldRight = worldRight;
    this.radius = definition.role === 'tank' || definition.role === 'elite' ? 19 : 15;
    this.counterType = definition.counterType ?? 'melee';
    this.container = scene.add.container(x, y);
    // Restrict rendering to battlefieldCamera only (not uiCamera) using cameraFilter bitmask
    if (scene.battlefieldCamera) {
      this.container.cameraFilter = 1 << scene.battlefieldCamera.id;
    }
    this.body = scene.add.circle(0, 0, this.radius, team === 'player' ? 0x2eaa70 : 0xc7474d, 1)
      .setStrokeStyle(3, 0xffffff, 0.9);
    this.face = scene.add.text(0, -2, definition.emoji, {
      fontFamily: 'Arial, sans-serif', fontSize: '25px'
    }).setOrigin(0.5);
    this.barBg = scene.add.rectangle(0, -this.radius - 10, 34, 5, 0x202020).setOrigin(0.5);
    this.bar = scene.add.rectangle(-17, -this.radius - 10, 34, 5, 0x65e572).setOrigin(0, 0.5);
    this.container.add([this.body, this.face, this.barBg, this.bar]);
    this.nameText = scene.add.text(0, this.radius + 5, definition.name.split(' ')[0], {
      fontFamily: 'Arial, sans-serif', fontSize: '10px', color: '#ffffff',
      stroke: '#17231f', strokeThickness: 3
    }).setOrigin(0.5, 0);
    this.container.add(this.nameText);
    this.container.setDepth(10);
  }

  update(delta, units, now) {
    if (!this.alive) return;
    const direction = this.team === 'player' ? 1 : -1;
    const enemies = units.filter(u => u.alive && u.team !== this.team);
    let target = null;
    let nearest = Infinity;
    for (const enemy of enemies) {
      const distance = Math.abs(enemy.x - this.x);
      if (distance < nearest) { nearest = distance; target = enemy; }
    }

    if (target && nearest <= this.definition.range + target.radius + this.radius) {
      if (now - this.lastAttack >= this.definition.attackRate) {
        this.lastAttack = now;
        this.attack(target);
      }
    } else {
      const speed = this.definition.speed * (delta / 1000);
      let nextX = this.x + direction * speed;
      if (target) {
        const stop = this.radius + target.radius + Math.max(8, this.definition.range * 0.55);
        if (Math.abs(target.x - nextX) < stop) nextX = this.x;
      }
      this.x = Phaser.Math.Clamp(nextX, this.worldLeft + this.radius, this.worldRight - this.radius);
      this.container.x = this.x;
    }
  }

  attack(target) {
    if (!target?.alive) return;
    
    // Calculate counter multiplier
    const multiplier = getCounterMultiplier(this.counterType, target.counterType);
    const finalDamage = Math.round(this.definition.damage * multiplier);
    
    const color = this.definition.projectile ? 0x8deaff : 0xffdf8a;
    const projectile = this.scene.add.circle(this.x, this.y - 5, this.definition.projectile ? 5 : 3, color);
    projectile.setDepth(20);
    // Restrict projectile to battlefieldCamera only
    if (this.scene.battlefieldCamera) {
      projectile.cameraFilter = 1 << this.scene.battlefieldCamera.id;
    }
    
    // Show counter indicator
    if (multiplier > 1.0) {
      const counterText = this.scene.add.text(this.x, this.y - 25, '⚡ SUPER EFFECTIVE!', {
        fontFamily: 'Arial', fontSize: '12px', fontStyle: 'bold', color: '#ffff00',
        stroke: '#000000', strokeThickness: 3
      }).setOrigin(0.5).setDepth(25);
      if (this.scene.battlefieldCamera) {
        counterText.cameraFilter = 1 << this.scene.battlefieldCamera.id;
      }
      this.scene.tweens.add({
        targets: counterText,
        y: this.y - 50,
        alpha: 0,
        duration: 800,
        onComplete: () => counterText.destroy()
      });
    } else if (multiplier < 1.0) {
      const counterText = this.scene.add.text(this.x, this.y - 25, '🛡 RESISTED', {
        fontFamily: 'Arial', fontSize: '12px', fontStyle: 'bold', color: '#ff8888',
        stroke: '#000000', strokeThickness: 3
      }).setOrigin(0.5).setDepth(25);
      if (this.scene.battlefieldCamera) {
        counterText.cameraFilter = 1 << this.scene.battlefieldCamera.id;
      }
      this.scene.tweens.add({
        targets: counterText,
        y: this.y - 50,
        alpha: 0,
        duration: 800,
        onComplete: () => counterText.destroy()
      });
    }
    
    this.scene.tweens.add({
      targets: projectile, x: target.x, y: target.y - 4, duration: 180,
      onComplete: () => {
        projectile.destroy();
        target.takeDamage(finalDamage);
      }
    });
    this.scene.tweens.add({
      targets: this.container, scaleX: 1.12, scaleY: 0.92, yoyo: true, duration: 90
    });
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - amount);
    this.bar.width = 34 * (this.hp / this.maxHp);
    this.bar.fillColor = this.hp / this.maxHp < 0.3 ? 0xff5555 : 0x65e572;
    this.scene.tweens.add({ targets: this.container, alpha: 0.55, yoyo: true, duration: 70 });
    if (this.hp <= 0) this.die();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.scene.tweens.add({
      targets: this.container, alpha: 0, scale: 0.55, angle: this.team === 'player' ? -80 : 80,
      duration: 260, onComplete: () => this.container.destroy()
    });
  }

  destroy() {
    this.container?.destroy();
  }
}