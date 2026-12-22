// Procedural light field. Coordinates inside the core are in units of its radius.
export function animate(canvas, welcome) {
  const c = canvas.getContext('2d', { alpha: true });
  const { sin, cos, PI, abs, pow } = Math,
    tau = 2 * PI;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let seed = 528,
    level = 0,
    energy = 0,
    last = 0,
    pause = reduced.matches,
    force = true,
    hue = 0;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dust = Array.from({ length: 1350 }, () => [rand(), rand(), rand(), rand()]);
  function stops(g, colors) {
    colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
    return g;
  }
  function glow(x, y, r, color) {
    c.fillStyle = stops(c.createRadialGradient(x, y, 0, x, y, r), [color, 'transparent']);
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function circle(x, y, r, col) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  const palettes = [
    ['#ee86cf', '#ff9ce4', '#ca8dff', '#947bff', '#72bfff', '#7ef9ff'],
    ['#fc9a4c', '#ffd391', '#ff797e', '#eb5096', '#f38de8', '#fea6aa'],
    ['#a78fff', '#718dfc', '#76d3ff', '#39bce7', '#42fad0', '#99fdb7'],
  ];
  let scheduled = false;
  function schedule() {
    if (scheduled || document.hidden) return;
    scheduled = true;
    requestAnimationFrame(paint);
  }
  function refresh() {
    force = true;
    schedule();
  }
  function paint(ms) {
    scheduled = false;
    if (document.hidden) return;
    if (!pause && !welcome.hidden) schedule();
    if (!force && (pause || ms - last < 32)) return;
    force = false;
    last = ms;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const d = Math.min(1.7, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    if (welcome.hidden) return;
    const space = h - welcome.offsetHeight,
      x = w / 2,
      y = Math.max(26, space * 0.51);
    const t = pause ? 0.8 : ms * 0.00038;
    level += (energy - level) * 0.15;
    const r =
      Math.min(226, w * 0.3, Math.max(14, space * 0.356)) * (1 + 0.012 * sin(t * 2.1) + level * 0.08);
    const colors = palettes[hue];
    c.globalCompositeOperation = 'lighter';
    const gradient = stops(c.createLinearGradient(x - w * 0.5, 0, x + w * 0.5, 0), [
      'transparent',
      colors[0],
      colors[2],
      colors[3],
      colors[4],
      colors[5],
      'transparent',
    ]);
    for (const [u, v, b, a] of dust.slice(0, Math.floor(w * 0.65))) {
      c.globalAlpha =
        (0.09 + 0.65 * b * b) * (0.75 + 0.25 * sin(t * 3 + a * 22)) * Math.min(1, v * 7, (1 - v) * 5);
      const sx = u * w,
        sy = v * space * 1.23;
      circle(sx, sy, 0.3 + b * b * 0.95, a > 0.6 ? '#ebe6ff' : colors[a > 0.28 ? 2 : 4]);
      if (b > 0.965) glow(sx, sy, 5, colors[3] + '5a');
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(x, y);
    c.scale(r, r);
    glow(-0.46, 0.02, 2.05, colors[2] + '2c');
    glow(0.56, 0.02, 2.1, colors[4] + '25');
    glow(0, 0, 1.54, colors[3] + '40');
    c.restore();
    // Long interleaving filaments behind the sphere
    c.strokeStyle = gradient;
    for (let band = 0; band < 3; band++) {
      for (let j = 0; j < 33; j++) {
        const q = j / 32;
        c.beginPath();
        for (let px = 0; px <= w + 6; px += 6) {
          const u = ((px - x) / w) * 2,
            v = abs(u);
          const offset =
            sin(u * 5.7 + t * 0.63 + band * 2 + q * 1.65) * 0.2 +
            sin(u * 9.5 - q + t * 0.47 + band) * 0.085 +
            (q - 0.5) * 0.27 * cos(u * 5 + t * 0.4 + band);
          const py = y + r * (0.015 + v * 0.12 + offset * (0.8 + level));
          if (px) c.lineTo(px, py);
          else c.moveTo(px, py);
        }
        c.globalAlpha = 0.035 + 0.16 * pow(q, 5);
        c.lineWidth = j === 32 ? 1.1 : 0.58;
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.save();
    c.translate(x, y);
    c.scale(r, r);
    const spectrum = stops(c.createLinearGradient(-0.94, 0.23, 0.93, -0.23), colors);
    // Fine circular instrument marks
    c.lineWidth = 0.004;
    c.strokeStyle = spectrum;
    for (let i = 0; i < 144; i++) {
      const a = t * 0.04 + (i * tau) / 144,
        beat = pause ? 0 : level * (0.5 + 0.5 * sin(12 * a - 9 * t)) ** 2,
        rad = (i % 12 ? 1.23 : 1.25) + 0.13 * beat;
      c.beginPath();
      c.moveTo(1.214 * cos(a), 1.214 * sin(a));
      c.lineTo(rad * cos(a), rad * sin(a));
      c.globalAlpha = i % 12 ? 0.27 + 0.58 * beat : 0.68;
      c.stroke();
    }
    c.globalAlpha = 0.18;
    c.beginPath();
    c.arc(0, 0, 1.166, 0, tau);
    c.stroke();
    c.globalAlpha = 1;
    for (let k = 0; k < 4; k++) {
      const a = t * 0.17 + k * PI * 0.5 + 0.46;
      glow(1.166 * cos(a), 1.166 * sin(a), 0.085, colors[k + 1] + '85');
      circle(1.166 * cos(a), 1.166 * sin(a), 0.012, '#faf5ff');
    }
    c.globalCompositeOperation = 'source-over';
    circle(0, 0, 0.975, '#0e0d22');
    c.globalCompositeOperation = 'lighter';
    glow(-0.56, 0.36, 0.85, colors[1] + '42');
    glow(0.63, -0.26, 0.83, colors[4] + '56');
    glow(0, -0.56, 0.84, colors[3] + '55');
    c.strokeStyle = spectrum;
    // Twisted, nested loops on a sphere, with back-facing curves dimmed.
    for (let k = 0; k < 4; k++) {
      const phase = t * (k % 2 ? -0.62 : 0.57) + k * 1.69;
      for (let j = 0; j <= 48; j++) {
        const q = j / 48,
          lobe = sin(q * PI),
          bend = 0.42 * sin(phase) + q * 1.32 + k * 1.44;
        const cb = cos(bend),
          sb = sin(bend);
        c.beginPath();
        for (let i = 0; i <= 160; i++) {
          const a = (i * tau) / 160;
          const rad = 0.93 + 0.065 * sin(a * 3 + phase + q * 2.7) + 0.025 * sin(a * 5 - t + q * 4);
          const xx = rad * cos(a);
          const yy =
            rad * sin(a) * (0.86 - 0.66 * lobe) +
            0.225 * lobe * sin(a * 2 + phase + q * 3) +
            0.08 * sin(a * 3 - t * 0.9 + q);
          const px = xx * cb - yy * sb,
            py = xx * sb + yy * cb;
          if (i) c.lineTo(px, py);
          else c.moveTo(px, py);
        }
        c.lineWidth = (0.66 + level * 0.6) / r;
        c.globalAlpha = 0.062 + 0.225 * pow(1 - lobe, 3) + 0.11 * pow(lobe, 12);
        c.stroke();
      }
    }
    // A finer shell of independently moving luminous points
    for (let i = 0; i < dust.length; i++) {
      const [u, v, b, f] = dust[i],
        a = t * (0.2 + f * 0.1) + u * tau;
      const rad =
        0.81 + 0.19 * pow(v, 0.4) + 0.05 * sin(4 * a + 2 * v + t) + 0.035 * cos(a * 5 - t + f);
      const sx = rad * cos(a),
        sy = rad * sin(a);
      c.globalAlpha = 0.25 + 0.61 * b;
      circle(sx, sy, (0.24 + b * b * 0.73) / r, colors[sx < 0 ? (sy < 0 ? 2 : 1) : sy > 0 ? 3 : 5]);
    }
    c.globalAlpha = 0.9;
    for (let k = 0; k < 3; k++) {
      const a = t * 0.42 + (k * tau) / 3,
        px = 0.91 * cos(a),
        py = 0.91 * sin(a);
      glow(px, py, 0.25, colors[1 + 2 * k] + '72');
      glow(px, py, 0.066, '#eceaffaf');
    }
    c.restore();
    c.globalAlpha = 1;
  }
  const observer = new ResizeObserver(refresh);
  observer.observe(canvas);
  observer.observe(welcome);
  document.addEventListener('visibilitychange', refresh);
  schedule();
  return {
    energy(v) {
      energy = Math.min(1, v);
    },
    refresh,
    motion(v) {
      pause = !v;
      refresh();
    },
    get motionOn() {
      return !pause;
    },
    color(n) {
      hue = n;
      refresh();
    },
    get palette() {
      return hue;
    },
  };
}
