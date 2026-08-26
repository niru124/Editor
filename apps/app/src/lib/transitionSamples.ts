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
];
