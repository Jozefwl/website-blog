// One canvas for everything that flies over the casino. The loop only runs while something is
// on screen, so an idle page costs nothing.
export const MAX_PIECES = 200;
const MAX_DENSITY = 2;

export function createEffects(canvas, { random = Math.random } = {}) {
  const ctx = canvas.getContext('2d');
  let pieces = [];
  let frame = 0;
  let last = 0;
  let width = 0;
  let height = 0;

  function resize() {
    const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * density;
    canvas.height = height * density;
    ctx.setTransform(density, 0, 0, density, 0, 0);
  }

  function drawNote(p) {
    ctx.fillStyle = '#7fbf8a';
    ctx.fillRect(-24, -13, 48, 26);
    ctx.fillStyle = '#e4f3e2';
    ctx.fillRect(-21, -10, 42, 20);
    ctx.fillStyle = '#2f7d46';
    ctx.font = '700 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, 0, 5);
  }

  function step(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, width, height);
    pieces = pieces.filter((p) => p.y < height + 40);
    for (const p of pieces) {
      p.y += p.vy * dt;
      p.flutter += p.flutterSpeed * dt;
      p.x += Math.sin(p.flutter) * 60 * dt;
      p.angle += p.spin * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.flutter)));
      drawNote(p);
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

  const onResize = () => frame !== 0 && resize();
  window.addEventListener('resize', onResize);

  return {
    // Banknotes from the top of the screen, for every tap of the blood contract.
    notes(count) {
      add(
        Array.from({ length: count }, () => ({
          x: random() * window.innerWidth,
          y: -20 - random() * 80,
          vy: 260 + random() * 220,
          angle: (random() - 0.5) * 1.2,
          spin: (random() - 0.5) * 2,
          flutter: random() * Math.PI * 2,
          flutterSpeed: 3 + random() * 4,
          label: '€',
        })),
      );
    },
    size: () => pieces.length,
    stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      pieces = [];
      window.removeEventListener('resize', onResize);
    },
  };
}
