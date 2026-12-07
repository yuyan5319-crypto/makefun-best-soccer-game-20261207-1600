// VOLTA STRIKERS — ball and player physics.
// Plain numbers, no engine: the ball has velocity, spin (curve), height
// (for chips, flicks and bicycle kicks) and friction; players are circles
// that push the ball and each other apart.

import { PITCH, PHYSICS } from './config.js';

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
export function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

export class Ball {
  constructor() { this.reset(PITCH.width / 2, PITCH.height / 2); }

  reset(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.z = 0;      // height above the pitch (chip / flick / bicycle)
    this.vz = 0;
    this.spin = 0;   // curve: lateral acceleration while airborne-ish
    this.owner = null; // player currently dribbling it (null = loose)
    this.lastTouch = null; // 'home' | 'away' | null
  }

  // Kick the ball in a direction. power is px/s. opts: {chip, curve, up}
  kick(angle, power, opts = {}) {
    this.vx = Math.cos(angle) * power;
    this.vy = Math.sin(angle) * power;
    this.spin = opts.curve ? (opts.curveDir || 1) * 260 : 0;
    if (opts.chip) { this.vz = 260; this.z = 2; }
    if (opts.up) { this.vz = 320; this.z = 2; }
    this.owner = null;
  }

  update(dt) {
    // Air time: gravity pulls the ball back down; only a grounded ball
    // can be controlled or tackled.
    if (this.z > 0 || this.vz > 0) {
      this.vz -= 900 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) { this.z = 0; this.vz = 0; this.spin *= 0.3; }
    }
    // Curve bends the flight while the ball is moving fast.
    if (this.spin !== 0) {
      const sp = Math.hypot(this.vx, this.vy);
      if (sp > 60) {
        const perp = Math.atan2(this.vy, this.vx) + Math.PI / 2;
        this.vx += Math.cos(perp) * this.spin * dt * 0.6;
        this.vy += Math.sin(perp) * this.spin * dt * 0.6;
        this.spin *= Math.pow(0.4, dt);
      }
    }
    const damp = Math.exp(-PHYSICS.ballFriction * dt);
    this.vx *= damp;
    this.vy *= damp;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > PHYSICS.ballMaxSpeed) {
      this.vx *= PHYSICS.ballMaxSpeed / sp;
      this.vy *= PHYSICS.ballMaxSpeed / sp;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.keepInBounds();
  }

  keepInBounds() {
    const { left, top, right, bottom, goalHalfWidth, goalDepth } = PITCH;
    const cy = PITCH.height / 2;
    // Side walls: the ball bounces off the touchlines (arcade rules, no throw-ins).
    if (this.y < top + PHYSICS.ballRadius) { this.y = top + PHYSICS.ballRadius; this.vy = Math.abs(this.vy) * 0.7; }
    if (this.y > bottom - PHYSICS.ballRadius) { this.y = bottom - PHYSICS.ballRadius; this.vy = -Math.abs(this.vy) * 0.7; }
    // Goal lines: inside the mouth the ball flies into the net; outside it bounces.
    const inMouth = Math.abs(this.y - cy) < goalHalfWidth;
    if (this.x < left - goalDepth) {
      if (inMouth) { this.x = left - goalDepth; this.vx = 0; }
      else { this.x = left + PHYSICS.ballRadius; this.vx = Math.abs(this.vx) * 0.7; }
    }
    if (this.x > right + goalDepth) {
      if (inMouth) { this.x = right + goalDepth; this.vx = 0; }
      else { this.x = right - PHYSICS.ballRadius; this.vx = -Math.abs(this.vx) * 0.7; }
    }
  }

  // Returns 'home' | 'away' when the ball fully crosses a goal line inside
  // the mouth, else null. Call after update().
  goalCheck() {
    const { left, right, goalHalfWidth, goalDepth } = PITCH;
    const cy = PITCH.height / 2;
    if (Math.abs(this.y - cy) >= goalHalfWidth) return null;
    if (this.x <= left - goalDepth + 1) return 'away'; // ball entered the left net: away scores
    if (this.x >= right + goalDepth - 1) return 'home'; // ball entered the right net: home scores
    return null;
  }

  isGrounded() { return this.z <= 0; }
}

export class Player {
  constructor(team, role, x, y, club) {
    this.team = team; // 'home' | 'away'
    this.role = role; // GK | DF | MF | FW
    this.homeX = x; this.homeY = y; // formation anchor
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.radius = PHYSICS.playerRadius;
    this.club = club;
    this.facing = team === 'home' ? 0 : Math.PI; // radians, toward opponent goal
    this.sprintUntil = 0;
    this.tackleUntil = 0;
    this.tackleCdUntil = 0;
    this.flickUntil = 0;
    this.stunnedUntil = 0;
    this.diveVx = 0; this.diveVy = 0; this.diveUntil = 0;
    this.skillCd = {}; // skill id -> timestamp when it is ready again
    this.energy = 100;
    this.hasBall = false;
    this.kickFlash = 0;
  }

  get speed() {
    const base = PHYSICS.playerSpeed * (0.85 + (this.club.speed / 100) * 0.35);
    return this.role === 'GK' ? PHYSICS.keeperSpeed : base;
  }

  get sprinting() { return performance.now() < this.sprintUntil; }
  get tackling() { return performance.now() < this.tackleUntil; }
  get stunned() { return performance.now() < this.stunnedUntil; }
  get diving() { return performance.now() < this.diveUntil; }

  moveToward(tx, ty, dt, speedScale = 1) {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 2) { this.vx = 0; this.vy = 0; return; }
    let sp = this.speed * speedScale;
    if (this.sprinting) sp *= PHYSICS.sprintMultiplier;
    if (this.stunned) sp *= 0.25;
    this.vx = (dx / d) * sp;
    this.vy = (dy / d) * sp;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.facing = Math.atan2(this.vy, this.vx);
    this.clampToPitch();
  }

  moveVector(mx, my, dt) {
    let sp = this.speed;
    if (this.sprinting) sp *= PHYSICS.sprintMultiplier;
    if (this.stunned) sp *= 0.25;
    if (this.tackling) sp *= 2.1; // slide lunge
    this.vx = mx * sp;
    this.vy = my * sp;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (mx !== 0 || my !== 0) this.facing = Math.atan2(my, mx);
    this.clampToPitch();
  }

  clampToPitch() {
    const { left, top, right, bottom } = PITCH;
    const margin = this.role === 'GK' ? 90 : 0; // keepers stay near their goal
    if (this.team === 'home') this.x = clamp(this.x, left + this.radius, left + (this.role === 'GK' ? 130 : right - left - this.radius));
    else this.x = clamp(this.x, right - (this.role === 'GK' ? 130 : right - left - this.radius), right - this.radius);
    this.y = clamp(this.y, top + this.radius, bottom - this.radius);
    void margin;
  }

  dive(angle, power) {
    this.diveVx = Math.cos(angle) * power;
    this.diveVy = Math.sin(angle) * power;
    this.diveUntil = performance.now() + 450;
  }

  updateDive(dt) {
    if (!this.diving) return;
    this.x += this.diveVx * dt;
    this.y += this.diveVy * dt;
    this.diveVx *= Math.pow(0.2, dt);
    this.diveVy *= Math.pow(0.2, dt);
    this.clampToPitch();
  }

  // Push two overlapping players apart so they never stack.
  static separate(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = a.radius + b.radius - 2;
    if (d > 0 && d < min) {
      const push = (min - d) / 2;
      const nx = dx / d;
      const ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
    }
  }
}
