/**
 * Ready-to-tweak sample code for custom transitions (Transitions panel →
 * Custom (code) → Samples). Every apply() is a pure function of
 * t.progress so scrubbing/export stay deterministic.
 *
 * The scene contract: t.left = outgoing full-frame canvas, t.right =
 * incoming full-frame canvas, t.ctx = cleared stage canvas to composite
 * onto, plus t.progress (eased 0→1), t.width/t.height, t.direction and
 * t.params (clip-level params, if the user set any).
 */

export interface TransitionSample {
  id: string;
  name: string;
  code: string;
}

export const TRANSITION_SAMPLES: TransitionSample[] = [
  {
    id: "glow-wipe",
    name: "Glow wipe (basics)",
    code: `// Beginner: a directional wipe with a soft glowing edge.
// t.direction is "from-left" | "from-right" | "from-top" | "from-bottom".
vedit.registerTransition({
  id: "my-glow-wipe",
  name: "My Glow Wipe",
  category: "wipe",          // basic | dissolve | motion | wipe | iris | shape | custom
  durationFrames: 24,        // default length @30fps (0.8s)
  hasDirection: true,
  directions: ["from-left", "from-right"],
  apply(t) {
    const p = t.progress;
    const x = p * t.width * (t.direction === "from-right" ? -1 : 1);
    // Incoming clip slides in…
    t.ctx.drawImage(t.right, x, 0);
    // …outgoing clip slides out ahead of it.
    t.ctx.drawImage(t.left, x + (t.direction === "from-right" ? -t.width : t.width), 0);
    // Glowing edge at the seam.
    const edge = 90;
    const g = t.ctx.createLinearGradient(x - edge, 0, x + edge, 0);
    g.addColorStop(0, "rgba(137,180,250,0)");
    g.addColorStop(0.5, "rgba(180,200,255,0.9)");
    g.addColorStop(1, "rgba(137,180,250,0)");
    t.ctx.save();
    t.ctx.globalCompositeOperation = "lighter";
    t.ctx.fillStyle = g;
    t.ctx.fillRect(x - edge, 0, edge * 2, t.height);
    t.ctx.restore();
  },
});`,
  },
  {
    id: "feather-iris",
    name: "Feathered circle reveal",
    code: `// Iris reveal with a soft feathered rim — no pixel loops needed:
// draw the incoming frame, then mask the outgoing one with a radial
// gradient that has a transparent center.
vedit.registerTransition({
  id: "my-feather-iris",
  name: "My Feather Iris",
  category: "iris",
  durationFrames: 30,
  apply(t) {
    const p = t.progress;
    t.ctx.drawImage(t.right, 0, 0);
    const maxR = Math.hypot(t.width, t.height) * 0.6;
    const r = p * maxR;
    const feather = t.width * 0.08;
    t.ctx.save();
    const g = t.ctx.createRadialGradient(
      t.width / 2, t.height / 2, Math.max(0, r - feather),
      t.width / 2, t.height / 2, r + feather
    );
    g.addColorStop(0, "rgba(0,0,0,0)");        // inside the circle: incoming shows
    g.addColorStop(1, "rgba(0,0,0,1)");        // outside: outgoing covers it
    t.ctx.fillStyle = g;
    t.ctx.fillRect(0, 0, t.width, t.height);
    t.ctx.restore();
  },
});`,
  },
  {
    id: "soft-blinds",
    name: "Soft blinds",
    code: `// Venetian-blind slats that grow at staggered speeds — loop + rect math.
vedit.registerTransition({
  id: "my-soft-blinds",
  name: "My Soft Blinds",
  category: "wipe",
  durationFrames: 30,
  apply(t) {
    const p = t.progress;
    t.ctx.drawImage(t.right, 0, 0);
    const slats = 8;
    const h = t.height / slats;
    for (let i = 0; i < slats; i++) {
      // Alternate slats lead/lag so the pattern feels woven.
      const local = Math.min(1, Math.max(0, (p - (i % 2) * 0.15) / 0.85));
      const sh = h * (1 - local);
      if (sh <= 0) continue;
      t.ctx.save();
      t.ctx.globalAlpha = 0.94;
      t.ctx.drawImage(t.left, 0, i * h, t.width, h, 0, i * h, t.width, sh);
      t.ctx.restore();
    }
  },
});`,
  },
  {
    id: "punch-zoom",
    name: "Zoom stack (multi-draw)",
    code: `// Zoom blur built from stacked draws — cheap motion blur without pixels.
vedit.registerTransition({
  id: "my-punch-zoom",
  name: "My Punch Zoom",
  category: "custom",
  durationFrames: 18,
  apply(t) {
    const p = t.progress;
    const ease = 1 - Math.pow(1 - p, 3);
    // Outgoing frame scales up and fades.
    t.ctx.save();
    t.ctx.globalAlpha = 1 - p;
    const s1 = 1 + 0.25 * p;
    t.ctx.translate(t.width / 2, t.height / 2);
    t.ctx.scale(s1, s1);
    t.ctx.translate(-t.width / 2, -t.height / 2);
    t.ctx.drawImage(t.left, 0, 0);
    t.ctx.restore();
    // Incoming frame slams in from 1.6x with 6 ghost copies for a blur tail.
    const s2 = 1.6 - 0.6 * ease;
    for (let i = 0; i < 6; i++) {
      const si = s2 - (s2 - 1) * (i / 6);
      t.ctx.save();
      t.ctx.globalAlpha = (i === 0 ? 1 : 0.16);
      t.ctx.globalCompositeOperation = i === 0 ? "source-over" : "lighter";
      t.ctx.translate(t.width / 2, t.height / 2);
      t.ctx.scale(si, si);
      t.ctx.translate(-t.width / 2, -t.height / 2);
      t.ctx.drawImage(t.right, 0, 0);
      t.ctx.restore();
    }
  },
});`,
  },
  {
    id: "rgb-pulse",
    name: "RGB pulse split",
    code: `// Channel separation: draw each color channel of the incoming frame at an
// offset using multiply-tinted copies, recombined additively.
vedit.registerTransition({
  id: "my-rgb-pulse",
  name: "My RGB Pulse",
  category: "custom",
  durationFrames: 20,
  apply(t) {
    const p = t.progress;
    const env = Math.sin(p * Math.PI);            // peaks mid-transition
    const off = env * t.width * 0.03;
    const slide = (1 - p) * t.width;
    t.ctx.drawImage(t.left, 0, 0);
    const channels = [
      ["#ff0000", off],
      ["#00ff00", 0],
      ["#0000ff", -off],
    ];
    t.ctx.save();
    t.ctx.globalCompositeOperation = "lighter";
    for (const [color, dx] of channels) {
      const tmp = document.createElement("canvas");
      tmp.width = t.width;
      tmp.height = t.height;
      const tc = tmp.getContext("2d");
      tc.drawImage(t.right, slide + dx, 0);
      tc.globalCompositeOperation = "multiply";
      tc.fillStyle = color;
      tc.fillRect(0, 0, t.width, t.height);
      tc.globalCompositeOperation = "destination-in";
      tc.drawImage(t.right, slide + dx, 0);
      t.ctx.drawImage(tmp, 0, 0);
    }
    t.ctx.restore();
  },
});`,
  },
  {
    id: "dip-flash",
    name: "Dip with flash + params",
    code: `// Dip-to-white with a flash and film scratches — also shows reading
// t.params (per-clip overrides set via .vproj / future UI).
vedit.registerTransition({
  id: "my-dip-flash",
  name: "My Dip Flash",
  category: "dissolve",
  durationFrames: 26,
  apply(t) {
    const p = t.progress;
    const flash = Number(t.params.flash ?? 1);   // custom param with fallback
    const hold = Math.sin(p * Math.PI);          // 0→1→0 envelope
    if (p < 0.5) t.ctx.drawImage(t.left, 0, 0);
    else t.ctx.drawImage(t.right, 0, 0);
    // White flash at the midpoint.
    t.ctx.save();
    t.ctx.globalAlpha = Math.min(1, hold * flash);
    t.ctx.fillStyle = "#fff8ec";
    t.ctx.fillRect(0, 0, t.width, t.height);
    t.ctx.restore();
    // A few deterministic vertical scratches while the flash is bright.
    t.ctx.save();
    t.ctx.globalAlpha = hold * 0.25;
    t.ctx.strokeStyle = "#ffffff";
    t.ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const x = ((i * 397) % 1000) / 1000 * t.width;
      t.ctx.beginPath();
      t.ctx.moveTo(x, 0);
      t.ctx.lineTo(x + 6, t.height);
      t.ctx.stroke();
    }
    t.ctx.restore();
  },
});`,
  },
  {
    id: "rising-fire",
    name: "Rising fire (pixel pass)",
    code: `// Advanced: real rising flames via a low-res pixel pass.
// 1) draw both scenes into small scratch canvases, 2) per pixel compute a
// flickering flame front with turbulence, 3) map heat through a fire color
// ramp, 4) upscale smoothly + additive bloom. Deterministic in progress.
vedit.registerTransition({
  id: "my-rising-fire",
  name: "My Rising Fire",
  category: "custom",
  durationFrames: 36,
  apply(t) {
    const S = 4;                                   // pixelation scale
    const w = Math.ceil(t.width / S), h = Math.ceil(t.height / S);
    const grab = (src) => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(src, 0, 0, w, h);
      return x.getImageData(0, 0, w, h).data;
    };
    const L = grab(t.left), R = grab(t.right);
    const out = document.createElement("canvas");
    out.width = w; out.height = h;
    const oc = out.getContext("2d");
    const img = oc.createImageData(w, h);
    const d = img.data;
    const noise = (x, y) => {                     // cheap deterministic hash noise
      const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    const flameH = h * 0.55;                      // flame band height (low-res px)
    const front = h + flameH - (h + flameH * 2) * t.progress;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const dist = y - (front - flameH);        // 0 at tip → flameH at base
        let r, g, b;
        if (dist >= flameH) { r = R[i]; g = R[i+1]; b = R[i+2]; }         // revealed
        else if (dist < 0) { r = L[i]; g = L[i+1]; b = L[i+2]; }          // untouched
        else {
          const turb = noise(x * 2.3 - t.progress * 13, y * 2.6 - t.progress * 41);
          const lick = 0.45 + 0.55 * noise(x * 1.35 + t.progress * 19, 7);
          const dn = Math.min(1, (dist / (flameH * lick)) * (0.62 + 0.76 * turb) - (turb - 0.5) * 0.4);
          const heat = Math.pow(Math.min(1, Math.max(0, dn)), 1.15);      // hot at base
          // fire ramp: smoke → red → orange → yellow → white
          const stops = [[0,30,6,4,0],[0.18,120,26,8,0.45],[0.42,228,88,14,0.85],[0.68,255,158,28,0.95],[0.88,255,226,118,1],[1,255,255,226,1]];
          let k = 1; while (k > 0 && heat < stops[k][0]) k--;
          const a0 = stops[k], a1 = stops[Math.min(stops.length - 1, k + 1)];
          const f = (heat - a0[0]) / Math.max(1e-6, a1[0] - a0[0]);
          const fa = a0[4] + (a1[4] - a0[4]) * f;
          const dim = 1 - 0.35 * dn;
          r = L[i] * dim * (1 - fa) + (a0[1] + (a1[1] - a0[1]) * f) * fa;
          g = L[i+1] * dim * (1 - fa) + (a0[2] + (a1[2] - a0[2]) * f) * fa;
          b = L[i+2] * dim * (1 - fa) + (a0[3] + (a1[3] - a0[3]) * f) * fa;
        }
        d[i] = r; d[i+1] = g; d[i+2] = b; d[i+3] = 255;
      }
    }
    oc.putImageData(img, 0, 0);
    t.ctx.imageSmoothingEnabled = true;
    t.ctx.drawImage(out, 0, 0, t.width, t.height);
    // Additive bloom makes the fire glow.
    t.ctx.save();
    t.ctx.filter = "blur(6px)";
    t.ctx.globalCompositeOperation = "lighter";
    t.ctx.globalAlpha = 0.38;
    t.ctx.drawImage(out, 0, 0, t.width, t.height);
    t.ctx.restore();
  },
});`,
  },
];
