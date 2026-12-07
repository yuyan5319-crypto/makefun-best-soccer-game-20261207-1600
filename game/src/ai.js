// VOLTA STRIKERS — team AI.
// One brain for both sides: teammates hold formation, support the ball
// carrier and press when defending; opponents chase, tackle and shoot;
// keepers track the ball and dive at fast shots (the Keeper Dive skill).

import { PITCH, PHYSICS, FORMATION } from './config.js';
import { clamp, dist, angleTo, Player } from './physics.js';

export function buildTeam(team, club) {
  const flip = team === 'away';
  return FORMATION.map((slot) => {
    const fx = flip ? 1 - slot.x : slot.x;
    const x = PITCH.left + fx * (PITCH.right - PITCH.left);
    const y = PITCH.top + slot.y * (PITCH.bottom - PITCH.top);
    return new Player(team, slot.role, x, y, club);
  });
}

export class TeamBrain {
  constructor(team, players, ball, getOpponent) {
    this.team = team;
    this.players = players;
    this.ball = ball;
    this.getOpponent = getOpponent;
    this.shootCooldown = 0;
  }

  get keeper() { return this.players.find((p) => p.role === 'GK'); }
  get outfield() { return this.players.filter((p) => p.role !== 'GK'); }

  // Where a player should stand when the ball is loose or with the enemy:
  // formation anchor shifted toward the ball, never past the halfway line
  // for defenders.
  anchorFor(p, i) {
    const slot = FORMATION[i];
    const flip = this.team === 'away';
    const fx = flip ? 1 - slot.x : slot.x;
    let x = PITCH.left + fx * (PITCH.right - PITCH.left);
    let y = PITCH.top + slot.y * (PITCH.bottom - PITCH.top);
    const ball = this.ball;
    const shift = 0.22;
    x += (ball.x - PITCH.width / 2) * shift * (this.team === 'home' ? 1 : 1);
    y += (ball.y - PITCH.height / 2) * shift;
    if (p.role === 'DF') {
      const mid = PITCH.width / 2;
      x = this.team === 'home' ? Math.min(x, mid - 60) : Math.max(x, mid + 60);
    }
    return { x, y };
  }

