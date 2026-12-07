// VOLTA STRIKERS — the game itself.
// State machine (menu → kickoff → playing → goal → full time), the human
// player's eight skills, all five modes, the cup bracket, penalties, the
// skills challenge, and the deterministic screenshot scenes (?shot=).
// No build step: this file and its modules run as-is in the browser.

import { PITCH, CLUBS, SKILLS, MODES, MATCH_LENGTHS, PHYSICS, FORMATION } from './config.js';
import { Ball, Player, clamp, dist, angleTo } from './physics.js';
import { buildTeam, TeamBrain } from './ai.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';

const $ = (id) => document.getElementById(id);
const now = () => performance.now();

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.render = new Renderer(canvas);
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.phase = 'menu'; // menu | playing | goal | fulltime | penalties | skills
    this.mode = 'quick';
    this.modeIdx = 0; // index into MODES, picked on the title screen
    this.lengthIdx = 1; // Classic 90s
    this.clubIdx = 0; // Ember City FC
    this.homeClub = CLUBS[0];
    this.awayClub = CLUBS[1];
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_LENGTHS[1].seconds;
    this.elapsed = 0;
    this.goalTimer = 0;
    this.goalScorer = null;
    this.stats = this.freshStats();
    this.particles = [];
    this.hint = '';
    this.hintUntil = 0;
    this.ball = new Ball();
    this.homePlayers = [];
    this.awayPlayers = [];
    this.homeBrain = null;
    this.awayBrain = null;
    this.controlled = null;
    this.cup = null; // { stage: 'semi' | 'final', wins: 0, opponents: [] }
    this.extraTime = false;
    this.pen = null; // penalty shootout state
    this.skills = null; // skills-challenge state
    this.last = 0;
    this.shotScene = null;
  }

  freshStats() {
    return { shotsHome: 0, shotsAway: 0, tackles: 0, passes: 0, saves: 0, skillCounts: {} };
  }

  // ---- setup ----

  pickRival(excludeIds) {
    const pool = CLUBS.filter((c) => !excludeIds.includes(c.id));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  startMatch(mode, lengthIdx) {
    this.mode = mode;
    this.lengthIdx = lengthIdx;
    this.homeClub = CLUBS[this.clubIdx];
    if (this.cup) {
      // Cup bracket: semi-final vs the first drawn rival, final vs the second.
      this.awayClub = this.cup.stage === 'semi' ? this.cup.opponents[0] : this.cup.opponents[1];
    } else {
      this.awayClub = this.pickRival([this.homeClub.id]);
    }
    this.score = { home: 0, away: 0 };
    this.stats = this.freshStats();
    this.clock = MATCH_LENGTHS[lengthIdx].seconds;
    this.elapsed = 0;
    this.extraTime = false;
    this.particles = [];
    this.homePlayers = buildTeam('home', this.homeClub);
    this.awayPlayers = buildTeam('away', this.awayClub);
    this.homeBrain = new TeamBrain('home', this.homePlayers, this.ball, () => this.awayPlayers);
    this.awayBrain = new TeamBrain('away', this.awayPlayers, this.ball, () => this.homePlayers);
    const countShot = (team) => { if (team === 'home') this.stats.shotsHome++; else this.stats.shotsAway++; };
    this.homeBrain.onShot = countShot;
    this.awayBrain.onShot = countShot;
    this.controlled = this.homePlayers.find((p) => p.role === 'FW');
    this.phase = 'playing';
    this.kickoff('home');
    this.sound.whistle(1);
    this.showHint('WASD move · mouse aims · CLICK or SPACE shoot · X pass · T through pass');
  }

  startCup() {
    const rivals = CLUBS.filter((c) => c.id !== CLUBS[this.clubIdx].id);
    const shuffled = [...rivals].sort(() => Math.random() - 0.5);
    this.cup = { stage: 'semi', wins: 0, opponents: [shuffled[0], shuffled[1], shuffled[2]] };
    this.startMatch('cup', this.lengthIdx);
  }

  startPenalties(onDone) {
    this.mode = 'penalties';
    this.pen = {
      round: 1, you: 0, them: 0, youKicks: 0, themKicks: 0,
      stage: 'aim', // aim | flying | save-aim | save-flying | done
      message: 'Round 1 — your kick. Aim with the mouse, click to shoot.',
      ballX: 0, ballY: 0, ballVx: 0, ballVy: 0, ballFlying: false,
      keeperX: 0, keeperY: 0, keeperDive: 0, keeperTarget: 0,
      shooterX: 0, shooterY: 0, result: null, timer: 0,
      onDone: onDone || null,
    };
    this.phase = 'penalties';
    this.setupPenaltyKick();
  }

  startSkillsChallenge() {
    this.mode = 'skills';
    this.skills = { timeLeft: 60, points: 0, hits: 0, targets: [], targetTimer: 0 };
    this.homeClub = CLUBS[this.clubIdx];
    this.awayClub = CLUBS[1];
    this.homePlayers = buildTeam('home', this.homeClub);
    this.awayPlayers = [];
    this.homeBrain = new TeamBrain('home', this.homePlayers, this.ball, () => []);
    this.awayBrain = null;
    this.controlled = this.homePlayers.find((p) => p.role === 'FW');
    this.phase = 'skills';
    this.ball.reset(PITCH.width / 2, PITCH.height / 2 + 60);
    this.ball.owner = this.controlled;
    this.controlled.hasBall = true;
    this.spawnTargets();
    this.showHint('Shoot the ball through the golden rings — 100 points each. 60 seconds!');
  }

  spawnTargets() {
    this.skills.targets = [];
    for (let i = 0; i < 6; i++) {
      this.skills.targets.push({
        x: PITCH.left + 90 + Math.random() * (PITCH.right - PITCH.left - 180),
        y: PITCH.top + 70 + Math.random() * (PITCH.bottom - PITCH.top - 140),
        r: 26, hit: false,
      });
    }
  }

  kickoff(team) {
    // Reset everyone to formation, ball at centre with the kicking FW.
    const reset = (players, side) => {
      players.forEach((p, i) => {
        const slot = FORMATION[i];
        const fx = side === 'away' ? 1 - slot.x : slot.x;
        p.x = PITCH.left + fx * (PITCH.right - PITCH.left);
        p.y = PITCH.top + slot.y * (PITCH.bottom - PITCH.top);
        p.vx = 0; p.vy = 0; p.hasBall = false;
        p.facing = side === 'home' ? 0 : Math.PI;
      });
    };
    reset(this.homePlayers, 'home');
    reset(this.awayPlayers, 'away');
    this.ball.reset(PITCH.width / 2, PITCH.height / 2);
    const kicker = (team === 'home' ? this.homePlayers : this.awayPlayers).find((p) => p.role === 'FW');
    this.ball.owner = kicker;
    kicker.hasBall = true;
    this.controlled = team === 'home' ? kicker : this.homePlayers.find((p) => p.role === 'FW');
    // Kickoff protection: the receiving forward cannot be tackled for the
    // first 1.5 seconds, so a kickoff is never stripped on the spot.
    this.kickoffUntil = now() + 1500;
  }

  showHint(text, ms = 4200) {
    this.hint = text;
    this.hintUntil = now() + ms;
  }

  // ---- skills ----

  useSkill(id) {
    const p = this.controlled;
    if (!p || this.phase !== 'playing') return false;
    const skill = SKILLS.find((s) => s.id === id);
    if (!skill) return false;
    const t = now();
    if ((p.skillCd[id] || 0) > t) return false;
    if (p.energy < skill.energy) { this.showHint(`${skill.name} needs ${skill.energy} stamina — ease off the sprint!`, 2200); return false; }
    p.energy -= skill.energy;
    p.skillCd[id] = t + skill.cooldown * 1000;
    this.stats.skillCounts[skill.name] = (this.stats.skillCounts[skill.name] || 0) + 1;
    return true;
  }

  doSprint() {
    const p = this.controlled;
    if (!p) return;
    if (p.energy < 10) return;
    p.sprintUntil = now() + 1000;
    p.energy -= 10;
  }

  doSlideTackle() {
    const p = this.controlled;
    if (!p || !this.useSkill('tackle')) return;
    p.tackleUntil = now() + 280;
    p.tackleCdUntil = now() + 1800;
    this.sound.noise(0.15, 0.25, 700);
  }

  doRainbowFlick() {
    const p = this.controlled;
    if (!p || !p.hasBall || !this.useSkill('flick')) return;
    const ball = this.ball;
    ball.kick(p.facing, 200, { up: true });
    ball.pendingOwner = p;
    p.hasBall = false;
    p.flickUntil = now() + 600;
    this.sound.tone(500, 0.18, 'sine', 0.4, 900);
    this.showHint('Rainbow Flick! The ball sails over the marker.', 1800);
  }

  doBicycleKick() {
    const p = this.controlled;
    const ball = this.ball;
    if (!p || ball.z < 8 || dist(p.x, p.y, ball.x, ball.y) > 46 || !this.useSkill('bicycle')) return;
    const goalX = PITCH.right - 20;
    const cy = PITCH.height / 2;
    const keeper = this.awayPlayers.find((o) => o.role === 'GK');
    const farPost = keeper && keeper.y > cy ? cy - PITCH.goalHalfWidth + 12 : cy + PITCH.goalHalfWidth - 12;
    ball.kick(angleTo(p.x, p.y, goalX, farPost), PHYSICS.shootPower * 1.15, {});
    ball.lastTouch = 'home';
    this.stats.shotsHome++;
    this.sound.kick();
    this.showHint('BICYCLE KICK!', 1600);
  }

  doShoot() {
    const p = this.controlled;
    const ball = this.ball;
    if (!p || !p.hasBall) return;
    const chip = this.input.down('c');
    const curve = this.input.down('v');
    if (chip && !this.useSkill('chip')) return;
    if (curve && !this.useSkill('curve')) return;
    // Aim: at the mouse when it is on the pitch, else straight at goal.
    const mouse = this.input.mouse;
    let angle;
    if (mouse.x > PITCH.left && mouse.x < PITCH.right && mouse.y > PITCH.top && mouse.y < PITCH.bottom) {
      angle = angleTo(p.x, p.y, mouse.x, mouse.y);
    } else {
      const goalX = PITCH.right - 20;
      angle = angleTo(p.x, p.y, goalX, PITCH.height / 2);
    }
    const power = PHYSICS.shootPower * (0.85 + (p.club.attack / 100) * 0.35);
    ball.kick(angle, power, chip ? { chip: true } : curve ? { curve: true, curveDir: mouse.y < p.y ? -1 : 1 } : {});
    ball.lastTouch = 'home';
    p.hasBall = false;
    p.kickFlash = now() + 140;
    this.stats.shotsHome++;
    this.sound.kick();
    this.render.shake(90, 2);
  }

  doPass(through) {
    const p = this.controlled;
    const ball = this.ball;
    if (!p || !p.hasBall) return;
    if (through && !this.useSkill('through')) return;
    const mates = this.homePlayers.filter((m) => m !== p && m.role !== 'GK');
    if (mates.length === 0) return;
    let best = null;
    let bestScore = -Infinity;
    for (const m of mates) {
      const foeD = Math.min(...this.awayPlayers.map((o) => dist(o.x, o.y, m.x, m.y)));
      const forward = m.x - p.x;
      const facingScore = Math.cos(angleTo(p.x, p.y, m.x, m.y) - p.facing);
      const score = foeD * 0.7 + forward * 0.5 + facingScore * 60 + (through ? forward * 0.8 : 0);
      if (score > bestScore) { bestScore = score; best = m; }
    }
    if (!best) return;
    const lead = through ? 0.55 : 0.28;
    const tx = best.x + best.vx * lead + (through ? 46 : 0);
    const ty = best.y + best.vy * lead;
    ball.kick(angleTo(p.x, p.y, tx, ty), PHYSICS.passPower, {});
    ball.lastTouch = 'home';
    p.hasBall = false;
    p.kickFlash = now() + 120;
    this.stats.passes++;
    this.sound.pass();
  }

  // ---- match flow ----

  onGoal(team) {
    if (team === 'home') this.score.home++;
    else this.score.away++;
    this.goalScorer = team;
    this.phase = 'goal';
    this.goalTimer = 2.4;
    this.sound.goal();
    this.sound.whistle(1);
    this.render.shake(500, 6);
    this.spawnConfetti(team === 'home' ? PITCH.right - 40 : PITCH.left + 40, PITCH.height / 2);
    if (this.mode === 'golden') {
      // Golden Goal: the match ends on the first goal.
      this.goalTimer = 2.4;
      this.pendingFullTime = true;
      return;
    }
    this.pendingFullTime = false;
  }

  spawnConfetti(x, y) {
    const colors = ['#ffd54f', '#ffffff', '#7ee787', '#9be7ff', '#ff7b72'];
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 420,
        vy: -Math.random() * 380 - 40,
        color: colors[i % colors.length],
        life: 1.6 + Math.random() * 0.8,
      });
    }
  }

  endMatch() {
    this.phase = 'fulltime';
    this.sound.whistle(3);
    if (this.mode === 'cup') {
      const won = this.score.home > this.score.away;
      const drawn = this.score.home === this.score.away;
      if (drawn && !this.extraTime) {
        // Cup tie: 30 seconds of golden goal, then most shots wins.
        this.extraTime = true;
        this.clock = 30;
        this.phase = 'playing';
        this.kickoff('home');
        this.showHint('Cup tie! 30 seconds of golden goal — next goal wins.', 4000);
        return;
      }
      if (drawn && this.extraTime) {
        const homeWinsTie = this.stats.shotsHome >= this.stats.shotsAway;
        this.cupResult = homeWinsTie ? 'tiebreak-win' : 'tiebreak-loss';
        return;
      }
      this.cupResult = won ? 'win' : 'loss';
      if (won) {
        this.cup.wins++;
        if (this.cup.stage === 'semi') {
          this.cup.stage = 'final';
          this.cupResult = 'semi-win';
        } else {
          this.cupResult = 'champion';
        }
      }
    }
  }

  backToMenu() {
    this.phase = 'menu';
    this.cup = null;
    this.pen = null;
    this.skills = null;
    this.particles = [];
  }

  // ---- penalties ----

  setupPenaltyKick() {
    const pen = this.pen;
    pen.stage = 'aim';
    pen.ballX = PITCH.width / 2;
    pen.ballY = PITCH.height / 2 + 150;
    pen.keeperX = PITCH.right - 60;
    pen.keeperY = PITCH.height / 2;
    pen.keeperDive = 0;
    pen.message = `Round ${pen.round} — your kick. Aim inside the goal, click to shoot.`;
  }

  setupPenaltySave() {
    const pen = this.pen;
    pen.stage = 'save-aim';
    pen.ballX = PITCH.width / 2;
    pen.ballY = PITCH.height / 2 - 150;
    pen.shooterX = PITCH.width / 2 - 40;
    pen.shooterY = PITCH.height / 2;
    pen.keeperX = PITCH.left + 60;
    pen.keeperY = PITCH.height / 2;
    pen.message = `Round ${pen.round} — their kick. Move the mouse to position your keeper, click to dive!`;
    pen.timer = 1.2;
  }

  resolvePenaltyKick() {
    const pen = this.pen;
    const cy = PITCH.height / 2;
    const aimY = clamp(this.input.mouse.y, cy - PITCH.goalHalfWidth + 8, cy + PITCH.goalHalfWidth - 8);
    const aimX = PITCH.right - 6;
    // The keeper reads the shot: dives toward a point near the aim, with error.
    const keeperGuess = aimY + (Math.random() - 0.5) * 150;
    const keeperReach = 52;
    const saved = Math.abs(keeperGuess - aimY) < keeperReach && Math.random() < 0.75;
    pen.keeperTarget = keeperGuess;
    pen.keeperDive = 1;
    pen.ballFlying = true;
    pen.ballVx = (aimX - pen.ballX) * 2.2;
    pen.ballVy = (aimY - pen.ballY) * 2.2;
    pen.stage = 'flying';
    pen.timer = 0.9;
    pen.pendingResult = saved ? 'saved' : 'goal';
    this.sound.kick();
  }

  resolvePenaltySave() {
    const pen = this.pen;
    const cy = PITCH.height / 2;
    const targetY = cy + (Math.random() - 0.5) * (PITCH.goalHalfWidth * 2 - 30);
    const keeperReach = 54;
    const saved = Math.abs(pen.keeperY - targetY) < keeperReach;
    pen.ballFlying = true;
    pen.ballVx = (PITCH.left + 6 - pen.ballX) * 2.2;
    pen.ballVy = (targetY - pen.ballY) * 2.2;
    pen.stage = 'save-flying';
    pen.timer = 0.9;
    pen.pendingResult = saved ? 'saved' : 'goal';
    this.sound.kick();
  }

  advancePenalties() {
    const pen = this.pen;
    const scored = pen.pendingResult === 'goal';
    if (pen.stage === 'flying') {
      pen.youKicks++;
      if (scored) { pen.you++; pen.message = `GOAL! You score — ${pen.you} : ${pen.them}.`; this.sound.goal(); }
      else { pen.message = `Saved! Still ${pen.you} : ${pen.them}.`; this.sound.save(); }
      this.setupPenaltySave();
    } else {
      pen.themKicks++;
      if (scored) { pen.them++; pen.message = `They score — ${pen.you} : ${pen.them}.`; }
      else { pen.message = `YOU SAVE IT! ${pen.you} : ${pen.them}.`; this.sound.save(); }
      if (pen.youKicks >= 5 && pen.themKicks >= 5) {
        if (pen.you !== pen.them) { this.finishPenalties(); return; }
        pen.round++; // sudden death
        pen.youKicks = 0; pen.themKicks = 0;
        pen.message = `Sudden death, round ${pen.round} — next goal wins it.`;
        this.setupPenaltyKick();
      } else if (pen.youKicks < 5) {
        pen.round = Math.max(pen.youKicks, pen.themKicks) + 1;
        this.setupPenaltyKick();
      } else {
        pen.round = Math.max(pen.youKicks, pen.themKicks) + 1;
        this.setupPenaltySave();
      }
    }
  }

  finishPenalties() {
    const pen = this.pen;
    const won = pen.you > pen.them;
    pen.stage = 'done';
    pen.message = won
      ? `YOU WIN THE SHOOTOUT ${pen.you}–${pen.them}! Press ENTER for the menu.`
      : `You lose the shootout ${pen.you}–${pen.them}. Press ENTER for the menu.`;
    if (pen.onDone) pen.onDone(won, pen.you, pen.them);
  }

  // ---- per-frame update ----

  update(dt) {
    const t = now();
    if (this.phase === 'menu') { this.updateMenu(); return; }
    if (this.phase === 'fulltime') {
      if (this.input.hit('Enter')) {
        if (this.mode === 'cup' && this.cupResult === 'semi-win') {
          // Straight into the final.
          this.cupResult = null;
          this.startMatch('cup', this.lengthIdx);
        } else if (this.mode === 'cup' && this.cupResult === 'champion') {
          this.backToMenu();
        } else if (this.mode === 'skills') {
          this.startSkillsChallenge();
        } else if (this.mode === 'penalties') {
          this.startPenalties();
        } else {
          this.startMatch(this.mode, this.lengthIdx);
        }
      }
      if (this.input.hit('Escape')) this.backToMenu();
      return;
    }
    if (this.phase === 'penalties') { this.updatePenalties(dt); return; }
    if (this.phase === 'skills') { this.updateSkills(dt); return; }
    if (this.phase === 'goal') {
      this.goalTimer -= dt;
      this.updateParticles(dt);
      if (this.goalTimer <= 0) {
        if (this.pendingFullTime) { this.endMatch(); return; }
        this.phase = 'playing';
        this.kickoff(this.goalScorer === 'home' ? 'away' : 'home');
      }
      return;
    }
    if (this.phase !== 'playing') return;

    // Clock.
    if (this.mode === 'golden') {
      this.elapsed += dt;
      if (this.elapsed > 300) this.endMatch(); // 5 scoreless minutes: call it a draw
    } else {
      this.clock -= dt;
      if (this.clock <= 0) { this.clock = 0; this.endMatch(); return; }
    }

    this.updateMatch(dt, t);
  }

  updateMenu() {
    const input = this.input;
    if (input.hit('ArrowLeft')) { this.clubIdx = (this.clubIdx + CLUBS.length - 1) % CLUBS.length; this.sound.click(); }
    if (input.hit('ArrowRight')) { this.clubIdx = (this.clubIdx + 1) % CLUBS.length; this.sound.click(); }
    if (input.hit('ArrowUp')) { this.modeIdx = ((this.modeIdx ?? 0) + MODES.length - 1) % MODES.length; this.sound.click(); }
    if (input.hit('ArrowDown')) { this.modeIdx = ((this.modeIdx ?? 0) + 1) % MODES.length; this.sound.click(); }
    if (input.hit('1')) this.lengthIdx = 0;
    if (input.hit('2')) this.lengthIdx = 1;
    if (input.hit('3')) this.lengthIdx = 2;
    if (input.hit('Enter')) {
      this.sound.ensure();
      const mode = MODES[this.modeIdx ?? 0].id;
      if (mode === 'cup') this.startCup();
      else if (mode === 'penalties') this.startPenalties();
      else if (mode === 'skills') this.startSkillsChallenge();
      else this.startMatch(mode, this.lengthIdx);
    }
    if (input.hit('m')) this.sound.toggleMute();
  }

  updateMatch(dt, t) {
    const input = this.input;
    const ball = this.ball;
    this.sound.ensure();
    if (input.hit('Escape')) { this.backToMenu(); return; }

    // --- human player ---
    const p = this.controlled;
    if (p) {
      p.energy = Math.min(100, p.energy + 9 * dt);
      const mv = input.moveVector();
      if (mv.x !== 0 || mv.y !== 0) p.moveVector(mv.x, mv.y, dt);
      else { p.vx = 0; p.vy = 0; }
      if (input.down('Shift')) this.doSprint();
      if (input.hit('s')) this.doSlideTackle();
      if (input.hit('f')) this.doRainbowFlick();
      if (input.hit('b')) this.doBicycleKick();
      if (input.hit(' ')) this.doShoot();
      if (input.mouse.clicked) this.doShoot();
      if (input.hit('x')) this.doPass(false);
      if (input.hit('t')) this.doPass(true);
      if (input.hit('Tab')) this.cycleControlled();
      if (input.hit('m')) this.sound.toggleMute();
      p.updateDive(dt);
    }

    // --- AI brains ---
    this.homeBrain.update(dt, this.controlled, t);
    this.awayBrain.update(dt, null, t);

    // --- ball: dribble, pickup, deflection, goals ---
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + Math.cos(o.facing) * 22;
      ball.y = o.y + Math.sin(o.facing) * 22;
      ball.vx = 0; ball.vy = 0; ball.z = 0;
      o.hasBall = true;
    } else {
      ball.update(dt);
      this.tryPickup();
      this.deflectOffPlayers();
      const goal = ball.goalCheck();
      if (goal) { this.onGoal(goal); return; }
      // A pending flick re-attaches when the ball lands near its owner.
      if (ball.pendingOwner && ball.isGrounded()) {
        const o = ball.pendingOwner;
        if (dist(o.x, o.y, ball.x, ball.y) < 44) {
          ball.owner = o; o.hasBall = true;
        }
        ball.pendingOwner = null;
      }
    }

    // --- tackles steal the ball ---
    this.resolveTackles(t);
    // --- auto-switch control to the home player nearest the ball ---
    this.autoSwitch();
    // --- particles ---
    this.updateParticles(dt);
  }

  cycleControlled() {
    const out = this.homePlayers.filter((p) => p.role !== 'GK');
    const i = out.indexOf(this.controlled);
    this.controlled = out[(i + 1) % out.length];
    this.showHint(`Now controlling the ${this.controlled.role}`, 1400);
  }

  autoSwitch() {
    const ball = this.ball;
    if (ball.owner && ball.owner.team === 'home') {
      if (this.controlled !== ball.owner && ball.owner.role !== 'GK') this.controlled = ball.owner;
      return;
    }
    if (ball.owner && ball.owner.team === 'away') return; // keep current defender
    // Loose ball: control the nearest home outfield player.
    let best = null;
    let bestD = Infinity;
    for (const p of this.homePlayers) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best && this.controlled !== best) this.controlled = best;
  }

  tryPickup() {
    const ball = this.ball;
    if (!ball.isGrounded() || ball.owner) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 320) return; // too hot to trap; it deflects instead
    const all = [...this.homePlayers, ...this.awayPlayers];
    for (const p of all) {
      if (dist(p.x, p.y, ball.x, ball.y) < p.radius + 9) {
        ball.owner = p;
        p.hasBall = true;
        ball.lastTouch = p.team;
        return;
      }
    }
  }

  deflectOffPlayers() {
    const ball = this.ball;
    if (ball.owner) return;
    const all = [...this.homePlayers, ...this.awayPlayers];
    for (const p of all) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      const reach = p.radius + 8 + (p.diving ? 14 : 0);
      if (d < reach && d > 0) {
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed < 60) continue; // slow balls are picked up, not bounced
        // Bounce the ball off the player's body.
        const nx = (ball.x - p.x) / d;
        const ny = (ball.y - p.y) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= 0.55; ball.vy *= 0.55;
          ball.x = p.x + nx * reach;
          ball.y = p.y + ny * reach;
          if (p.role === 'GK' && ball.lastTouch && ball.lastTouch !== p.team) {
            this.stats.saves++;
            this.sound.save();
            this.showHint('What a save!', 1500);
          } else {
            this.sound.bounce();
          }
        }
      }
    }
  }

  resolveTackles(t) {
    const ball = this.ball;
    const carrier = ball.owner;
    if (!carrier) return;
    if (this.kickoffUntil && t < this.kickoffUntil) return; // kickoff protection
    const foes = carrier.team === 'home' ? this.awayPlayers : this.homePlayers;
    for (const f of foes) {
      if (!f.tackling) continue;
      if (dist(f.x, f.y, carrier.x, carrier.y) < PHYSICS.tackleRange + 10 && ball.isGrounded()) {
        // Steal!
        carrier.hasBall = false;
        carrier.stunnedUntil = t + 500;
        ball.owner = f;
        f.hasBall = true;
        ball.lastTouch = f.team;
        if (f.team === 'home') { this.stats.tackles++; this.showHint('Tackle won! Ball is yours.', 1400); }
        this.sound.bounce();
        return;
      }
    }
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.vy += 520 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0 && pt.y < 620);
  }

  updatePenalties(dt) {
    const pen = this.pen;
    const input = this.input;
    this.sound.ensure();
    if (pen.stage === 'aim') {
      if (input.mouse.clicked) this.resolvePenaltyKick();
    } else if (pen.stage === 'save-aim') {
      const cy = PITCH.height / 2;
      pen.keeperY = clamp(input.mouse.y, cy - PITCH.goalHalfWidth + 6, cy + PITCH.goalHalfWidth - 6);
      pen.keeperX = PITCH.left + 46;
      pen.timer -= dt;
      if (pen.timer <= 0) this.resolvePenaltySave();
      if (input.mouse.clicked) { pen.keeperDive = 1; }
    } else if (pen.stage === 'flying' || pen.stage === 'save-flying') {
      pen.ballX += pen.ballVx * dt;
      pen.ballY += pen.ballVy * dt;
      if (pen.keeperDive) {
        pen.keeperY += (pen.keeperTarget - pen.keeperY) * 6 * dt;
      }
      pen.timer -= dt;
      if (pen.timer <= 0) this.advancePenalties();
    }
    if (pen.stage === 'done' && input.hit('Enter')) this.backToMenu();
  }

  updateSkills(dt) {
    const t = now();
    const sk = this.skills;
    sk.timeLeft -= dt;
    if (sk.timeLeft <= 0) {
      this.phase = 'fulltime';
      this.score = { home: Math.floor(sk.points / 100), away: 0 };
      this.stats = this.freshStats();
      this.stats.shotsHome = sk.hits;
      this.stats.topSkill = `${sk.hits} targets smashed · ${sk.points} pts`;
      this.sound.whistle(2);
      return;
    }
    // The challenge is a normal kickabout with one player and no opponents:
    // reuse the match update minus brains and goals, plus target hits.
    const input = this.input;
    const p = this.controlled;
    const ball = this.ball;
    if (p) {
      p.energy = Math.min(100, p.energy + 9 * dt);
      const mv = input.moveVector();
      if (mv.x !== 0 || mv.y !== 0) p.moveVector(mv.x, mv.y, dt);
      if (input.down('Shift')) this.doSprint();
      if (input.hit(' ')) this.doShoot();
      if (input.mouse.clicked) this.doShoot();
      if (input.hit('x')) this.doPass(false);
      p.updateDive(dt);
    }
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + Math.cos(o.facing) * 22;
      ball.y = o.y + Math.sin(o.facing) * 22;
      ball.vx = 0; ball.vy = 0; ball.z = 0;
    } else {
      ball.update(dt);
      // Targets: a fast ball crossing a ring scores.
      for (const tg of sk.targets) {
        if (!tg.hit && dist(ball.x, ball.y, tg.x, tg.y) < tg.r + 6) {
          tg.hit = true;
          sk.points += 100;
          sk.hits++;
          this.sound.target();
          this.render.shake(120, 3);
          this.spawnConfetti(tg.x, tg.y);
        }
      }
      // Loose ball pickup by the controlled player only.
      if (ball.isGrounded() && Math.hypot(ball.vx, ball.vy) < 320) {
        if (dist(p.x, p.y, ball.x, ball.y) < p.radius + 9) { ball.owner = p; p.hasBall = true; }
      }
    }
    // Respawn hit targets elsewhere after a beat.
    sk.targetTimer -= dt;
    if (sk.targetTimer <= 0) {
      let replaced = false;
      for (const tg of sk.targets) {
        if (tg.hit) {
          tg.x = PITCH.left + 90 + Math.random() * (PITCH.right - PITCH.left - 180);
          tg.y = PITCH.top + 70 + Math.random() * (PITCH.bottom - PITCH.top - 140);
          tg.hit = false;
          replaced = true;
        }
      }
      if (replaced) sk.targetTimer = 0.8;
    }
    // Teammates idle in formation; keep them out of the way.
    for (const mate of this.homePlayers) {
      if (mate !== p) {
        const idx = this.homePlayers.indexOf(mate);
        const a = this.homeBrain.anchorFor(mate, idx);
        mate.moveToward(a.x, a.y, dt, 0.5);
      }
    }
    this.updateParticles(dt);
    void t;
  }

  // ---- render ----

  renderFrame() {
    const r = this.render;
    const ball = this.ball;
    if (this.phase === 'menu') {
      r.clear();
      r.drawTitleScreen(CLUBS[this.clubIdx], this.modeIdx ?? 0, this.lengthIdx);
      return;
    }
    if (this.phase === 'penalties') { this.renderPenalties(); return; }
    if (this.phase === 'fulltime') {
      r.clear();
      r.drawPitch();
      const stats = { ...this.stats, topSkill: this.topSkillName() };
      let cupStage = null;
      if (this.mode === 'cup') {
        if (this.cupResult === 'champion') cupStage = 'CHAMPIONS! You lift the Volta Cup!';
        else if (this.cupResult === 'semi-win') cupStage = 'Semi-final won — the final is next. Press ENTER.';
        else if (this.cupResult === 'tiebreak-win') cupStage = 'Level after extra time — you advance on shots!';
        else if (this.cupResult === 'tiebreak-loss') cupStage = 'Level after extra time — rivals advance on shots.';
        else if (this.cupResult === 'loss') cupStage = 'Knocked out of the Volta Cup.';
      }
      if (this.mode === 'skills') cupStage = `Skills Challenge — ${this.skills.points} points, ${this.skills.hits} targets smashed`;
      if (this.mode === 'golden') cupStage = 'Golden Goal — first goal wins';
      r.drawResultScreen(this.homeClub, this.awayClub, this.score.home, this.score.away, stats, cupStage);
      return;
    }
    // Playing, goal pause, skills challenge: the pitch and the players.
    r.clear();
    r.drawPitch();
    if (this.phase === 'skills' && this.skills) {
      for (const tg of this.skills.targets) {
        if (!tg.hit) r.drawTargetRing(tg.x, tg.y, tg.r, '+100');
      }
    }
    const all = [...this.homePlayers, ...this.awayPlayers]
      .slice()
      .sort((a, b) => a.y - b.y);
    for (const p of all) {
      r.drawPlayer(p, p === this.controlled, p.hasBall);
    }
    r.drawBall(ball);
    // Confetti over everything.
    const ctx = r.ctx;
    for (const pt of this.particles) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, 5, 5);
    }
    // Mouse aim crosshair while playing.
    if (this.phase === 'playing' || this.phase === 'skills') {
      const m = this.input.mouse;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(m.x - 14, m.y); ctx.lineTo(m.x - 6, m.y);
      ctx.moveTo(m.x + 6, m.y); ctx.lineTo(m.x + 14, m.y);
      ctx.moveTo(m.x, m.y - 14); ctx.lineTo(m.x, m.y - 6);
      ctx.moveTo(m.x, m.y + 6); ctx.lineTo(m.x, m.y + 14);
      ctx.stroke();
    }
    // Scoreboard + clock.
    const clockText = this.mode === 'golden'
      ? `↑ ${fmtClock(this.elapsed)}`
      : this.extraTime ? `ET ${fmtClock(this.clock)}` : fmtClock(this.clock);
    const extra = this.mode === 'cup'
      ? (this.cup && this.cup.stage === 'semi' ? 'CUP SF' : 'CUP F')
      : this.mode === 'skills' ? `PTS ${this.skills ? this.skills.points : 0}` : null;
    r.drawScoreboard(this.homeClub, this.awayClub, this.score.home, this.score.away, clockText, extra);
    r.drawEnergy(this.controlled ? this.controlled.energy : 100, 'STAMINA');
    if (this.phase === 'goal') {
      const scorer = this.goalScorer === 'home' ? this.homeClub : this.awayClub;
      r.drawBanner('GOAL!', `${scorer.name} score — ${this.score.home} : ${this.score.away}`, scorer.color);
    }
    if (this.phase === 'skills' && this.skills) {
      r.drawHint(`Skills Challenge — ${Math.ceil(this.skills.timeLeft)}s left · ${this.skills.points} pts · ${this.skills.hits} targets`);
    } else if (now() < this.hintUntil) {
      r.drawHint(this.hint);
    }
  }

  renderPenalties() {
    const r = this.render;
    const pen = this.pen;
    r.clear();
    r.drawPitch();
    const ctx = r.ctx;
    const cy = PITCH.height / 2;
    // Ball and shooter/keeper by stage.
    if (pen.stage === 'aim' || pen.stage === 'flying') {
      // Shooting at the right goal.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(pen.ballX, pen.ballY, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8491d';
      ctx.beginPath(); ctx.arc(pen.keeperX, pen.keeperY, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('GK', pen.keeperX, pen.keeperY + 0.5);
      if (pen.stage === 'aim') {
        // Aim marker follows the mouse inside the goal mouth.
        const aimY = clamp(this.input.mouse.y, cy - PITCH.goalHalfWidth + 8, cy + PITCH.goalHalfWidth - 8);
        ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(PITCH.right - 10, aimY, 12, 0, Math.PI * 2); ctx.stroke();
      }
    } else {
      // Saving at the left goal.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(pen.ballX, pen.ballY, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f6fed';
      ctx.beginPath(); ctx.arc(pen.keeperX, pen.keeperY, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('YOU', pen.keeperX, pen.keeperY + 0.5);
      ctx.fillStyle = '#e8491d';
      ctx.beginPath(); ctx.arc(pen.shooterX, pen.shooterY, 13, 0, Math.PI * 2); ctx.fill();
    }
    r.drawPenaltiesScreen(pen);
  }

  topSkillName() {
    const entries = Object.entries(this.stats.skillCounts || {});
    if (entries.length === 0) return this.stats.topSkill || null;
    entries.sort((a, b) => b[1] - a[1]);
    return `${entries[0][0]} ×${entries[0][1]}`;
  }

  // ---- screenshot scenes: deterministic, no input needed ----

  setupShotScene(name) {
    this.shotScene = name;
    this.homeClub = CLUBS[0];
    this.awayClub = CLUBS[6]; // Velvet Vipers
    this.homePlayers = buildTeam('home', this.homeClub);
    this.awayPlayers = buildTeam('away', this.awayClub);
    this.homeBrain = new TeamBrain('home', this.homePlayers, this.ball, () => this.awayPlayers);
    this.awayBrain = new TeamBrain('away', this.awayPlayers, this.ball, () => this.homePlayers);
    if (name === 'start') {
      this.phase = 'menu';
      this.modeIdx = 0;
      this.clubIdx = 0;
      this.lengthIdx = 1;
      return;
    }
    if (name === 'end') {
      this.phase = 'fulltime';
      this.mode = 'quick';
      this.score = { home: 3, away: 1 };
      this.clock = 0;
      this.stats = { shotsHome: 14, shotsAway: 9, tackles: 7, passes: 31, saves: 4, skillCounts: { 'Curve Shot': 3, 'Sprint Burst': 5, 'Slide Tackle': 4 } };
      return;
    }
    // 'play' and 'goal': a match in progress, ball near the right box.
    this.phase = name === 'goal' ? 'goal' : 'playing';
    this.mode = 'quick';
    this.score = name === 'goal' ? { home: 2, away: 1 } : { home: 1, away: 0 };
    this.clock = 47;
    this.elapsed = 43;
    const place = (p, x, y, facing) => { p.x = x; p.y = y; p.facing = facing; p.vx = 0; p.vy = 0; };
    place(this.homePlayers[0], 70, 300, 0);
    place(this.homePlayers[1], 300, 170, 0.3);
    place(this.homePlayers[2], 310, 440, -0.3);
    place(this.homePlayers[3], 520, 300, 0);
    place(this.homePlayers[4], 700, 260, 0.2);
    place(this.awayPlayers[0], 890, 300, Math.PI);
    place(this.awayPlayers[1], 640, 180, Math.PI);
    place(this.awayPlayers[2], 660, 430, Math.PI);
    place(this.awayPlayers[3], 560, 380, Math.PI);
    place(this.awayPlayers[4], 480, 210, Math.PI);
    this.controlled = this.homePlayers[4];
    if (name === 'goal') {
      this.goalScorer = 'home';
      this.goalTimer = 2.0;
      this.ball.reset(PITCH.right + 8, PITCH.height / 2 - 10);
      this.spawnConfetti(PITCH.right - 40, PITCH.height / 2);
    } else {
      this.ball.reset(716, 282);
      this.ball.owner = this.homePlayers[4];
      this.homePlayers[4].hasBall = true;
      this.input.mouse.x = 900;
      this.input.mouse.y = 250;
    }
    this.showHint('WASD move · mouse aims · CLICK or SPACE shoot · X pass · T through pass');
    this.hintUntil = now() + 60000;
  }

  // ---- main loop ----

  frame(timestamp) {
    const dt = Math.min(0.05, this.last ? (timestamp - this.last) / 1000 : 0.016);
    this.last = timestamp;
    if (!this.shotScene) this.update(dt);
    this.renderFrame();
    this.input.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  run() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      this.setupShotScene(shot);
      this.renderFrame(); // deterministic first frame for the screenshot
    }
    requestAnimationFrame((t) => this.frame(t));
  }
}

// Boot.
const canvas = $('game');
const game = new Game(canvas);
window.__volta = game; // handy for a quick console smoke test
game.run();
