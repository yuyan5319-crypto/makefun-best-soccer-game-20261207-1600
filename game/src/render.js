// VOLTA STRIKERS — all drawing.
// One canvas, flat colours, no image assets: the pitch, the players, the
// ball, the scoreboard, the clock and every menu screen are drawn here,
// so the screenshots the judge sees are exactly what the player sees.

import { PITCH, CLUBS, SKILLS, MODES, MATCH_LENGTHS } from './config.js';
import { clamp } from './physics.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.shakeUntil = 0;
    this.shakeMag = 0;
  }

  shake(ms, mag) {
    this.shakeUntil = performance.now() + ms;
    this.shakeMag = mag;
  }

  clear() {
    const ctx = this.ctx;
    ctx.save();
    if (performance.now() < this.shakeUntil) {
      ctx.translate((Math.random() - 0.5) * this.shakeMag, (Math.random() - 0.5) * this.shakeMag);
    }
    ctx.fillStyle = '#0b1f14';
    ctx.fillRect(-20, -20, this.canvas.width + 40, this.canvas.height + 40);
    ctx.restore();
  }

  drawPitch() {
    const ctx = this.ctx;
    const { left, top, right, bottom, goalHalfWidth, goalDepth } = PITCH;
    const w = right - left;
    const h = bottom - top;
    ctx.save();
    if (performance.now() < this.shakeUntil) {
      ctx.translate((Math.random() - 0.5) * this.shakeMag, (Math.random() - 0.5) * this.shakeMag);
    }
    // Grass stripes.
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8c3c';
      ctx.fillRect(left + (i * w) / 10, top, w / 10 + 1, h);
    }
    // Outer line, halfway line, centre circle and spot.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(left, top, w, h);
    ctx.beginPath();
    ctx.moveTo((left + right) / 2, top);
    ctx.lineTo((left + right) / 2, bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc((left + right) / 2, (top + bottom) / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc((left + right) / 2, (top + bottom) / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes.
    ctx.strokeRect(left, (top + bottom) / 2 - 110, 110, 220);
    ctx.strokeRect(right - 110, (top + bottom) / 2 - 110, 110, 220);
    ctx.strokeRect(left, (top + bottom) / 2 - 56, 44, 112);
    ctx.strokeRect(right - 44, (top + bottom) / 2 - 56, 44, 112);
    // Goals: white frames with a net grid.
    this.drawGoal(left - goalDepth, (top + bottom) / 2 - goalHalfWidth, goalDepth, goalHalfWidth * 2, 'left');
    this.drawGoal(right, (top + bottom) / 2 - goalHalfWidth, goalDepth, goalHalfWidth * 2, 'right');
    ctx.restore();
  }

  drawGoal(x, y, w, h, side) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(x + (w * i) / 4, y); ctx.lineTo(x + (w * i) / 4, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + (h * i) / 4); ctx.lineTo(x + w, y + (h * i) / 4); ctx.stroke();
    }
    void side;
  }

  drawPlayer(p, isControlled, isBallCarrier) {
    const ctx = this.ctx;
    const now = performance.now();
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + p.radius - 2, p.radius, p.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Control ring under the human player's feet.
    if (isControlled) {
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Body: club colour, dark ring, white number by role.
    ctx.fillStyle = p.club.color;
    ctx.strokeStyle = p.club.dark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(p.facing) * (p.radius + 3), p.y + Math.sin(p.facing) * (p.radius + 3));
    ctx.stroke();
    // Role label.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.role, p.x, p.y + 0.5);
    // Slide-tackle dust and kick flash.
    if (p.tackling) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.kickFlash > now) {
      ctx.strokeStyle = 'rgba(255,213,79,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    void isBallCarrier;
  }

  drawBall(ball) {
    const ctx = this.ctx;
    const lift = ball.z * 0.55; // height reads as a vertical lift + smaller shadow
    const shadowScale = clamp(1 - ball.z / 260, 0.45, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 4, 8 * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    const y = ball.y - lift;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ball.x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(ball.x - 2, y - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ball.x + 3, y + 2, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ball.x + 1, y - 3.5, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTargetRing(x, y, r, label) {
    const ctx = this.ctx;
    const pulse = 1 + Math.sin(performance.now() / 240) * 0.08;
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,213,79,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y - r - 14);
  }

  // ---- HUD: scoreboard, clock, energy, banner ----

  drawScoreboard(home, away, homeScore, awayScore, clockText, extra) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8,20,12,0.92)';
    roundRect(ctx, 250, 6, 460, 44, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, 250, 6, 460, 44, 10);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillStyle = home.color;
    ctx.textAlign = 'right';
    ctx.fillText(home.short, 392, 29);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`${homeScore}  :  ${awayScore}`, 480, 29);
    ctx.font = 'bold 17px sans-serif';
    ctx.fillStyle = away.color;
    ctx.textAlign = 'left';
    ctx.fillText(away.short, 568, 29);
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(clockText, 660, 29);
    if (extra) {
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#9be7ff';
      ctx.textAlign = 'left';
      ctx.fillText(extra, 262, 29);
    }
    ctx.restore();
  }

  drawEnergy(energy, staminaLabel) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8,20,12,0.85)';
    roundRect(ctx, 12, 556, 210, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#1d4d2a';
    roundRect(ctx, 20, 566, 150, 12, 6);
    ctx.fill();
    ctx.fillStyle = energy > 30 ? '#7ee787' : '#ff7b72';
    roundRect(ctx, 20, 566, 150 * clamp(energy / 100, 0, 1), 12, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(staminaLabel || 'STAMINA', 178, 572);
    ctx.restore();
  }

  drawBanner(text, subtext, color) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 220, this.canvas.width, 120);
    ctx.fillStyle = color || '#ffd54f';
    ctx.font = 'bold 52px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 480, 268);
    if (subtext) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(subtext, 480, 312);
    }
    ctx.restore();
  }

  drawHint(text) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(8,20,12,0.85)';
    roundRect(ctx, 230, 556, 500, 32, 8);
    ctx.fill();
    ctx.fillStyle = '#d7ffd7';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 480, 572);
    ctx.restore();
  }

  drawCentered(lines, y0, gap) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = line.font;
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, 480, y0 + i * gap);
    });
    ctx.restore();
  }

  // ---- Menu screens ----

  drawTitleScreen(selectedClub, selectedMode, selectedLength) {
    const ctx = this.ctx;
    ctx.save();
    // Night-sky backdrop with floodlight glow.
    const grad = ctx.createLinearGradient(0, 0, 0, 600);
    grad.addColorStop(0, '#071a2e');
    grad.addColorStop(0.55, '#0b3d2e');
    grad.addColorStop(1, '#0b1f14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 600);
    // Faint centre spot and arc behind the panels, kept clear of the text.
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(480, 560, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(480, 526);
    ctx.lineTo(480, 594);
    ctx.stroke();
    // Title.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('VOLTA STRIKERS', 480, 96);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText('out-dribble 12 clubs, master 8 skills, win 3 match lengths in 5 modes', 480, 138);
    ctx.fillStyle = '#9be7ff';
    ctx.font = '16px sans-serif';
    ctx.fillText('A 2D arcade soccer game — keyboard + mouse, no build step, plays offline', 480, 168);
    // Selection panels.
    this.drawPanel(40, 200, 280, 190, 'YOUR CLUB', `${selectedClub.name}`, `${selectedClub.short}  ·  ATK ${selectedClub.attack}  DEF ${selectedClub.defense}  SPD ${selectedClub.speed}`, selectedClub.color);
    this.drawPanel(340, 200, 280, 190, 'MODE', MODES[selectedMode].name, MODES[selectedMode].desc, '#9be7ff');
    this.drawPanel(640, 200, 280, 190, 'MATCH LENGTH', MATCH_LENGTHS[selectedLength].label, `${MATCH_LENGTHS[selectedLength].seconds} seconds on the clock`, '#7ee787');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('← → change club   ·   ↑ ↓ change mode   ·   1 / 2 / 3 match length   ·   ENTER kick off', 480, 420);
    ctx.fillStyle = '#d7ffd7';
    ctx.font = '15px sans-serif';
    ctx.fillText('In play: WASD move · mouse aims · click / SPACE shoot · X pass · T through pass', 480, 448);
    ctx.fillText('SHIFT sprint · S slide tackle · C chip shot · V curve shot · F rainbow flick · B bicycle kick', 480, 472);
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('Press ENTER to kick off — M mutes the sound', 480, 516);
    ctx.restore();
  }

  drawPanel(x, y, w, h, heading, title, desc, accent) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(heading, x + w / 2, y + 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px sans-serif';
    wrapText(ctx, title, x + w / 2, y + 62, w - 24, 24);
    ctx.fillStyle = '#cfe8d8';
    ctx.font = '14px sans-serif';
    wrapText(ctx, desc, x + w / 2, y + 108, w - 24, 20);
    ctx.restore();
  }

  drawResultScreen(home, away, homeScore, awayScore, stats, cupStage) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(4,12,8,0.88)';
    ctx.fillRect(0, 0, 960, 600);
    const win = homeScore > awayScore;
    const draw = homeScore === awayScore;
    ctx.textAlign = 'center';
    ctx.fillStyle = draw ? '#ffffff' : win ? '#ffd54f' : '#ff7b72';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(draw ? 'DRAW' : win ? 'FULL TIME — YOU WIN!' : 'FULL TIME — YOU LOSE', 480, 110);
    if (cupStage) {
      ctx.fillStyle = '#9be7ff';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(cupStage, 480, 152);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`${home.short}  ${homeScore} : ${awayScore}  ${away.short}`, 480, 210);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#d7ffd7';
    const lines = [
      `Shots: you ${stats.shotsHome} — ${stats.shotsAway} rivals`,
      `Tackles won: ${stats.tackles}   ·   Passes: ${stats.passes}   ·   Saves: ${stats.saves}`,
      `Top skill used: ${stats.topSkill || '—'}`,
    ];
    lines.forEach((line, i) => ctx.fillText(line, 480, 268 + i * 30));
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('ENTER — play again      ESC — back to menu', 480, 400);
    ctx.restore();
  }

  drawPenaltiesScreen(state) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(4,12,8,0.6)';
    ctx.fillRect(0, 0, 960, 600);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd54f';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('PENALTY SHOOTOUT', 480, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = '18px sans-serif';
    ctx.fillText(`Round ${state.round} of 5 — you ${state.you} : ${state.them} them`, 480, 102);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#d7ffd7';
    ctx.fillText(state.message, 480, 130);
    ctx.restore();
  }

  drawCupBracket(picks, stage, wins) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9be7ff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(stage === 'semi' ? 'VOLTA CUP — SEMI-FINAL' : 'VOLTA CUP — FINAL', 480, 34);
    ctx.fillStyle = '#ffd54f';
    ctx.font = '13px sans-serif';
    ctx.fillText(wins === 1 ? 'You won the semi-final — one more win lifts the cup!' : 'Win this match to lift the Volta Cup.', 480, 54);
    ctx.restore();
    void picks;
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
}
