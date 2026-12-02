import Phaser from 'phaser';
import { getCounterMultiplier } from '../data/units.js';

// Sprite sizes - all sprites are 64x64 sheets, scaled for battlefield display.
// SPRITE_SCALE is VISUAL ONLY: characters occupy ~30-49x36-42px inside each frame
// (measured alpha bounding boxes), so 0.8 renders them ~34px tall on screen —
// clearly recognizable on a phone. SPRITE_RADIUS (hitbox/logic) is unchanged.
const SPRITE_SCALE = 0.8;
const SPRITE_WIDTH = 64 * SPRITE_SCALE;
const SPRITE_HEIGHT = 64 * SPRITE_SCALE;
const SPRITE_RADIUS = 12; // Collision radius (gameplay logic - do not change)
// Visual anchor offsets derived from the display size
const BAR_Y = -(SPRITE_HEIGHT / 2 + 3);
const NAME_Y = -(SPRITE_HEIGHT / 2 + 9);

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
    this.radius = SPRITE_RADIUS;
    this.counterType = definition.counterType ?? 'melee';
    
    // Create container for the unit
    this.container = scene.add.container(x, y);
    
    // Create sprite if spriteId is defined
    if (definition.spriteId) {
      this.sprite = this.createSprite(definition.spriteId);
      if (this.sprite) {
        this.container.add(this.sprite);
        
        // Set flipX for enemy sprites (they face left)
        if (team === 'enemy') {
          this.sprite.setFlipX(true);
        }
      } else {
        // Fallback to placeholder if sprite failed to load
        this.sprite = null;
        this.createPlaceholder();
      }
    } else {
      // Fallback to placeholder if no sprite
      this.sprite = null;
      this.createPlaceholder();
    }
    
    // Health bar (positioned above the larger sprite)
    this.barBg = scene.add.rectangle(0, BAR_Y, 34, 5, 0x202020).setOrigin(0, 0.5);
    this.bar = scene.add.rectangle(-17, BAR_Y, 34, 5, 0x65e572).setOrigin(0, 0.5);
    this.container.add([this.barBg, this.bar]);
    
    // Unit name above sprite
    this.nameText = scene.add.text(0, NAME_Y, definition.name.split(' ')[0], {
      fontFamily: 'Arial, sans-serif', fontSize: '10px', color: '#ffffff',
      stroke: '#17231f', strokeThickness: 3
    }).setOrigin(0.5, 0);
    this.container.add(this.nameText);
    
    // Animation setup
    this.setupAnimations();
    
    // Depth sorts lanes naturally (lower y = drawn in front) while staying
    // above world decor (depth 0-8) and below projectiles (depth 20)
    this.container.setDepth(10 + y / 1000);
  }
  
  createSprite(spriteId) {
    // Create sprite from loaded animation strips
    // Animation keys are: `${spriteId}-idle`, `${spriteId}-walk`, etc.
    // Use the idle animation as the default texture
    
    const key = `${spriteId}-idle`;
    
    // Try to load the sprite sheet
    let sprite = this.scene.add.sprite(0, 0, key);
    
    // Check if texture was loaded successfully
    const texture = this.scene.textures.get(key);
    const hasValidTexture = texture && texture.source && texture.source.length > 0;
    
    if (sprite && hasValidTexture) {
      sprite.setScale(SPRITE_SCALE);
      sprite.setOrigin(0.5, 0.5);
      sprite.setDepth(0);
    } else {
      // Fallback to placeholder if sprite failed to load
      console.warn(`[Unit] Sprite texture '${key}' not loaded, using placeholder for ${spriteId}`);
      sprite.destroy();
      return null;
    }
    
    return sprite;
  }
  
  createPlaceholder() {
    // Fallback placeholder sprite
    const color = this.team === 'player' ? 0x2eaa70 : 0xc7474d;
    this.body = this.scene.add.circle(0, 0, this.radius, color, 1)
      .setStrokeStyle(3, 0xffffff, 0.9);
    
    this.face = this.scene.add.text(0, -2, this.definition.emoji, {
      fontFamily: 'Arial, sans-serif', fontSize: '25px'
    }).setOrigin(0.5);
    
    this.container.add([this.body, this.face]);
  }
  
  setupAnimations() {
    if (!this.sprite || !this.definition.spriteId) return;
    
    const key = this.definition.spriteId;
    const anims = this.sprite.anims;
    
    // Create animations from loaded spritesheets
    // Each spritesheet is loaded as `${key}-${animType}` with 4 frames (0-3)
    
    if (!anims.exists('idle')) {
      anims.create({
        key: 'idle',
        frames: anims.generateFrameNumbers(`${key}-idle`, { start: 0, end: 3 }),
        frameRate: 4,
        repeat: -1
      });
    }
    
    if (!anims.exists('walk')) {
      anims.create({
        key: 'walk',
        frames: anims.generateFrameNumbers(`${key}-walk`, { start: 0, end: 3 }),
        frameRate: 8,
        repeat: -1
      });
    }
    
    if (!anims.exists('attack')) {
      anims.create({
        key: 'attack',
        frames: anims.generateFrameNumbers(`${key}-attack`, { start: 0, end: 3 }),
        frameRate: 12,
        repeat: 0,
        hideOnComplete: true
      });
    }
    
    if (!anims.exists('hurt')) {
      anims.create({
        key: 'hurt',
        frames: anims.generateFrameNumbers(`${key}-hurt`, { start: 0, end: 3 }),
        frameRate: 6,
        repeat: 0,
        hideOnComplete: true
      });
    }
    
    if (!anims.exists('die')) {
      anims.create({
        key: 'die',
        frames: anims.generateFrameNumbers(`${key}-die`, { start: 0, end: 3 }),
        frameRate: 10,
        repeat: 0,
        hideOnComplete: false
      });
    }
    
    // Set up animation completion handlers
    this.sprite.on('animationcomplete', (animation) => {
      if (animation.key === 'attack' || animation.key === 'hurt') {
        // Return to walk or idle state
        this.playIfReady('walk');
      }
    });
    
    // Start idle animation
    if (this.sprite.texture && this.sprite.texture.key === `${key}-idle`) {
      this.sprite.play('idle');
    }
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

    const inRange = target && nearest <= this.definition.range + target.radius + this.radius;
    
    if (inRange) {
      if (now - this.lastAttack >= this.definition.attackRate) {
        this.lastAttack = now;
        this.attack(target);
      }
      this.playIfReady('attack');
    } else {
      const speed = this.definition.speed * (delta / 1000);
      let nextX = this.x + direction * speed;
      if (target) {
        const stop = this.radius + target.radius + Math.max(8, this.definition.range * 0.55);
        if (Math.abs(target.x - nextX) < stop) nextX = this.x;
      }
      this.x = Phaser.Math.Clamp(nextX, this.worldLeft + this.radius, this.worldRight - this.radius);
      this.container.x = this.x;
      this.playIfReady('walk');
    }
  }
  
  playIfReady(animKey) {
    // Guard also against destroyed sprites (scene restart safety): a destroyed
    // Phaser sprite no longer exposes an animation state.
    if (!this.sprite?.anims || !this.definition.spriteId) return;
    // Only play if not currently playing a non-repeating animation (attack, hurt, die)
    if (!this.sprite.anims.currentAnimation || 
        this.sprite.anims.currentAnimation.repeat === -1 ||
        this.sprite.anims.currentAnimation.key !== animKey) {
      // Check if we're not in a special animation state
      if (this.sprite.anims.currentAnimation) {
        const currAnim = this.sprite.anims.currentAnimation.key;
        if (currAnim !== 'idle' && currAnim !== 'walk') {
          return;
        }
      }
      this.sprite.play(animKey, true);
    }
  }

  attack(target) {
    if (!target?.alive) return;
    
    this.sprite?.play('attack', true);
    
    // Audio: swing (melee) / magic (ranged) fire ONCE per actual attack action,
    // never from animation frame updates. Ice Wizard is the only 'ranged' role.
    const isMagicAttack = this.definition.role === 'ranged';
    this.scene.audio?.play(isMagicAttack ? 'magic' : 'swing');
    
    // Calculate counter multiplier
    const multiplier = getCounterMultiplier(this.counterType, target.counterType);
    const finalDamage = Math.round(this.definition.damage * multiplier);
    
    const color = this.definition.projectile ? 0x8deaff : 0xffdf8a;
    const projectile = this.scene.add.circle(this.x, this.y - 5, this.definition.projectile ? 5 : 3, color);
    projectile.setDepth(20);
    this.scene.registerWorldObject?.(projectile);
    
    // Show counter indicator
    if (multiplier > 1.0) {
      const counterText = this.scene.add.text(this.x, this.y - 25, '⚡ SUPER EFFECTIVE!', {
        fontFamily: 'Arial', fontSize: '12px', fontStyle: 'bold', color: '#ffff00',
        stroke: '#000000', strokeThickness: 3
      }).setOrigin(0.5).setDepth(25);
      this.scene.registerWorldObject?.(counterText);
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
      this.scene.registerWorldObject?.(counterText);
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
        // Audio: the moment the melee hit lands (magic attacks already have
        // their cast sound; the target's hurt sound plays via takeDamage)
        if (!isMagicAttack) this.scene.audio?.play('impact');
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
    
    // Audio: unit received damage
    this.scene.audio?.play('hurt');
    
    this.sprite?.play('hurt', true);
    
    this.scene.tweens.add({ targets: this.container, alpha: 0.55, yoyo: true, duration: 70 });
    if (this.hp <= 0) this.die();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    
    // Audio: unit defeated
    this.scene.audio?.play('death');
    
    this.sprite?.play('die', true);
    
    this.scene.tweens.add({
      targets: this.container, alpha: 0, scale: 0.55, angle: this.team === 'player' ? -80 : 80,
      duration: 260, onComplete: () => {
        if (this.sprite) this.sprite.destroy();
        this.container.destroy();
      }
    });
  }

  destroy() {
    this.sprite?.destroy();
    if (this.container) this.container.destroy();
  }
}