  update(dt, controlled, now) {
    const ball = this.ball;
    const opponents = this.getOpponent();
    const ballOwner = ball.owner;
    const weHaveIt = ballOwner && ballOwner.team === this.team;
    const theyHaveIt = ballOwner && ballOwner.team !== this.team;

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p === controlled) continue; // the human drives this one
      p.updateDive(dt);
      // A player with the ball plays the carrier role — including a keeper,
      // who punts it upfield instead of standing on it forever.
      if (p.hasBall) { this.updateCarrier(p, dt, now); continue; }
      if (p.role === 'GK') { this.updateKeeper(p, dt, now); continue; }
      if (weHaveIt) { this.updateSupport(p, i, dt); continue; }
      if (theyHaveIt) { this.updateDefend(p, ballOwner, dt, now); continue; }
      // Loose ball: the nearest outfield player chases, the rest hold shape.
      const nearest = this.nearestOutfieldTo(ball.x, ball.y, null);
      if (nearest === p) p.moveToward(ball.x, ball.y, dt, 1.05);
      else { const a = this.anchorFor(p, i); p.moveToward(a.x, a.y, dt, 0.8); }
    }
    // Keep bodies apart.
    const all = [...this.players, ...opponents];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) Player.separate(all[i], all[j]);
    }
  }

  nearestOutfieldTo(x, y, exclude) {
    let best = null;
    let bestD = Infinity;
    for (const p of this.outfield) {
      if (p === exclude) continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  updateKeeper(p, dt, now) {
    const ball = this.ball;
    const goalX = this.team === 'home' ? PITCH.left + 14 : PITCH.right - 14;
    const cy = PITCH.height / 2;
    // Track the ball's height, staying a step off the line.
    const targetY = clamp(ball.y, cy - PITCH.goalHalfWidth - 10, cy + PITCH.goalHalfWidth + 10);
    const targetX = goalX + (this.team === 'home' ? 18 : -18);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const towardGoal = this.team === 'home' ? ball.vx < -180 : ball.vx > 180;
    const close = this.team === 'home'
      ? ball.x < PITCH.left + 320
      : ball.x > PITCH.right - 320;
    // Keeper Dive skill: lunge at a fast shot heading for the goal. Aim at
    // where the ball will cross the goal line, not where it is now.
    if (ball.isGrounded() && towardGoal && close && ballSpeed > 380 && !p.diving && now > (p.diveReadyAt || 0)) {
      const goalLineX = this.team === 'home' ? PITCH.left : PITCH.right;
      const timeToGoal = Math.abs((goalLineX - ball.x) / (ball.vx || 1));
      const aimY = clamp(ball.y + ball.vy * timeToGoal, cy - PITCH.goalHalfWidth - 20, cy + PITCH.goalHalfWidth + 20);
      p.dive(angleTo(p.x, p.y, goalX, aimY), 600);
      p.diveReadyAt = now + 1000;
      return;
    }
    if (!p.diving) p.moveToward(targetX, targetY, dt, 1.1);
  }

  updateCarrier(p, dt, now) {
    // A keeper who catches the ball holds it a beat, then punts it upfield.
    if (p.role === 'GK') {
      if (!p.puntAt || p.puntAt <= now - 3000) p.puntAt = now + 700;
      if (now < p.puntAt) return;
      p.puntAt = 0;
      const mate = this.players.find((m) => m.role === 'MF') || this.players[3];
      const targetX = mate.x + (this.team === 'home' ? 60 : -60);
      const targetY = mate.y;
      this.shootFrom(p, angleTo(p.x, p.y, targetX, targetY), PHYSICS.passPower * 1.25, true);
      return;
    }
    // Dribble toward the opponent goal; shoot when in range, pass when pressed.
    const goalX = this.team === 'home' ? PITCH.right - 30 : PITCH.left + 30;
    const cy = PITCH.height / 2;
    const dGoal = dist(p.x, p.y, goalX, cy);
    const opponents = this.getOpponent();
    const nearestFoe = opponents.reduce((best, o) => (dist(o.x, o.y, p.x, p.y) < dist(best.x, best.y, p.x, p.y) ? o : best), opponents[0]);
    const foeClose = dist(nearestFoe.x, nearestFoe.y, p.x, p.y) < 46;
    if (dGoal < 200 && now > this.shootCooldown) {
      // Shoot at a corner: pick the far post from the keeper.
      const keeper = opponents.find((o) => o.role === 'GK');
      const farPost = keeper && keeper.y > cy ? cy - PITCH.goalHalfWidth + 14 : cy + PITCH.goalHalfWidth - 14;
      const power = PHYSICS.shootPower * (0.8 + (p.club.attack / 100) * 0.4);
      this.shootFrom(p, angleTo(p.x, p.y, goalX, farPost), power, false);
      this.shootCooldown = now + 1800;
      return;
    }
    if (foeClose && Math.random() < 0.65) {
      // Pressed: lay it off to the most open teammate.
      const mate = this.mostOpenMate(p);
      if (mate) { this.passTo(p, mate); return; }
    }
    // Dribble with a little weave so the carrier is not a straight line.
    const weave = Math.sin(now / 500 + p.homeY) * 26;
    p.moveToward(goalX, cy + weave, dt, 0.92);
  }

  updateSupport(p, i, dt) {
    // Push up the pitch ahead of the ball, offering a passing lane.
    const a = this.anchorFor(p, i);
    const attackDir = this.team === 'home' ? 1 : -1;
    p.moveToward(a.x + attackDir * 70, a.y, dt, 0.85);
  }

  updateDefend(p, carrier, dt, now) {
    // Nearest player presses the carrier and slide-tackles in range;
    // the rest drop between the ball and their own goal.
    const nearest = this.nearestOutfieldTo(carrier.x, carrier.y, null);
    if (nearest === p) {
      const d = dist(p.x, p.y, carrier.x, carrier.y);
      // Press the carrier but stop a step off: overlapping bodies shove the
      // carrier around, and the slide tackle covers the last few pixels.
      if (d > 30) p.moveToward(carrier.x, carrier.y, dt, 1.08);
      if (d < PHYSICS.tackleRange + 6 && now > (p.tackleCdUntil || 0) && carrier.team !== this.team) {
        p.tackleUntil = now + 260;
        p.tackleCdUntil = now + 1800;
        p.moveToward(carrier.x, carrier.y, dt, 2.0);
      }
    } else {
      const goalX = this.team === 'home' ? PITCH.left + 40 : PITCH.right - 40;
      const mx = (carrier.x + goalX) / 2;
      const my = (carrier.y + PITCH.height / 2) / 2;
      p.moveToward(mx, my, dt, 0.9);
    }
  }

  mostOpenMate(from) {
    const opponents = this.getOpponent();
    let best = null;
    let bestScore = -Infinity;
    for (const m of this.players) {
      if (m === from || m.role === 'GK') continue;
      const foeD = Math.min(...opponents.map((o) => dist(o.x, o.y, m.x, m.y)));
      const forward = this.team === 'home' ? m.x - from.x : from.x - m.x;
      const score = foeD + forward * 0.6;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  // Shared shot helper used by the carrier AI; main.js uses the same shape
  // for the human player's shots so both sides play by the same rules.
  // onShot (set by main.js) reports the shot for the match stats.
  shootFrom(p, angle, power, chip) {
    const ball = this.ball;
    ball.kick(angle, power, chip ? { chip: true } : {});
    ball.lastTouch = p.team;
    p.hasBall = false;
    p.kickFlash = performance.now() + 140;
    // A keeper's punt is a distribution, not a shot; chip marks it.
    if (this.onShot && !chip) this.onShot(p.team);
  }

  passTo(from, mate) {
    const ball = this.ball;
    const lead = 0.28; // lead the receiver a little
    const tx = mate.x + mate.vx * lead;
    const ty = mate.y + mate.vy * lead;
    ball.kick(angleTo(from.x, from.y, tx, ty), PHYSICS.passPower, {});
    ball.lastTouch = from.team;
    from.hasBall = false;
    from.kickFlash = performance.now() + 120;
  }
}
