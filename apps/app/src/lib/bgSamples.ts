/**
 * Ready-to-tweak sample code for custom backgrounds (Backgrounds panel →
 * Custom (code) → Samples). All draws are pure functions of `t` so
 * scrubbing/export stay deterministic.
 */

export interface BgSample {
  id: string;
  name: string;
  code: string;
}

export const BG_SAMPLES: BgSample[] = [
  {
    id: "waves",
    name: "Layered waves",
    code: `vedit.registerBackground({
  id: "my-waves",
  name: "My Waves",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#11111b";
    ctx.fillRect(0, 0, w, h);
    const cols = ["#94e2d5", "#89b4fa", "#cba6f7", "#f5c2e7"];
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        ctx.lineTo(x, h * 0.55 + Math.sin(x / 220 + t * 2 + i * 1.3) * (50 + i * 22));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
});`,
  },
  {
    id: "synthwave",
    name: "Synthwave grid",
    code: `vedit.registerBackground({
  id: "synthwave",
  name: "Synthwave Grid",
  draw(ctx, w, h, t) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1a1030");
    g.addColorStop(1, "#0b0b14");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h * 0.42, h * 0.32);
    sun.addColorStop(0, "#f9e2af");
    sun.addColorStop(1, "rgba(243,139,168,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h * 0.75);
    ctx.strokeStyle = "rgba(203,166,247,0.7)";
    ctx.lineWidth = 2;
    const hz = h * 0.62;
    const off = (t * 0.35) % 1;
    for (let i = 0; i < 14; i++) {
      const p = ((i + off) / 14) ** 2.2;
      const y = hz + p * (h - hz);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + i * 44, hz);
      ctx.lineTo(w / 2 + i * w * 0.14, h);
      ctx.stroke();
    }
  },
});`,
  },
  {
    id: "confetti",
    name: "Confetti fall",
    code: `vedit.registerBackground({
  id: "confetti",
  name: "Confetti",
  draw(ctx, w, h, t) {
    const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    ctx.fillStyle = "#11111b";
    ctx.fillRect(0, 0, w, h);
    const colors = ["#f38ba8", "#fab387", "#f9e2af", "#a6e3a1", "#89b4fa", "#cba6f7"];
    for (let i = 0; i < 90; i++) {
      const speed = 0.25 + rnd(i) * 0.4;
      const y = ((t * speed + rnd(i + 1)) % 1) * (h + 60) - 30;
      const x = rnd(i + 2) * w + Math.sin(t * 2 + i) * 24;
      const s = 6 + rnd(i + 3) * 10;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * (1 + rnd(i + 4) * 3) + rnd(i) * 6);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      ctx.restore();
    }
  },
});`,
  },
  {
    id: "code-rain",
    name: "Code rain",
    code: `vedit.registerBackground({
  id: "code-rain",
  name: "Code Rain",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#0b0b14";
    ctx.fillRect(0, 0, w, h);
    ctx.font = "20px monospace";
    const cols = Math.floor(w / 26);
    for (let i = 0; i < cols; i++) {
      const seed = Math.floor(i * 97.13);
      const speed = 0.5 + ((seed % 7) / 7) * 0.8;
      const head = ((t * speed * h + (seed % h)) % (h + 60)) - 30;
      for (let k = 0; k < 8; k++) {
        const y = head - k * 24;
        if (y < -20 || y > h + 20) continue;
        ctx.fillStyle = k === 0 ? "#a6e3a1" : "rgba(166,227,161," + (0.5 - k * 0.06) + ")";
        const ch = String.fromCharCode(48 + ((seed + k * 7 + Math.floor(t * 3)) % 74));
        ctx.fillText(ch, i * 26 + 4, y);
      }
    }
  },
});`,
  },
  {
    id: "lava",
    name: "Lava lamp",
    code: `vedit.registerBackground({
  id: "lava",
  name: "Lava Lamp",
  draw(ctx, w, h, t) {
    const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    ctx.fillStyle = "#181825";
    ctx.fillRect(0, 0, w, h);
    const cols = ["243,139,168", "203,166,247", "137,180,250", "148,226,213"];
    for (let i = 0; i < 8; i++) {
      const r = (0.14 + rnd(i * 3) * 0.12) * h;
      const x = w * (0.5 + 0.38 * Math.sin(t * 0.5 + i * 1.7));
      const y = h * (0.5 + 0.36 * Math.cos(t * 0.4 + i * 2.3));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(" + cols[i % 4] + ",0.8)");
      g.addColorStop(1, "rgba(" + cols[i % 4] + ",0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  },
});`,
  },
  {
    id: "equalizer",
    name: "Equalizer bars",
    code: `vedit.registerBackground({
  id: "equalizer",
  name: "Equalizer",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#0b0b14";
    ctx.fillRect(0, 0, w, h);
    const bars = 28;
    const bw = w / bars;
    for (let i = 0; i < bars; i++) {
      const v = 0.25 + 0.75 * Math.abs(Math.sin(t * (1.1 + (i % 5) * 0.23) + i * 1.7));
      const bh = v * h * 0.82;
      ctx.fillStyle = "hsl(" + (200 + (i / bars) * 120) + " 70% 60%)";
      ctx.fillRect(i * bw + 2, h - bh, bw - 4, bh);
    }
  },
});`,
  },
  {
    id: "spotlight",
    name: "Moving spotlight",
    code: `vedit.registerBackground({
  id: "spotlight",
  name: "Spotlight",
  draw(ctx, w, h, t) {
    ctx.fillStyle = "#0b0b14";
    ctx.fillRect(0, 0, w, h);
    const x = w / 2 + Math.sin(t * 0.9) * w * 0.3;
    const y = h / 2 + Math.cos(t * 0.7) * h * 0.22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(w, h) * 0.45);
    g.addColorStop(0, "rgba(249,226,175,0.85)");
    g.addColorStop(1, "rgba(249,226,175,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  },
});`,
  },
];
