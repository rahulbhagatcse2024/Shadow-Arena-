'use strict';

const MAX_STAMINA = 100;
const WAVE_HEAL = 40;
const FLOOR = 451;
const SCENE_HEIGHT = 540;
const STEP = 1 / 120;
const ATTACK_KEYS = {
  KeyZ: 'punch', KeyX: 'kick', KeyF: 'weapon', KeyC: 'lift', KeyR: 'beam', Space: 'special',
  KeyJ: 'punch', KeyK: 'kick',
};
const MOVE_KEYS = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyL', 'KeyQ', 'KeyE',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', ...Object.keys(ATTACK_KEYS)]);
const DASH = { duration: .155, cooldown: .52, cost: 16, speed: 671 };
const WEAPONS = {
  blade: { name: 'Rift Blade', color: '#ffffff' },
  staff: { name: 'Pulse Staff', color: '#dedede' },
};
const MOVES = {
  punch:   { windup: .105, active: .095, recovery: .215, reach: 79,  cost: 8,  damage: 11, push: 115, stun: .19 },
  kick:    { windup: .185, active: .115, recovery: .255, reach: 118, cost: 15, damage: 18, push: 190, stun: .27 },
  special: { windup: .275, active: .175, recovery: .44,  reach: 190, cost: 48, damage: 35, push: 360, stun: .49, breaksGuard: true },
  blade:   { windup: .17,  active: .12,  recovery: .28,  reach: 142, cost: 23, damage: 24, push: 222, stun: .28 },
  staff:   { windup: .32,  active: .13,  recovery: .37,  reach: 208, cost: 28, damage: 19, push: 260, stun: .30 },
  lift:    { windup: .14,  active: .14,  recovery: .28,  reach: 115, cost: 30, damage: 22, push: 88,  stun: .47, color: '#f4f4f4' },
  beam:    { windup: .36,  active: .16,  recovery: .49,  reach: 460, cost: 38, damage: 24, push: 236, stun: .29, color: '#ffffff' },
  starfall: { windup: .96, active: .16, recovery: .51, reach: 72, cost: 24, damage: 27, push: 235, stun: .37,
    warning: 'Starfall · Leave the circle', color: '#ffffff', breaksGuard: true },
  quake: { windup: .82, active: .12, recovery: .56, reach: Infinity, cost: 24, damage: 23, push: 284, stun: .39,
    warning: 'Rift Quake · Get ready', color: '#ffffff', breaksGuard: true },
};
const WAVES = [
  { name: 'ROOK',  hp: 75,  speed: 154, power: .52, delay: .56, guard: .15, jump: .04, color: '#c5c5c5', weapon: 'blade' },
  { name: 'FLINT', hp: 91,  speed: 176, power: .59, delay: .46, guard: .29, jump: .14, color: '#c5c5c5', weapon: 'staff' },
  { name: 'VIPER', hp: 103, speed: 209, power: .66, delay: .40, guard: .36, jump: .23, color: '#c5c5c5', weapon: 'blade' },
  { name: 'ONYX',  hp: 118, speed: 196, power: .72, delay: .34, guard: .47, jump: .26, color: '#c5c5c5', weapon: 'staff' },
  { name: 'UMBRA', hp: 170, speed: 214, power: .84, delay: .31, guard: .45, jump: .27, color: '#f7f7f7', weapon: 'blade', boss: true },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (start, end, fraction) => start + (end - start) * fraction;

class Fighter {
  constructor(x, face, hp, color, speed) {
    Object.assign(this, { x, face, hp, maxHp: hp, color, speed, stamina: MAX_STAMINA });
    this.resetPosition(x, face);
  }

  resetPosition(x, face) {
    Object.assign(this, { x, face, lift: 0, vertical: 0, push: 0, stun: 0, flash: 0, stride: 0,
      moving: 0, guard: false, attack: null, knockdown: 0, dashTime: 0, dashCooldown: 0, dashDirection: face });
  }

  startAttack(kind, targetX) {
    const move = MOVES[kind];
    if (!move || this.stun > 0 || this.attack || this.guard || this.dashTime > 0 || this.stamina < move.cost || this.hp <= 0) return false;
    this.stamina -= move.cost;
    this.attack = { kind, move, time: 0, contact: false, targetX };
    return true;
  }

  tick(dt, intent, rival, width) {
    this.stun = Math.max(0, this.stun - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.dashTime = Math.max(0, this.dashTime - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    const free = this.stun === 0 && !this.attack && this.dashTime === 0 && this.hp > 0;
    if (free) this.face = Math.sign(rival.x - this.x) || this.face;
    this.guard = free && intent.guard && this.stamina >= 9;
    const dashStarted = free && !this.guard && intent.dash && this.dashCooldown === 0 && this.stamina >= DASH.cost;
    if (dashStarted) {
      this.dashTime = DASH.duration;
      this.dashCooldown = DASH.cooldown;
      this.dashDirection = intent.move || this.face;
      this.stamina -= DASH.cost;
      this.push = 0;
    }
    if (free && !dashStarted && !this.guard && intent.jump && this.lift === 0) this.vertical = 498;
    const attackStarted = free && !dashStarted && intent.attack && this.startAttack(intent.attack, rival.x);
    this.moving = free && !this.attack && !dashStarted ? intent.move * (this.guard ? .33 : 1) : 0;
    this.stride += Math.abs(this.moving) * dt * 13;

    const lunge = this.attack && !this.attack.move.warning && this.attack.time < this.attack.move.windup ? this.face * 34 : 0;
    const speed = this.dashTime > 0 ? this.dashDirection * DASH.speed : this.moving * this.speed;
    this.x = clamp(this.x + (speed + this.push + lunge) * dt, 29, width - 29);
    this.push *= Math.pow(.015, dt);

    if (this.lift > 0 || this.vertical > 0) {
      this.lift = Math.max(0, this.lift + this.vertical * dt);
      this.vertical -= 1450 * dt;
      if (this.lift === 0) this.vertical = 0;
    }

    if (this.attack) {
      this.attack.time += dt;
      const { windup, active, recovery } = this.attack.move;
      if (this.attack.time >= windup + active + recovery) this.attack = null;
    } else if (!this.guard && this.stun === 0 && this.dashTime === 0) {
      this.stamina = Math.min(MAX_STAMINA, this.stamina + 26 * dt);
    }
    return dashStarted ? 'dash' : attackStarted ? 'swing' : null;
  }
}

const REST = Object.freeze({ move: 0, jump: false, guard: false, dash: false, swap: false, attack: null });

function attackReaches(source, target) {
  const { kind, move, targetX } = source.attack;
  if (kind === 'starfall') return Math.abs(target.x - targetX) <= move.reach;
  if (kind === 'quake') return target.lift < 23;
  const distance = (target.x - source.x) * source.face;
  if (distance < -10 || distance > move.reach) return false;
  if (kind === 'lift') return target.lift - source.lift <= 124 && source.lift - target.lift < 72;
  const height = (kind === 'kick' ? 51 : 73) + source.lift;
  return height >= target.lift + 15 && height <= target.lift + 116;
}

class ArenaRun {
  constructor(width, emit = () => {}, random = Math.random) {
    this.width = width;
    this.emit = emit;
    this.random = random;
    this.player = new Fighter(width * .29, 1, 100, '#ffffff', 263);
    this.player.weapon = 'blade';
    this.score = 0;
    this.wave = 0;
    this.cleared = 0;
    this.combo = 0;
    this.comboTime = 0;
    this.spawn();
  }

  spawn() {
    const opponent = WAVES[this.wave];
    this.player.resetPosition(this.width * .29, 1);
    this.enemy = new Fighter(this.width * .71, -1, opponent.hp, '#101010', opponent.speed);
    this.enemy.isOpponent = true;
    this.enemy.weapon = opponent.weapon;
    this.enemy.boss = Boolean(opponent.boss);
    this.enemyAI = { think: .13, rest: .38, guard: 0, retreat: 0, special: 1.1, weapon: 0,
      nextSpell: 'starfall', observed: null };
    this.phase = 'intro';
    this.timer = opponent.boss ? 1.85 : 1.16;
    this.combo = 0;
    this.comboTime = 0;
  }

  resize(width) {
    if (this.enemy.attack?.kind === 'starfall') this.enemy.attack.targetX *= width / this.width;
    this.player.x = clamp(this.player.x * width / this.width, 29, width - 29);
    this.enemy.x = clamp(this.enemy.x * width / this.width, 29, width - 29);
    this.width = width;
  }

  enemyIntent(dt) {
    const { enemy, player, enemyAI: ai } = this;
    const level = WAVES[this.wave];
    const distance = Math.abs(player.x - enemy.x);
    const toward = Math.sign(player.x - enemy.x);
    const intent = { ...REST };
    ai.think -= dt;
    ai.rest -= dt;
    ai.guard -= dt;
    ai.retreat -= dt;
    ai.special -= dt;
    ai.weapon -= dt;
    if (enemy.attack || enemy.stun > 0) return intent;

    if (ai.think <= 0) {
      ai.think = .068 + (4 - this.wave) * .018 + this.random() * .045;
      const threat = player.attack;
      if (threat !== ai.observed && threat && distance < threat.move.reach + 32) {
        ai.observed = threat;
        if (threat.move.breaksGuard) {
          if (this.random() < level.guard) ai.retreat = .46;
        } else if (this.random() < level.guard && enemy.stamina >= 17) {
          ai.guard = .28;
        }
      }
      if (ai.guard <= 0 && ai.retreat <= 0 && ai.rest <= 0) {
        const weapon = MOVES[enemy.weapon];
        const levelWithPlayer = Math.abs(player.lift - enemy.lift) < 58;
        if (enemy.boss && ai.special <= 0 && enemy.lift === 0 && enemy.stamina >= MOVES[ai.nextSpell].cost) {
          intent.attack = ai.nextSpell;
          ai.nextSpell = ai.nextSpell === 'starfall' ? 'quake' : 'starfall';
          ai.special = enemy.hp > enemy.maxHp / 2 ? 4.8 : 3.55;
        } else if (levelWithPlayer && ai.weapon <= 0 && distance <= weapon.reach - 9 && enemy.stamina >= weapon.cost) {
          intent.attack = enemy.weapon;
          ai.weapon = 2.8 - this.wave * .21;
        } else if (!enemy.boss && levelWithPlayer && this.wave >= 2 && ai.special <= 0 && distance <= 168 && enemy.stamina >= 55 && this.random() < .17 + this.wave * .035) {
          intent.attack = 'special';
          ai.special = 3.8;
        } else if (levelWithPlayer && distance < 70 && enemy.stamina >= MOVES.punch.cost && (enemy.stamina < 20 || this.random() < .56)) {
          intent.attack = 'punch';
        } else if (levelWithPlayer && distance < 113 && enemy.stamina >= MOVES.kick.cost) {
          intent.attack = 'kick';
        }
        if (intent.attack) {
          const { windup, active, recovery } = MOVES[intent.attack];
          ai.rest = windup + active + recovery + level.delay + this.random() * .19;
        }
      }
      if (!intent.attack && distance > 125 && distance < 245 && player.lift > 35 && this.random() < level.jump * .45) intent.jump = true;
    }

    intent.guard = ai.guard > 0 && enemy.stamina >= 9;
    if (ai.retreat > 0 || (enemy.stamina < 16 && distance < 155)) intent.move = -toward;
    else if (!intent.guard && (distance > 104 || (distance > 66 && ai.rest > .21))) intent.move = toward;
    return intent;
  }

  separateFighters() {
    const { player, enemy, width } = this;
    if (Math.abs(player.lift - enemy.lift) > 60 || Math.abs(player.x - enemy.x) >= 38) return;
    const left = player.x <= enemy.x ? player : enemy;
    const right = left === player ? enemy : player;
    left.x = clamp((left.x + right.x - 38) / 2, 29, width - 67);
    right.x = left.x + 38;
  }

  resolveHit(source, target) {
    const attack = source.attack;
    if (!attack || attack.contact || attack.time < attack.move.windup || attack.time > attack.move.windup + attack.move.active) return null;
    const { kind, move } = attack;
    if (!attackReaches(source, target)) return null;
    attack.contact = true;
    if (target.dashTime > 0) {
      this.emit('dodge', { target });
      return null;
    }
    const forwardGuard = target.guard && (source.x - target.x) * target.face >= 0;
    const blocked = forwardGuard && !move.breaksGuard;
    const damageScale = source === this.player ? 1 : WAVES[this.wave].power;
    const damage = Math.max(1, Math.round(move.damage * damageScale * (blocked ? .21 : 1)));
    return { source, target, kind, move, blocked, broken: forwardGuard && !blocked, damage };
  }

  applyHit({ source, target, kind, move, blocked, broken, damage }) {
    target.hp = Math.max(0, target.hp - damage);
    target.flash = .15;
    // A marked boss cast completes on schedule unless the boss is knocked out.
    const casting = target.attack?.move.warning && target.attack.time < target.attack.move.windup + target.attack.move.active;
    if (!casting) {
      target.stun = blocked ? .065 : move.stun;
      target.push = (Math.sign(target.x - source.x) || source.face) * move.push * (blocked ? .31 : 1);
      if (!blocked) {
        target.attack = null;
        if (kind === 'lift') target.vertical = 485;
      }
    }
    target.guard = false;
    if (blocked || broken) target.stamina = Math.max(0, target.stamina - (broken ? 24 : kind === 'kick' ? 16 : 10));
    let points = 0;
    if (source === this.player) {
      if (!blocked) {
        this.combo = this.comboTime > 0 ? this.combo + 1 : 1;
        this.comboTime = 1.65;
      }
      points = damage * 10 + (!blocked && this.combo >= 2 ? 35 * Math.min(this.combo - 1, 6) : 0) + (broken ? 45 : 0);
      this.score += points;
    } else if (!blocked) {
      this.combo = this.comboTime = 0;
    }
    this.emit('hit', { source, target, kind, blocked, broken, points });
  }

  tick(dt, input = REST) {
    if (this.phase === 'finished') return;
    if (this.phase !== 'combat') {
      this.timer -= dt;
      if (this.phase === 'between' || this.phase === 'ending') {
        for (const fighter of [this.player, this.enemy]) {
          fighter.tick(dt, REST, fighter === this.player ? this.enemy : this.player, this.width);
          if (fighter.hp === 0) fighter.knockdown = Math.min(1, fighter.knockdown + dt * 2.6);
        }
      }
      if (this.timer <= 0) {
        if (this.phase === 'intro') {
          this.phase = 'combat';
          this.emit('fight');
        } else if (this.phase === 'between') {
          this.wave += 1;
          this.player.hp = Math.min(100, this.player.hp + WAVE_HEAL);
          this.player.stamina = MAX_STAMINA;
          this.spawn();
          this.emit('wave');
        } else {
          this.phase = 'finished';
          this.emit('finish', { won: this.cleared === WAVES.length && this.player.hp > 0 });
        }
      }
      return;
    }

    this.comboTime = Math.max(0, this.comboTime - dt);
    if (this.comboTime === 0) this.combo = 0;
    if (input.swap && !this.player.attack && this.player.dashTime === 0 && this.player.stun === 0) {
      this.player.weapon = this.player.weapon === 'blade' ? 'staff' : 'blade';
      this.emit('equip', { weapon: this.player.weapon });
    }
    const playerInput = input.attack === 'weapon' ? { ...input, attack: this.player.weapon } : input;
    const enemyInput = this.enemyIntent(dt);
    const playerAction = this.player.tick(dt, playerInput, this.enemy, this.width);
    const enemyAction = this.enemy.tick(dt, enemyInput, this.player, this.width);
    if (playerAction) this.emit(playerAction, { source: this.player, kind: playerInput.attack });
    if (enemyAction) this.emit(enemyAction, { source: this.enemy, kind: enemyInput.attack });
    this.separateFighters();

    // Collect both contacts first so attacks that land together can trade.
    const playerHit = this.resolveHit(this.player, this.enemy);
    const enemyHit = this.resolveHit(this.enemy, this.player);
    if (playerHit) this.applyHit(playerHit);
    if (enemyHit) this.applyHit(enemyHit);
    const swing = this.player.attack;
    if (swing && !swing.contact && !swing.missShown && swing.time > swing.move.windup + swing.move.active) {
      swing.missShown = true;
      this.emit('miss', { kind: swing.kind, far: Math.abs(this.player.x - this.enemy.x) > swing.move.reach });
    }

    if (this.player.hp <= 0 || this.enemy.hp <= 0) {
      if (this.enemy.hp <= 0) {
        this.cleared += 1;
        this.score += 500 * (this.wave + 1) + Math.floor(this.player.hp * 2);
      }
      for (const fighter of [this.player, this.enemy]) {
        if (fighter.hp === 0) fighter.attack = null;
        fighter.guard = false;
        fighter.moving = 0;
        fighter.dashTime = 0;
      }
      this.phase = this.player.hp <= 0 || this.wave === WAVES.length - 1 ? 'ending' : 'between';
      this.timer = this.phase === 'ending' ? 1.02 : 1.4;
      this.emit('knockout', { defeated: [this.player, this.enemy].filter(fighter => fighter.hp === 0) });
    }
  }
}

// Branching lightning is generated once per strike in normalized scene coordinates.
function stormBolt(side) {
  const path = new Path2D();
  const branches = new Path2D();
  const origin = side > 0 ? .10 + Math.random() * .23 : .67 + Math.random() * .23;
  function trace(line, x, y, length, drift, steps, fork) {
    line.moveTo(x, y);
    for (let i = 1; i <= steps; i += 1) {
      x += drift / steps + (Math.random() - .5) * length * .041;
      y += length / steps * (.5 + Math.random());
      line.lineTo(x, y);
      if (fork && i > 5 && i < steps - 6 && Math.random() < .13) {
        trace(branches, x, y, length * (.09 + Math.random() * .24), (Math.random() - .5) * .17, 13, false);
      }
    }
  }
  trace(path, origin, .065, .57, side * .048, 49, true);
  return { path, branches, origin, age: 0 };
}

class MountainStorm {
  constructor() {
    this.image = new Image();
    this.image.src = 'crimson-grove.png';
    this.side = 1;
    this.interval = .32;
    this.bolt = null;
    this.rain = Array.from({ length: 310 }, () => ({
      x: Math.random(), y: Math.random(), speed: .75 + Math.random() * 1.3,
    }));
  }

  update(dt, onThunder) {
    this.interval -= dt;
    if (this.bolt) this.bolt.age += dt;
    if (this.interval <= 0) {
      this.bolt = stormBolt(this.side);
      this.side *= -1;
      this.interval = 2.25 + Math.random() * 2.8;
      onThunder();
    }
  }

  draw(ctx, width, height, time, reduced, menu) {
    const image = this.image;
    if (image.naturalWidth) {
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const artWidth = image.naturalWidth * scale;
      const artHeight = image.naturalHeight * scale;
      // Keep the clearing centered and the bottom crop anchored near the fighters' feet.
      ctx.drawImage(image, (width - artWidth) / 2, (height - artHeight) * FLOOR / SCENE_HEIGHT, artWidth, artHeight);
    } else {
      ctx.fillStyle = '#242424';
      ctx.fillRect(0, 0, width, height);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, menu ? '#00000082' : '#00000038');
    shade.addColorStop(.42, menu ? '#00000046' : '#00000027');
    shade.addColorStop(.62, '#00000033');
    shade.addColorStop(.84, '#00000062');
    shade.addColorStop(1, '#0000004a');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    if (reduced) return;

    // A low layer of mist moves across the valley without moving the peak.
    ctx.save();
    for (let i = 0; i < 5; i += 1) {
      const x = (((i * .29 + time * .012) % 1.45) - .225) * width;
      const y = (.67 + .035 * Math.sin(i * 5 + time * .3)) * height;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, .14);
      const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, width * .25);
      mist.addColorStop(0, '#ffb2a629');
      mist.addColorStop(1, '#ffb2a600');
      ctx.fillStyle = mist;
      ctx.fillRect(-width * .25, -width * .25, width * .5, width * .5);
      ctx.restore();
    }
    if (this.bolt && this.bolt.age < .63) {
      const { path, branches, origin, age } = this.bolt;
      const energy = Math.max(0, 1 - age / .63) ** 2;
      ctx.save();
      ctx.globalAlpha = energy;
      const flash = ctx.createRadialGradient(width * origin, height * .26, 0, width * origin, height * .26, height * .62);
      flash.addColorStop(0, '#ffffffbb');
      flash.addColorStop(.45, '#ffffff4a');
      flash.addColorStop(1, '#ffffff00');
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, width, height);
      ctx.scale(width, height);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.shadowBlur = 13;
      ctx.shadowColor = '#ffffff';
      ctx.lineWidth = 1.8 / width;
      ctx.stroke(path);
      ctx.lineWidth = .8 / width;
      ctx.stroke(branches);
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = .72;
    ctx.beginPath();
    const count = Math.min(this.rain.length, Math.ceil(width * .30));
    for (let i = 0; i < count; i += 1) {
      const drop = this.rain[i];
      const y = ((drop.y + time * drop.speed) % 1) * height;
      const x = ((drop.x + time * drop.speed * .12) % 1) * (width + 14) - 14;
      const length = drop.speed * height * .022;
      ctx.moveTo(x, y);
      ctx.lineTo(x + length * .32, y + length);
      if (i < 35) {
        const splash = (drop.y + time * 2.1) % 1;
        const ground = height * (.845 + drop.speed * .04);
        const center = drop.x * width;
        ctx.moveTo(center - 4 * splash, ground);
        ctx.lineTo(center, ground - 2 * Math.sin(splash * Math.PI));
        ctx.lineTo(center + 4 * splash, ground);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawWeapon(ctx, kind, x, y, angle, strength, color) {
  const length = kind === 'blade' ? 74 : 105;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(kind === 'blade' ? -12 : -26, 0);
  ctx.lineTo(length - 6, 0);
  ctx.stroke();
  ctx.shadowColor = color;
  ctx.shadowBlur = 8 * strength;
  if (kind === 'blade') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(8, -4);
    ctx.lineTo(length, -1);
    ctx.lineTo(length - 13, 6);
    ctx.lineTo(8, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f7f7f7';
    ctx.fillRect(8, -1, length - 20, 2);
    ctx.fillRect(4, -8, 4, 16);
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-25, 0);
    ctx.lineTo(length - 7, 0);
    ctx.stroke();
    ctx.fillStyle = '#f5f5f5';
    ctx.beginPath();
    ctx.ellipse(length - 5, 0, 8 + strength * 4, 4 + strength * 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAttackTrail(ctx, attack, extension, color) {
  if (extension < .08) return;
  const { kind } = attack;
  const tint = attack.move.color || (kind === 'special' ? '#d5d5d5' : color);
  ctx.save();
  ctx.globalAlpha *= extension * .78;
  ctx.fillStyle = tint;
  ctx.strokeStyle = tint;
  if (kind === 'lift') {
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(13, -27);
    ctx.quadraticCurveTo(112, -45, 70, -52 - extension * 110);
    ctx.quadraticCurveTo(123, -92, 92, -47);
    ctx.quadraticCurveTo(59, -23, 13, -27);
    ctx.fill();
    ctx.strokeStyle = '#f2f2f2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(42, -35);
    ctx.quadraticCurveTo(97, -60, 74, -59 - extension * 93);
    ctx.stroke();
  } else if (kind === 'staff' || kind === 'special') {
    const staff = kind === 'staff';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.ellipse((staff ? 57 : 38) + extension * (74 + 17 * i), -73, 24 + 7 * i, 29 + 6 * i, -.27, -1.14, 1.05);
      ctx.stroke();
    }
  } else if (kind === 'blade' || kind === 'kick') {
    const blade = kind === 'blade';
    const reach = (blade ? 91 : 78) * extension;
    ctx.beginPath();
    ctx.moveTo(33, blade ? -114 : -77);
    ctx.quadraticCurveTo(53 + reach, blade ? -127 : -79, 49 + reach, blade ? -65 : -54);
    ctx.quadraticCurveTo(44 + reach, blade ? -46 : -36, 23, blade ? -42 : -28);
    ctx.quadraticCurveTo(42 + reach, blade ? -63 : -44, 39 + reach, blade ? -73 : -55);
    ctx.quadraticCurveTo(45 + reach, blade ? -99 : -69, 33, blade ? -114 : -77);
    ctx.fill();
  } else {
    for (let i = 0; i < 3; i += 1) {
      const y = -83 + i * 7;
      ctx.beginPath();
      ctx.moveTo(21 + i * 8, y);
      ctx.lineTo(33 + extension * (55 - i * 5), y + 2);
      ctx.lineTo(24 + i * 8, y + 3);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBeam(ctx, attack) {
  const { windup, active, reach, color } = attack.move;
  const phase = attack.time - windup;
  if (phase > active + .13) return;
  ctx.save();
  ctx.translate(0, -73);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  if (phase < 0) {
    const charge = attack.time / windup;
    ctx.beginPath();
    ctx.arc(48, 0, 6 + charge * 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(48, 0, 25 - 6 * charge, -Math.PI / 2, Math.PI * (2 * charge - .5));
    ctx.stroke();
  } else {
    const fade = 1 - clamp((phase - active) / .13, 0, 1);
    const beam = ctx.createLinearGradient(0, -20, 0, 20);
    beam.addColorStop(0, '#a1a1a100');
    beam.addColorStop(.38, '#b6b6b6c9');
    beam.addColorStop(.5, '#f7f7f7');
    beam.addColorStop(.62, '#b6b6b6c9');
    beam.addColorStop(1, '#a1a1a100');
    ctx.globalAlpha *= fade;
    ctx.fillStyle = beam;
    ctx.fillRect(42, -20, reach - 42, 40);
    ctx.fillStyle = '#f4f4f4';
    ctx.fillRect(51, -2, reach - 51, 4);
    for (const offset of [83, 175, 297, 422]) {
      ctx.beginPath();
      ctx.ellipse(offset + phase * 85, 0, 7, 15, -.22, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBossMantle(ctx, time, empowered) {
  ctx.save();
  const tint = empowered ? '#ffffff' : '#b7b7b7';
  ctx.fillStyle = '#090909';
  ctx.lineWidth = 2;
  ctx.strokeStyle = tint;
  ctx.beginPath();
  ctx.moveTo(7, -91);
  ctx.quadraticCurveTo(-35, -106, -51, -43);
  ctx.lineTo(-65, -21 + 5 * Math.sin(time * 4));
  ctx.lineTo(-37, -32);
  ctx.lineTo(-41, -16);
  ctx.lineTo(-2, -44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.translate(4, -100);
  ctx.rotate(time * .5);
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.arc(0, 0, 42, .11, 1.27);
    ctx.stroke();
    ctx.fillStyle = tint;
    ctx.fillRect(39, -3, 6, 6);
  }
  ctx.restore();
}

function drawBossCast(ctx, attack, width) {
  const { kind, move, time, targetX } = attack;
  const phase = time - move.windup;
  if (phase > move.active + .2) return;
  const charge = clamp(time / move.windup, 0, 1);
  const fade = 1 - clamp((phase - move.active) / .2, 0, 1);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.strokeStyle = move.color;
  ctx.lineWidth = 2;
  const start = kind === 'quake' ? 0 : targetX - move.reach;
  const span = kind === 'quake' ? width : 2 * move.reach;
  const height = kind === 'quake' ? 45 : FLOOR;
  const light = ctx.createLinearGradient(0, FLOOR - height, 0, FLOOR);
  light.addColorStop(0, move.color + '00');
  light.addColorStop(1, move.color + (phase < 0 ? '63' : 'db'));
  ctx.fillStyle = light;
  ctx.fillRect(start, FLOOR - height, span, height);
  if (kind === 'starfall') {
    ctx.beginPath();
    ctx.ellipse(targetX, FLOOR, move.reach, 13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(targetX, FLOOR, move.reach * (1 - charge), 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (const x of [start, start + span]) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR);
      ctx.lineTo(x, FLOOR - 135);
      ctx.stroke();
    }
    if (phase >= 0) {
      ctx.fillStyle = '#eeeeee';
      ctx.fillRect(targetX - 5, 0, 10, FLOOR);
      ctx.fillStyle = '#c7c7c799';
      ctx.fillRect(targetX - 19, 0, 38, FLOOR);
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(0, FLOOR - 2);
    for (let x = 0; x < width + 18; x += 18) {
      const spike = phase < 0 ? charge * 12 : 20 + 21 * Math.abs(Math.sin(x));
      ctx.lineTo(x + 8, FLOOR - spike);
      ctx.lineTo(x + 18, FLOOR - 2);
    }
    ctx.stroke();
    ctx.fillStyle = '#dedede';
    ctx.fillRect(0, FLOOR - 2, width, 3);
  }
  ctx.restore();
}

function drawFighter(ctx, fighter, visualTime, showcase = false, opacity = 1) {
  const { attack, color, face, flash, guard, knockdown, lift, moving, stride, x, dashTime, dashDirection, weapon } = fighter;
  const fade = 1 - clamp(lift / 145, 0, .7);
  const bodyOpacity = opacity * (1 - clamp((knockdown - .10) / .90, 0, 1));
  if (bodyOpacity <= 0) return;
  ctx.save();
  ctx.globalAlpha *= bodyOpacity;
  ctx.translate(x, FLOOR);
  ctx.fillStyle = `rgba(0, 0, 0, ${.65 * fade})`;
  ctx.beginPath();
  ctx.ellipse(0, 2, 39 * fade, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -lift);
  ctx.scale(face, 1);
  ctx.rotate(-knockdown * 1.48);
  if (showcase) ctx.scale(1.16, 1.16);
  if (fighter.boss) {
    ctx.scale(1.16, 1.16);
    drawBossMantle(ctx, visualTime, fighter.hp <= fighter.maxHp / 2);
  }

  const step = Math.sin(stride) * Math.abs(moving);
  const bob = Math.sin(visualTime * 5 + (face < 0 ? 2 : 0)) * (moving ? 2 : 1.6);
  const swing = attack ? clamp((attack.time - attack.move.windup * .46) / (attack.move.windup * .54), 0, 1) : 0;
  const recoil = attack ? 1 - clamp((attack.time - attack.move.windup - attack.move.active) / (attack.move.recovery * .7), 0, 1) : 0;
  const extension = Math.sin(swing * Math.PI / 2) * recoil;
  const casting = attack?.move.warning;
  const lean = casting ? -5 : attack ? -7 * (1 - swing) + 21 * extension : dashTime > 0 ? 16 * dashDirection * face : guard ? -6 : 5 * moving * face;
  const hip = [0, -47 + bob];
  const shoulder = [9 + lean, -87 + bob];
  const head = [13 + lean * 1.1, -109 + bob];
  const backHand = guard ? [26, -94] : [-11 - 12 * step, -53 + bob];
  let fist = guard ? [42, -85 + bob] : [33 - 13 * step, -69 + bob];
  let foot = [28 + step * 18, 0];
  const otherFoot = [-25 - step * 18, 0];
  if (lift > 0) { foot = [32, -14]; otherFoot[1] = -23; }
  if (attack?.kind === 'punch') fist = [mix(12, 78, extension), -76 + bob];
  if (attack?.kind === 'kick') foot = [mix(18, 109, extension), -64 * extension];
  if (attack?.kind === 'special') fist = [mix(-10, 76, extension), -74 - 13 * extension];
  if (attack?.kind === 'blade') fist = [mix(4, 65, extension), mix(-94, -73, extension) + bob];
  if (attack?.kind === 'staff') fist = [mix(19, 75, extension), -73 + bob];
  if (attack?.kind === 'lift') fist = [mix(24, 68, extension), mix(-49, -135, extension)];
  if (attack?.kind === 'beam') fist = [mix(32, 56, extension), -73];
  if (casting) fist = [38, -98 - 28 * extension];
  if (dashTime > 0) {
    foot = [38 * dashDirection * face, -10];
    otherFoot[0] = -30 * dashDirection * face;
  }

  const weaponAttack = attack && WEAPONS[attack.kind];
  const weaponColor = fighter.isOpponent ? '#bdbdbd' : WEAPONS[weapon]?.color;
  if (attack?.kind === 'beam') drawBeam(ctx, attack);
  else if (attack && !casting) drawAttackTrail(ctx, attack, extension, weaponAttack ? weaponColor : color);
  if (weapon && attack && !weaponAttack && !casting) {
    drawWeapon(ctx, weapon, backHand[0], backHand[1], -2.22, .26, weaponColor);
  }

  const limb = (points, thickness, light, alpha = 1) => {
    const previous = ctx.globalAlpha;
    ctx.globalAlpha *= alpha;
    ctx.beginPath();
    points.forEach(([px, py], index) => index ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
    ctx.strokeStyle = fighter.isOpponent ? '#f4f4f4' : '#050505';
    ctx.lineWidth = thickness + (fighter.isOpponent ? 3.5 : 4);
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = thickness;
    ctx.stroke();
    ctx.globalAlpha = previous;
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bright = flash > .05 ? '#bbbbbb' : color;
  limb([hip, [-17 - step * 7, -25], otherFoot], 9, color, .51);
  limb([shoulder, [-10, -67], backHand], 8, color, .58);
  const kick = attack?.kind === 'kick' ? extension : 0;
  limb([hip, [mix(16, 52, kick) + step * 5, mix(-23, -56, kick)], foot], 10, bright);
  limb([foot, [foot[0] + 9, foot[1] - 1]], 7, bright);
  limb([hip, [4, -68 + bob], shoulder], 13, bright);
  limb([shoulder, [mix(18, fist[0] - 17, .78), fist[1] + 14 * (1 - extension)], fist], 8, bright);

  ctx.fillStyle = '#141414';
  ctx.strokeStyle = fighter.isOpponent ? '#eeeeee' : bright;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(head[0], head[1], 15, 16, -.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(head[0] - (fighter.isOpponent ? 10 : 1), head[1] - 1);
  ctx.lineTo(head[0] + 11, head[1] - 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(head[0] - 13, head[1] + 5);
  ctx.quadraticCurveTo(head[0] - 31, head[1] + 7 - step * 9, head[0] - 45 - extension * 11, head[1] + 2 + bob);
  ctx.stroke();

  if (guard) {
    ctx.strokeStyle = '#ffffffcc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(25, -63, 32, 48, 0, -.93, .95);
    ctx.stroke();
  }
  if (weaponAttack) {
    const angle = attack.kind === 'blade' ? mix(-2.15, -.11, extension) : mix(-.38, -.035, extension);
    drawWeapon(ctx, attack.kind, fist[0], fist[1], angle, .42 + extension * .58, weaponColor);
  } else if (weapon && (!attack || casting)) {
    const angle = casting ? -1.28 : guard ? -1.43 : -1.03 + bob * .014;
    drawWeapon(ctx, weapon, fist[0], fist[1], angle, .54, weaponColor);
  }
  ctx.restore();
}

class ArenaRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.storm = new MountainStorm();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.particles = [];
    this.labels = [];
    this.ripples = [];
    this.time = 0;
    this.shake = 0;
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(width * ratio));
    this.canvas.height = Math.max(1, Math.round(height * ratio));
    this.width = width;
    this.height = height;
    this.scale = Math.min(height / SCENE_HEIGHT, width / 435);
    return width / this.scale;
  }

  clear() {
    this.particles.length = this.labels.length = this.ripples.length = 0;
    this.shake = 0;
  }

  burst({ x, y, color, count, force, duration, drift = 0, shards = false }) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = force * (.22 + Math.random() * .78);
      this.particles.push({ x, y, vx: Math.cos(angle) * speed + drift,
        vy: Math.sin(angle) * speed - (shards ? 32 : 0), life: duration * (.47 + Math.random() * .53),
        color, shards });
    }
  }

  ripple(x, y, color, radius, duration, knockout = false) {
    this.ripples.push({ x, y, color, radius, duration, knockout, elapsed: 0 });
  }

  impact({ source, target, kind, blocked, broken, points }) {
    const heavy = MOVES[kind].breaksGuard;
    const x = target.x - source.face * 14;
    const y = FLOOR - target.lift - 67;
    const armed = WEAPONS[kind];
    const color = blocked ? '#bbbbbb' : MOVES[kind].color || (heavy ? '#ffffff' : armed?.color || '#f0f0f0');
    const reduced = this.reduced.matches;
    const count = reduced ? 6 : heavy ? 31 : armed ? 26 : blocked ? 12 : 17;
    this.burst({ x, y, count, color, force: heavy ? 385 : armed ? 285 : 190, duration: .42, drift: source.face * 35 });
    this.ripple(x, y, color, reduced ? 24 : heavy ? 75 : armed ? 57 : 29, heavy ? .35 : .21);
    if (!reduced && !blocked) this.shake = Math.max(this.shake, heavy ? 13 : armed ? 7.5 : kind === 'kick' ? 5 : 2);
    const label = broken ? 'GUARD BREAK' : blocked ? 'BLOCK' : points ? `+${points}` : '';
    if (label) this.labels.push({ x, y: y - 24, label, life: .69, color });
  }

  dash(source) {
    if (this.reduced.matches) return;
    this.burst({ x: source.x, y: FLOOR - source.lift - 7, color: source.color, count: 10,
      force: 110, duration: .26, drift: -source.dashDirection * 80 });
  }

  knockout(fighter) {
    const reduced = this.reduced.matches;
    const x = fighter.x;
    const y = FLOOR - fighter.lift - 63;
    const color = fighter.isOpponent ? '#dedede' : fighter.color;
    this.burst({ x, y, color, count: reduced ? 11 : 49, force: reduced ? 118 : 275, duration: .8, shards: true });
    this.ripple(x, y, color, reduced ? 43 : 132, .61, true);
    if (!reduced) {
      this.ripple(x, FLOOR - fighter.lift, '#e9e9e9', 118, .49);
      this.shake = 15;
    }
  }

  draw(run, mode, dt) {
    const { canvas, ctx, width, height, scale } = this;
    if (width <= 0 || height <= 0) return;
    const movingTime = mode !== 'paused';
    if (movingTime) this.time += dt;
    const ground = height * FLOOR / SCENE_HEIGHT;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    if (movingTime) this.storm.update(dt, () => audio.thunder());
    this.storm.draw(ctx, width, height, this.time, this.reduced.matches, mode === 'menu');

    const dtEffect = movingTime ? dt : 0;
    ctx.save();
    const shake = this.reduced.matches ? 0 : this.shake;
    ctx.translate(Math.sin(this.time * 147) * shake, ground - FLOOR * scale + Math.cos(this.time * 117) * shake * .35);
    ctx.scale(scale, scale);
    this.shake = Math.max(0, this.shake - dtEffect * 66);
    const showcase = mode === 'menu';
    const position = width < 570 ? .16 : .245;
    const player = showcase ? { ...run.player, x: run.width * position } : run.player;
    const enemy = showcase ? { ...run.enemy, x: run.width * (1 - position) } : run.enemy;
    const time = this.reduced.matches ? 0 : this.time;
    if (run.phase === 'combat' && enemy.attack?.move.warning) drawBossCast(ctx, enemy.attack, run.width);
    if (player.dashTime > 0 && !this.reduced.matches) {
      for (let i = 3; i > 0; i -= 1) {
        drawFighter(ctx, { ...player, x: player.x - i * 18 * player.dashDirection }, time, false, .23 / i);
      }
    }
    drawFighter(ctx, player, time, showcase);
    drawFighter(ctx, enemy, time, showcase);

    for (const ripple of this.ripples) {
      ripple.elapsed += dtEffect;
      const phase = clamp(ripple.elapsed / ripple.duration, 0, 1);
      const radius = 5 + ripple.radius * (1 - (1 - phase) ** 2);
      ctx.globalAlpha = (1 - phase) * .7;
      ctx.strokeStyle = ripple.color;
      ctx.lineWidth = ripple.knockout ? 3.5 * (1 - phase) + .8 : 1.8;
      ctx.beginPath();
      ctx.ellipse(ripple.x, ripple.y, radius, radius * (ripple.knockout ? .76 : .43), 0, 0, Math.PI * 2);
      ctx.stroke();
      if (ripple.knockout) {
        ctx.globalAlpha *= .55;
        ctx.beginPath();
        ctx.ellipse(ripple.x, ripple.y, radius * 1.15, radius * .87, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    this.ripples = this.ripples.filter(ripple => ripple.elapsed < ripple.duration);

    for (const particle of this.particles) {
      particle.x += particle.vx * dtEffect;
      particle.y += particle.vy * dtEffect;
      particle.vy += dtEffect * 290;
      particle.life -= dtEffect;
      ctx.globalAlpha = clamp(particle.life * 4, 0, 1);
      if (particle.shards) {
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x + 5, particle.y - 3);
        ctx.lineTo(particle.x - particle.vx * .046, particle.y - particle.vy * .046);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * .031, particle.y - particle.vy * .031);
        ctx.stroke();
      }
    }
    this.particles = this.particles.filter(particle => particle.life > 0);
    ctx.font = '800 17px system-ui';
    ctx.textAlign = 'center';
    for (const label of this.labels) {
      label.life -= dtEffect;
      label.y -= dtEffect * 43;
      ctx.globalAlpha = clamp(label.life * 3, 0, 1);
      const margin = ctx.measureText(label.label).width / 2 + 4;
      const x = clamp(label.x, margin, run.width - margin);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0a0a0a';
      ctx.strokeText(label.label, x, label.y);
      ctx.fillStyle = label.color;
      ctx.fillText(label.label, x, label.y);
    }
    this.labels = this.labels.filter(label => label.life > 0);
    ctx.restore();
  }
}

class ArenaAudio {
  constructor() {
    this.enabled = true;
    try { this.enabled = localStorage.getItem('shadow-arena-sound') !== 'off'; } catch { /* Storage can be disabled. */ }
  }

  unlock() {
    if (!this.enabled) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!this.context && Context) {
      this.context = new Context();
      this.master = this.context.createGain();
      this.master.gain.value = .76;
      this.master.connect(this.context.destination);
      this.noise = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * 3.4), this.context.sampleRate);
      const values = this.noise.getChannelData(0);
      for (let i = 0; i < values.length; i += 1) values[i] = Math.random() * 2 - 1;
    }
    if (this.context?.state === 'suspended') this.context.resume().catch(() => {});
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master) this.master.gain.value = this.enabled ? .76 : 0;
    try { localStorage.setItem('shadow-arena-sound', this.enabled ? 'on' : 'off'); } catch { /* Optional setting. */ }
    this.unlock();
  }

  thunder() {
    if (!this.enabled || this.context?.state !== 'running' || document.hidden) return;
    const start = this.context.currentTime + .17 + Math.random() * .26;
    const roll = this.context.createBufferSource();
    roll.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1300, start);
    filter.frequency.exponentialRampToValueAtTime(155, start + .28);
    filter.frequency.exponentialRampToValueAtTime(65, start + 2.75);
    const volume = this.context.createGain();
    volume.gain.setValueAtTime(.001, start);
    volume.gain.linearRampToValueAtTime(.56, start + .035);
    volume.gain.exponentialRampToValueAtTime(.13, start + .23);
    volume.gain.linearRampToValueAtTime(.68, start + .62);
    volume.gain.exponentialRampToValueAtTime(.001, start + 3.1);
    roll.connect(filter).connect(volume).connect(this.master);
    roll.start(start);
    roll.stop(start + 3.12);
    this.tone(87, 29, 1.8, .085, 'sine', start - this.context.currentTime + .04);
  }

  tone(from, to, duration, volume, type = 'sine', offset = 0) {
    const now = this.context.currentTime + offset;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  play(event, details = {}) {
    if (!this.enabled || this.context?.state !== 'running') return;
    switch (event) {
      case 'fight':
        this.tone(330, 330, .12, .09, 'triangle');
        this.tone(495, 495, .24, .085, 'triangle', .075);
        break;
      case 'swing': {
        const kind = details.kind;
        if (kind === 'beam') this.tone(178, 765, .45, .07, 'sine');
        else if (kind === 'lift') this.tone(105, 585, .25, .075, 'triangle');
        else if (MOVES[kind].warning) {
          this.tone(kind === 'starfall' ? 480 : 141, 67, MOVES[kind].windup, .095, 'triangle');
        }
        else if (kind === 'blade') this.tone(540, 125, .15, .05, 'triangle');
        else if (kind === 'staff') this.tone(135, 440, .24, .07, 'sine');
        else this.tone(kind === 'special' ? 140 : 190, 58, .13, .04, 'triangle');
        break;
      }
      case 'dash': this.tone(260, 73, .15, .036, 'triangle'); break;
      case 'equip': this.tone(details.weapon === 'blade' ? 510 : 350, 210, .13, .05, 'triangle'); break;
      case 'hit': {
        const now = this.context.currentTime;
        const burst = this.context.createBufferSource();
        const filter = this.context.createBiquadFilter();
        const gain = this.context.createGain();
        burst.buffer = this.noise;
        filter.type = 'lowpass';
        filter.frequency.value = details.blocked ? 2700 : 580;
        gain.gain.setValueAtTime(.11, now);
        gain.gain.exponentialRampToValueAtTime(.001, now + .12);
        burst.connect(filter).connect(gain).connect(this.master);
        burst.start(now);
        burst.stop(now + .13);
        this.tone(details.blocked ? 290 : 95, details.blocked ? 170 : 43, .15, .15, 'triangle');
        if (details.kind === 'special') this.tone(123, 28, .31, .22);
        else if (!details.blocked && WEAPONS[details.kind]) this.tone(225, 85, .2, .1);
        break;
      }
      case 'knockout':
        this.tone(158, 31, .45, .17, 'triangle');
        this.tone(680, 230, .37, .055, 'sine', .08);
        break;
      case 'finish':
        (details.won ? [330, 415, 494, 660] : [247, 208, 147]).forEach((note, i) => this.tone(note, note, .3, .09, 'triangle', i * .105));
        break;
      default: break;
    }
  }
}

const get = id => document.getElementById(id);
const elements = {
  arena: get('arena'), menu: get('menu'), start: get('start'), sound: get('sound'), pause: get('pause'),
  rules: get('rules'), ranks: get('ranks'), paused: get('break'), result: get('result'), call: get('round-call'),
  announcer: get('announcer'), wave: get('wave'), enemyName: get('enemy-name'), score: get('score'), combo: get('combo'),
  loadout: get('loadout'), location: get('location'), staminaCount: get('stamina-count'), enemyWeapon: get('enemy-weapon'),
  enemyTag: get('enemy-tag'), hint: get('combat-hint'), warning: get('boss-warning'),
  warningText: get('warning-text'), castFill: get('cast-fill'),
  playerHealth: get('player-health'), enemyHealth: get('enemy-health'), playerStamina: get('player-stamina'),
  enemyStamina: get('enemy-stamina'), playerHp: get('player-hp'), enemyHp: get('enemy-hp'), enemyHud: get('enemy-hud'),
  steps: [...get('wave-steps').children], touches: get('touch-controls'), form: get('score-form'), name: get('fighter-name'),
  save: get('save-score'), saveStatus: get('score-status'), ranksStatus: get('ranks-status'), ranksWrap: get('ranks-wrap'),
  ranksRows: get('ranks-rows'), ranksRetry: get('ranks-retry'),
};

const renderer = new ArenaRenderer(get('stage'));
const audio = new ArenaAudio();
const held = new Set();
const pointers = new Map();
const touchLayout = matchMedia('(pointer: coarse)');
let run = new ArenaRun(renderer.resize(), gameEvent);
let mode = 'menu';
let queuedAttack = null;
let jumpQueued = false;
let dashQueued = false;
let swapQueued = false;
let accumulator = 0;
let roundCall = '';
let callTime = 0;
let hintTime = 0;
let completedRun = null;
let ranksRequest = 0;

function setMode(next) {
  mode = next;
  elements.arena.dataset.state = mode;
  elements.menu.hidden = mode !== 'menu';
  elements.pause.hidden = mode !== 'playing';
  elements.touches.hidden = mode !== 'playing';
  elements.hint.hidden = mode === 'menu';
  elements.location.hidden = mode !== 'menu';
  if (mode === 'menu') elements.warning.hidden = true;
}

function combatHint(message, duration = .85) {
  if (hintTime <= 0 || elements.hint.textContent !== message) {
    elements.hint.textContent = message;
    elements.announcer.textContent = message;
  }
  hintTime = duration;
}

function showCall(message, seconds = 0) {
  roundCall = message;
  callTime = seconds;
}

function clearInput() {
  held.clear();
  pointers.clear();
  queuedAttack = null;
  jumpQueued = false;
  dashQueued = false;
  swapQueued = false;
  hintTime = 0;
  elements.touches.querySelectorAll('.held').forEach(button => button.classList.remove('held'));
}

function begin() {
  audio.unlock();
  if (elements.paused.open) elements.paused.close();
  if (elements.result.open) elements.result.close();
  run = new ArenaRun(renderer.width / renderer.scale, gameEvent);
  completedRun = null;
  renderer.clear();
  clearInput();
  accumulator = 0;
  showCall('WAVE 01');
  elements.announcer.textContent = 'Wave 1 of 5. Opponent Rook.';
  setMode('playing');
  elements.arena.focus({ preventScroll: true });
}

function goToMenu() {
  if (elements.paused.open) elements.paused.close();
  if (elements.result.open) elements.result.close();
  run = new ArenaRun(renderer.width / renderer.scale, gameEvent);
  renderer.clear();
  clearInput();
  showCall('');
  setMode('menu');
  elements.start.focus({ preventScroll: true });
}

function pause(showDialog = true) {
  if (mode !== 'playing') return;
  clearInput();
  setMode('paused');
  if (showDialog) elements.paused.showModal();
}

function resume() {
  if (mode !== 'paused') return;
  elements.paused.close();
  audio.unlock();
  clearInput();
  setMode('playing');
  elements.arena.focus({ preventScroll: true });
}

function gameEvent(type, details) {
  audio.play(type, details);
  switch (type) {
    case 'fight': showCall('FIGHT', .37); break;
    case 'wave': {
      const wave = run.wave + 1;
      showCall(run.enemy.boss ? 'UMBRA' : `WAVE ${String(wave).padStart(2, '0')}`);
      elements.announcer.textContent = run.enemy.boss ? 'Final boss. Umbra.' : `Wave ${wave} of 5. Opponent ${WAVES[run.wave].name}.`;
      break;
    }
    case 'hit':
      if (details.source === run.player) hintTime = 0;
      renderer.impact(details);
      break;
    case 'miss':
      combatHint(details.far ? 'Out of reach · Move closer' : 'Missed · Try again', .72);
      break;
    case 'swing':
      if (details.source === run.player) hintTime = 0;
      break;
    case 'dash': renderer.dash(details.source); break;
    case 'dodge': {
      const { target } = details;
      renderer.labels.push({ x: target.x, y: FLOOR - target.lift - 131, label: 'DODGE', life: .54, color: target.color });
      break;
    }
    case 'equip':
      combatHint(`${WEAPONS[details.weapon].name} equipped`, .68);
      break;
    case 'knockout': {
      clearInput();
      for (const fighter of details.defeated) renderer.knockout(fighter);
      const playerDown = run.player.hp <= 0;
      showCall(!playerDown && run.cleared === WAVES.length ? 'FINAL K.O.' : 'KNOCKOUT');
      elements.announcer.textContent = playerDown ? 'You were knocked out.' : `Opponent knocked out. ${run.cleared} of 5 waves cleared.`;
      break;
    }
    case 'finish': showResult(details.won); break;
    default: break;
  }
}

function showResult(won) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  completedRun = { id, score: run.score, cleared: run.cleared };
  setMode('result');
  showCall('');
  get('result-title').textContent = won ? 'Victory' : 'Game over';
  get('final-score').textContent = run.score.toLocaleString();
  get('final-wave').textContent = `${run.cleared} / ${WAVES.length}`;
  elements.form.hidden = run.score === 0;
  elements.save.disabled = false;
  elements.save.textContent = 'Save score';
  elements.name.disabled = false;
  elements.saveStatus.textContent = run.score === 0 ? 'Land a hit to earn points for the leaderboard.' : '';
  elements.result.showModal();
}

function isHeld(key) {
  return held.has(key) || [...pointers.values()].some(button => button.dataset.key === key);
}

function queueKey(key) {
  if (run.phase !== 'combat') return;
  const attack = ATTACK_KEYS[key];
  if (attack) queuedAttack = { kind: attack, time: .26 };
  if (key === 'KeyW' || key === 'ArrowUp') jumpQueued = true;
  if (key === 'KeyQ') dashQueued = true;
  if (key === 'KeyE') swapQueued = !swapQueued;
}

function combatInput() {
  const holdingWeapon = isHeld('KeyF');
  const requested = queuedAttack?.kind || (holdingWeapon ? 'weapon' : null);
  const guard = isHeld('KeyS') || isHeld('KeyL');
  const { player } = run;
  const free = !player.attack && player.stun === 0 && player.dashTime === 0;
  const dash = dashQueued && free && !guard && player.dashCooldown === 0 && player.stamina >= DASH.cost;
  const swap = swapQueued && free;
  const left = isHeld('KeyA') || isHeld('ArrowLeft');
  const right = isHeld('KeyD') || isHeld('ArrowRight');
  let move = Number(right) - Number(left);
  let attack = null;

  if (requested && free && !guard && !dash) {
    const weapon = swap ? (player.weapon === 'blade' ? 'staff' : 'blade') : player.weapon;
    const swing = MOVES[requested === 'weapon' ? weapon : requested];
    const gap = run.enemy.x - player.x;
    if (holdingWeapon && requested === 'weapon' && Math.abs(gap) > swing.reach) {
      // Keep the original tap buffered briefly. A long hold only strikes in range.
      if (queuedAttack && (queuedAttack.time -= STEP) <= .10) queuedAttack = null;
      if (!left && !right) {
        move = Math.sign(gap);
        combatHint('Closing in…', .12);
      }
    } else {
      if (player.stamina < swing.cost) combatHint(`Need ${swing.cost} stamina`, .42);
      else attack = requested;
      queuedAttack = null;
    }
  } else if (queuedAttack && (queuedAttack.time -= STEP) <= 0) {
    if (guard) combatHint('Release block to attack');
    queuedAttack = null;
  }
  const jump = jumpQueued;
  if (swap) swapQueued = false;
  jumpQueued = false;
  dashQueued = false;
  return { move, guard, jump, dash, swap, attack };
}

function hud() {
  const enemy = WAVES[run.wave];
  elements.wave.textContent = String(run.wave + 1).padStart(2, '0');
  elements.enemyName.textContent = enemy.name;
  elements.enemyTag.textContent = enemy.boss ? 'BOSS' : 'CPU';
  elements.enemyWeapon.textContent = WEAPONS[run.enemy.weapon].name;
  elements.enemyHud.style.setProperty('--team', enemy.color);
  elements.playerHealth.value = run.player.hp;
  elements.enemyHealth.max = enemy.hp;
  elements.enemyHealth.value = run.enemy.hp;
  elements.playerStamina.value = run.player.stamina;
  elements.staminaCount.textContent = `${Math.floor(run.player.stamina)} STA`;
  elements.enemyStamina.value = run.enemy.stamina;
  elements.playerHp.textContent = `${run.player.hp} HP`;
  elements.enemyHp.textContent = `${run.enemy.hp} HP`;
  const loadout = WEAPONS[run.player.weapon];
  if (elements.loadout.textContent !== loadout.name) {
    elements.loadout.textContent = loadout.name;
    elements.loadout.style.setProperty('--weapon-color', loadout.color);
  }
  elements.hint.classList.toggle('feedback', hintTime > 0);
  if (hintTime <= 0 && mode !== 'menu') {
    const key = touchLayout.matches ? 'Weapon' : 'F';
    elements.hint.textContent = `Hold ${key} to strike · ${MOVES[run.player.weapon].cost} STA`;
  }
  const cast = run.enemy.attack;
  const warning = run.phase === 'combat' && cast?.move.warning && cast.time < cast.move.windup;
  elements.warning.hidden = !warning;
  if (warning) {
    const cue = cast.kind === 'quake' && cast.move.windup - cast.time <= .38
      ? 'Rift Quake · Jump now' : cast.move.warning;
    if (elements.warningText.textContent !== cue) elements.warningText.textContent = cue;
    elements.warning.style.setProperty('--cast-color', cast.move.color);
    elements.castFill.style.transform = `scaleX(${cast.time / cast.move.windup})`;
  }
  elements.steps.forEach((step, index) => {
    step.classList.toggle('cleared', index < run.cleared);
    step.classList.toggle('current', index === run.wave && index >= run.cleared);
  });
  elements.score.textContent = String(run.score).padStart(5, '0');
  elements.combo.hidden = run.combo < 2 || mode === 'menu';
  elements.combo.textContent = `${run.combo} HIT COMBO`;
  elements.call.hidden = !roundCall || mode !== 'playing';
  elements.call.textContent = roundCall;
}

const boardRequest = async (method, submission) => {
  const options = { method, cache: 'no-store', signal: AbortSignal.timeout(8000) };
  if (submission) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(submission);
  }
  const response = await fetch('leaderboard.php', options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Leaderboard is unavailable. Try again.');
  return data;
};

async function loadRanks() {
  const request = ++ranksRequest;
  elements.ranksStatus.textContent = 'Loading scores…';
  elements.ranksWrap.hidden = true;
  elements.ranksRetry.hidden = true;
  try {
    const { scores } = await boardRequest('GET');
    if (request !== ranksRequest) return;
    elements.ranksRows.replaceChildren();
    elements.ranksStatus.textContent = scores.length ? '' : 'No scores yet. Finish a run to set the first score.';
    scores.forEach(({ name, score, cleared }, index) => {
      const row = elements.ranksRows.insertRow();
      for (const value of [index + 1, name, `${cleared} / ${WAVES.length}`, score.toLocaleString()]) {
        row.insertCell().textContent = value;
      }
    });
    elements.ranksWrap.hidden = scores.length === 0;
  } catch {
    if (request !== ranksRequest) return;
    elements.ranksStatus.textContent = 'Could not load scores. Check the PHP server and try again.';
    elements.ranksRetry.hidden = false;
  }
}

function openRanks() {
  if (mode === 'playing') pause(false);
  elements.ranks.showModal();
  loadRanks();
}

elements.form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!completedRun || elements.save.disabled) return;
  const name = elements.name.value.trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{1,17}$/u.test(name)) {
    elements.saveStatus.textContent = 'Use 2–18 characters. Start with a letter or number and use letters, numbers, spaces, hyphens, or underscores.';
    elements.name.focus();
    return;
  }
  const submission = completedRun;
  elements.save.disabled = elements.name.disabled = true;
  elements.saveStatus.textContent = 'Saving score…';
  try {
    const entry = await boardRequest('POST', { ...submission, name });
    if (submission !== completedRun) return;
    elements.save.textContent = entry.rank ? 'Saved' : 'Unranked';
    elements.saveStatus.textContent = entry.rank ? `Score saved at rank ${entry.rank}.` : 'Your score is below the top 20.';
  } catch (error) {
    if (submission !== completedRun) return;
    elements.save.disabled = elements.name.disabled = false;
    elements.saveStatus.textContent = error instanceof SyntaxError || error.name === 'TimeoutError' || error instanceof TypeError
      ? 'Could not save. Check the PHP server and try again.' : error.message;
  }
});

function applySoundLabel() {
  elements.sound.setAttribute('aria-pressed', String(audio.enabled));
  get('sound-state').textContent = audio.enabled ? 'on' : 'off';
}

elements.start.addEventListener('click', begin);
elements.sound.addEventListener('click', () => {
  audio.toggle();
  applySoundLabel();
  if (mode === 'playing') elements.arena.focus({ preventScroll: true });
});
elements.pause.addEventListener('click', () => pause());
get('resume').addEventListener('click', resume);
get('close-pause').addEventListener('click', resume);
get('restart-paused').addEventListener('click', begin);
get('quit').addEventListener('click', goToMenu);
get('open-rules').addEventListener('click', () => elements.rules.showModal());
get('open-ranks').addEventListener('click', openRanks);
get('result-ranks').addEventListener('click', openRanks);
get('play-again').addEventListener('click', begin);
get('close-result').addEventListener('click', goToMenu);
elements.ranksRetry.addEventListener('click', loadRanks);
elements.ranks.addEventListener('close', () => {
  ranksRequest += 1;
  if (mode === 'paused' && !elements.paused.open) elements.paused.showModal();
});
elements.paused.addEventListener('cancel', event => { event.preventDefault(); resume(); });
elements.result.addEventListener('cancel', event => { event.preventDefault(); goToMenu(); });
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));

window.addEventListener('keydown', event => {
  if (mode !== 'playing' || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === 'Escape') {
    event.preventDefault();
    if (!event.repeat) pause();
    return;
  }
  if (!MOVE_KEYS.has(event.code) || (event.code === 'Space' && event.target instanceof HTMLButtonElement)) return;
  event.preventDefault();
  if (!event.repeat && !held.has(event.code)) queueKey(event.code);
  held.add(event.code);
});
window.addEventListener('keyup', event => held.delete(event.code));
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

elements.touches.addEventListener('pointerdown', event => {
  const button = event.target.closest('button[data-key]');
  if (!button || mode !== 'playing' || event.button !== 0) return;
  event.preventDefault();
  queueKey(button.dataset.key);
  pointers.set(event.pointerId, button);
  button.setPointerCapture(event.pointerId);
  button.classList.add('held');
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  elements.touches.addEventListener(type, event => {
    const button = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (button && !isHeld(button.dataset.key)) button.classList.remove('held');
  });
}

new ResizeObserver(() => run.resize(renderer.resize())).observe(elements.arena);
applySoundLabel();
setMode('menu');
let lastFrame = performance.now();
let hudTime = 0;

function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0, .075);
  lastFrame = now;
  if (mode === 'playing') {
    if (callTime > 0 && (callTime -= dt) <= 0) showCall('');
    hintTime = Math.max(0, hintTime - dt);
    accumulator += dt;
    while (accumulator >= STEP && mode === 'playing') {
      run.tick(STEP, run.phase === 'combat' ? combatInput() : REST);
      accumulator -= STEP;
    }
  } else {
    accumulator = 0;
  }
  hudTime += dt;
  if (hudTime >= 1 / 24) {
    hud();
    hudTime = 0;
  }
  renderer.draw(run, mode, dt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
