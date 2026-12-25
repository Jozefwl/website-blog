// One canvas for everything that flies over the casino. The loop only runs while something is
// on screen, so an idle page costs nothing.
export const MAX_PIECES = 200;
const MAX_DENSITY = 2;
const GRAVITY = 620; // px/s²
const COLORS = ['#facc15', '#22c55e', '#4f7cff', '#ef4444', '#22d3ee', '#ffffff'];
// Pieces per corner cannon. The jackpot fires a second, inner pair shortly after.
const PER_CANNON = { small: 22, big: 60, jackpot: 75 };
const SECOND_ROUND = 25;
const SECOND_ROUND_MS = 450;

export function createEffects(canvas, { random = Math.random } = {}) {
  const ctx = canvas.getContext('2d');
  let pieces = [];
  let frame = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  const timers = new Set();

  function resize() {
    const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * density;
    canvas.height = height * density;
    ctx.setTransform(density, 0, 0, density, 0, 0);
  }

  function drawNote(p) {
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.flutter)));
    ctx.fillStyle = '#7fbf8a';
    ctx.fillRect(-24, -13, 48, 26);
    ctx.fillStyle = '#e4f3e2';
    ctx.fillRect(-21, -10, 42, 20);
    ctx.fillStyle = '#2f7d46';
    ctx.font = '700 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('€', 0, 5);
  }

  function drawCoin(p) {
    ctx.scale(Math.max(0.12, Math.abs(Math.cos(p.flutter))), 1);
    ctx.fillStyle = '#f5c542';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a8740f';
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('€', 0, 4);
  }

  function drawRibbon(p) {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 8; i += 1) ctx.lineTo(Math.sin(i * 0.9 + p.flutter) * 4, i * 3.5 - 14);
    ctx.stroke();
  }

  function drawPaper(p) {
    ctx.scale(1, Math.cos(p.flutter));
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
  }

  const DRAW = { note: drawNote, coin: drawCoin, ribbon: drawRibbon, paper: drawPaper };

  // Notes just sink. Confetti is shot up, then air slows it down (paper a lot, coins hardly).
  function move(p, dt) {
    p.flutter += p.flutterSpeed * dt;
    p.angle += p.spin * dt;
    if (p.kind === 'note') {
      p.x += Math.sin(p.flutter) * 60 * dt;
    } else {
      const frames = dt * 60;
      const light = p.kind !== 'coin';
      p.vy += GRAVITY * dt;
      p.vx *= (light ? (p.vy > 0 ? 0.955 : 0.99) : 0.999) ** frames;
      if (light && p.vy > 150) p.vy *= 0.95 ** frames;
      p.x += p.vx * dt + (light ? Math.sin(p.flutter * 0.6) * 54 * dt : 0);
    }
    p.y += p.vy * dt;
  }

  function step(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, width, height);
    pieces = pieces.filter((p) => p.y < height + 40 || p.vy < 0);
    for (const p of pieces) {
      move(p, dt);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      DRAW[p.kind](p);
      ctx.restore();
    }
    if (pieces.length > 0) {
      frame = requestAnimationFrame(step);
    } else {
      frame = 0;
      ctx.clearRect(0, 0, width, height);
    }
  }

  function add(list) {
    if (!ctx) return;
    pieces.push(...list.slice(0, MAX_PIECES - pieces.length));
    if (frame === 0 && pieces.length > 0) {
      resize();
      last = performance.now();
      frame = requestAnimationFrame(step);
    }
  }

  // Shoots pieces up from the bottom edge at `x`; `lean` -1..1 tilts the cannon left or right.
  function cannon(x, lean, count, coins) {
    const power = Math.sqrt(window.innerHeight * 2 * GRAVITY); // the fastest ones reach the top
    return Array.from({ length: count }, () => {
      const angle = ((-90 + lean * (12 + random() * 34)) * Math.PI) / 180;
      const speed = power * (0.5 + random() * 0.6);
      const kind = coins && random() < 0.6 ? 'coin' : random() < 0.18 ? 'ribbon' : 'paper';
      return {
        kind,
        x,
        y: window.innerHeight + 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angle: random() * Math.PI * 2,
        spin: (random() - 0.5) * 9,
        flutter: random() * Math.PI * 2,
        flutterSpeed: 5 + random() * 9,
        w: 6 + random() * 5,
        h: 10 + random() * 7,
        color: COLORS[Math.floor(random() * COLORS.length)],
      };
    });
  }

  const onResize = () => frame !== 0 && resize();
  window.addEventListener('resize', onResize);

  return {
    // Banknotes from the top of the screen, for every tap of the blood contract.
    notes(count) {
      add(
        Array.from({ length: count }, () => ({
          kind: 'note',
          x: random() * window.innerWidth,
          y: -20 - random() * 80,
          vy: 260 + random() * 220,
          angle: (random() - 0.5) * 1.2,
          spin: (random() - 0.5) * 2,
          flutter: random() * Math.PI * 2,
          flutterSpeed: 3 + random() * 4,
        })),
      );
    },
    // Confetti from both bottom corners: 'small', 'big' or 'jackpot' (with gold coins).
    win(size) {
      const right = window.innerWidth;
      const jackpot = size === 'jackpot';
      add([...cannon(0, 1, PER_CANNON[size], jackpot), ...cannon(right, -1, PER_CANNON[size], jackpot)]);
      if (!jackpot) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        add([...cannon(right * 0.25, 0.2, SECOND_ROUND, true), ...cannon(right * 0.75, -0.2, SECOND_ROUND, true)]);
      }, SECOND_ROUND_MS);
      timers.add(timer);
    },
    size: () => pieces.length,
    stop() {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      frame = 0;
      pieces = [];
      window.removeEventListener('resize', onResize);
    },
  };
}
