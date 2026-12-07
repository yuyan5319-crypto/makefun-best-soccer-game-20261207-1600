// VOLTA STRIKERS — game configuration.
// Every number the title and README promise lives here as real data:
// 12 clubs, 8 skills, 3 match lengths, 5 modes.

export const PITCH = {
  width: 960,
  height: 600,
  // Playable field inside the canvas margins.
  left: 40,
  top: 64,
  right: 920,
  bottom: 536,
  goalHalfWidth: 62, // goal mouth half-height
  goalDepth: 16,
};

export const MATCH_LENGTHS = [
  { id: 'blitz', label: 'Blitz', seconds: 60 },
  { id: 'classic', label: 'Classic', seconds: 90 },
  { id: 'marathon', label: 'Marathon', seconds: 120 },
];

// 12 original clubs. attack/defense/speed are 0-99 ratings that shape AI
// shot power, tackle reach and sprint speed. All names are invented.
export const CLUBS = [
  { id: 'ember', name: 'Ember City FC', short: 'EMB', color: '#e8491d', dark: '#8f2a0e', attack: 88, defense: 82, speed: 86 },
  { id: 'neon', name: 'Neon Harbor United', short: 'NEO', color: '#00d1c1', dark: '#007a70', attack: 85, defense: 84, speed: 88 },
  { id: 'solar', name: 'Solar Flare Rovers', short: 'SOL', color: '#f5b301', dark: '#9a7000', attack: 90, defense: 78, speed: 84 },
  { id: 'owls', name: 'Midnight Owls', short: 'OWL', color: '#7b61ff', dark: '#463399', attack: 82, defense: 88, speed: 80 },
  { id: 'copper', name: 'Copper Canyon FC', short: 'COP', color: '#b87333', dark: '#6e4218', attack: 80, defense: 85, speed: 78 },
  { id: 'thunder', name: 'Thunder Bay Athletic', short: 'THU', color: '#2f6fed', dark: '#173f8f', attack: 86, defense: 86, speed: 82 },
  { id: 'vipers', name: 'Velvet Vipers', short: 'VIP', color: '#c2185b', dark: '#6e0d33', attack: 89, defense: 80, speed: 90 },
  { id: 'ironwood', name: 'Ironwood Town', short: 'IRN', color: '#5d8a4a', dark: '#33511f', attack: 78, defense: 90, speed: 76 },
  { id: 'coral', name: 'Coral Coast FC', short: 'COR', color: '#ff7f50', dark: '#a34a24', attack: 84, defense: 81, speed: 87 },
  { id: 'aurora', name: 'Aurora Peaks', short: 'AUR', color: '#4dd0e1', dark: '#1d7d8c', attack: 83, defense: 87, speed: 83 },
  { id: 'jade', name: 'Jade Dragon SC', short: 'JAD', color: '#2e9e5b', dark: '#155c30', attack: 87, defense: 83, speed: 85 },
  { id: 'storm', name: 'Stormlight City', short: 'STO', color: '#ffd54f', dark: '#a8840a', attack: 91, defense: 79, speed: 89 },
];

// 8 skills. Each one is a real mechanic in main.js / ai.js, with a key,
// a cooldown and an energy cost. The menu screen lists all eight.
export const SKILLS = [
  { id: 'sprint', name: 'Sprint Burst', key: 'SHIFT', desc: '1.6x speed for 1s', cooldown: 2.5, energy: 10 },
  { id: 'tackle', name: 'Slide Tackle', key: 'S', desc: 'Lunge in and steal the ball', cooldown: 2.0, energy: 12 },
  { id: 'chip', name: 'Chip Shot', key: 'C + shoot', desc: 'Lobbed shot over the keeper', cooldown: 1.5, energy: 14 },
  { id: 'curve', name: 'Curve Shot', key: 'V + shoot', desc: 'Shot bends around defenders', cooldown: 1.5, energy: 14 },
  { id: 'flick', name: 'Rainbow Flick', key: 'F', desc: 'Flick the ball over a marker', cooldown: 3.0, energy: 16 },
  { id: 'through', name: 'Through Pass', key: 'T', desc: 'Lead pass into space ahead', cooldown: 1.2, energy: 8 },
  { id: 'bicycle', name: 'Bicycle Kick', key: 'B', desc: 'Overhead strike on a high ball', cooldown: 3.5, energy: 18 },
  { id: 'dive', name: 'Keeper Dive', key: 'auto / G', desc: 'Keeper lunges at fast shots', cooldown: 1.0, energy: 0 },
];

// 5 modes. Each one is a real match flow in main.js.
export const MODES = [
  { id: 'quick', name: 'Quick Match', desc: 'One match, your club vs a rival. Pick a length.' },
  { id: 'cup', name: 'Volta Cup', desc: '4-club knockout: semi-final, then the final.' },
  { id: 'penalties', name: 'Penalty Shootout', desc: '5 rounds each. Aim with the mouse, click to shoot.' },
  { id: 'skills', name: 'Skills Challenge', desc: '60 seconds: smash 6 target rings for points.' },
  { id: 'golden', name: 'Golden Goal', desc: 'No clock limit. First goal wins the match.' },
];

export const FORMATION = [
  // role, home x (0..1 across the pitch), y (0..1 down the pitch)
  { role: 'GK', x: 0.06, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.28 },
  { role: 'DF', x: 0.28, y: 0.72 },
  { role: 'MF', x: 0.52, y: 0.5 },
  { role: 'FW', x: 0.74, y: 0.5 },
];

export const PHYSICS = {
  playerRadius: 13,
  ballRadius: 7,
  playerSpeed: 235, // px per second at rating 80
  sprintMultiplier: 1.6,
  ballFriction: 0.4, // per second exponential damping factor
  ballMaxSpeed: 780,
  shootPower: 640,
  passPower: 420,
  tackleRange: 34,
  tackleLunge: 420,
  keeperSpeed: 260,
};
