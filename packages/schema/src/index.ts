import { z } from "zod";

export const SCHEMA_VERSION = 1 as const;

export const AnchorSchema = z.enum(["topLeft", "center"]);
export type Anchor = z.infer<typeof AnchorSchema>;

export const TransformSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  scale: z.number().positive().default(1),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
  anchor: AnchorSchema.default("center"),
  flipX: z.boolean().optional(),
  flipY: z.boolean().optional(),
});

export const DEFAULT_TRANSFORM: Transform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  anchor: "center",
};

export type Transform = z.infer<typeof TransformSchema>;

export const CropSchema = z.object({
  left: z.number().min(0).default(0),
  right: z.number().min(0).default(0),
  top: z.number().min(0).default(0),
  bottom: z.number().min(0).default(0),
});
export type Crop = z.infer<typeof CropSchema>;
export const DEFAULT_CROP: Crop = { left: 0, right: 0, top: 0, bottom: 0 };

export const KeyframeSchema = z.object({
  t: z.number().min(0),
  v: z.number(),
  easing: z.string().optional(),
});
export type Keyframe = z.infer<typeof KeyframeSchema>;

export const AnimationSchema = z.object({
  id: z.string(),
  plugin: z.string(),
  params: z.record(z.string(), z.unknown()).default({}),
  start: z.number().min(0).default(0),
  duration: z.number().positive(),
  easing: z.string().default("linear"),
});
export type Animation = z.infer<typeof AnimationSchema>;

export const TransitionSpecSchema = z.object({
  /** Registered transition presentation id (e.g. "fade", "clockWipe"). */
  presentation: z.string(),
  /** Seconds — plays over the first `duration` of the owning clip. */
  duration: z.number().positive().default(0.6),
  /** Directional variants: "from-left" | "from-right" | "from-top" | "from-bottom". */
  direction: z.string().optional(),
  easing: z.string().default("easeInOut"),
  params: z.record(z.string(), z.unknown()).default({}),
});
export type TransitionSpec = z.infer<typeof TransitionSpecSchema>;

export const CurveKeySchema = z.object({
  t: z.number().min(0).max(1),
  v: z.number(),
  easing: z.string().optional(),
});
export type CurveKey = z.infer<typeof CurveKeySchema>;

export const CurveSchema = z.object({
  keys: z.array(CurveKeySchema).min(1),
});
export type Curve = z.infer<typeof CurveSchema>;

export const CustomAnimSchema = z.object({
  id: z.string(),
  name: z.string(),
  duration: z.number().positive(),
  curves: z.record(z.string(), CurveSchema),
});
export type CustomAnim = z.infer<typeof CustomAnimSchema>;

const NUMERIC_TRANSFORM_PROPS = ["x", "y", "scale", "rotation", "opacity"] as const;

export const KeyframesMapSchema = z.record(
  z.string(),
  z.array(KeyframeSchema)
).superRefine((map, ctx) => {
  for (const [key, kfs] of Object.entries(map)) {
    const prop = normalizePropPath(key);
    if (!NUMERIC_TRANSFORM_PROPS.includes(prop as (typeof NUMERIC_TRANSFORM_PROPS)[number])) {
      ctx.addIssue({ code: "custom", message: `Keyframes target unknown transform prop "${key}"` });
    }
    for (let i = 1; i < kfs.length; i++) {
      if (kfs[i]!.t < kfs[i - 1]!.t) {
        ctx.addIssue({ code: "custom", message: `Keyframes for "${key}" are not sorted by t` });
        break;
      }
    }
  }
});

function normalizePropPath(key: string): string {
  return key.replace(/^transform\./, "");
}

export type KeyframesMap = z.infer<typeof KeyframesMapSchema>;

/** Per-clip color grade, applied as canvas `filter` around the element draw. */
export const GradeSchema = z.object({
  brightness: z.number().default(1),
  contrast: z.number().default(1),
  saturation: z.number().default(1),
  hueRotate: z.number().default(0),
});
export type Grade = z.infer<typeof GradeSchema>;

/** Canvas composite modes usable as a clip blend mode against the backdrop. */
export const BlendModeSchema = z.enum([
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
]);
export type BlendMode = z.infer<typeof BlendModeSchema>;

export const ClipSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  plugin: z.string(),
  start: z.number().min(0),
  duration: z.number().positive(),
  props: z.record(z.string(), z.unknown()).default({}),
  transform: TransformSchema.default(DEFAULT_TRANSFORM),
  crop: CropSchema.default(DEFAULT_CROP),
  animations: z.array(AnimationSchema).default([]),
  keyframes: KeyframesMapSchema.default({}),
  /**
   * Transition into this clip: over its first `duration` seconds the
   * outgoing neighbor on the same track blends away via the registered
   * presentation (freecut-style cut-centered model, attached to the
   * incoming clip).
   */
  transitionIn: TransitionSpecSchema.optional(),
  /** Group membership: clips sharing an id move/select/delete as one. */
  groupId: z.string().optional(),
  /** Static color grade (not keyframed); absent = ungraded. */
  grade: GradeSchema.optional(),
  /** Blend mode against everything drawn beneath this clip; absent = normal. */
  blendMode: BlendModeSchema.optional(),
});
export type Clip = z.infer<typeof ClipSchema>;
export type ClipInput = z.input<typeof ClipSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  clips: z.array(ClipSchema).default([]),
  /** Locked tracks reject edits (selectable, not movable/trimmable/deletable). */
  locked: z.boolean().optional(),
  /** Muted tracks are inaudible in preview and export. */
  muted: z.boolean().optional(),
  /** Hidden tracks render nothing (preview, hit-test, export). */
  hidden: z.boolean().optional(),
  /** When any track is soloed, only soloed tracks are audible. */
  solo: z.boolean().optional(),
});
export type Track = z.infer<typeof TrackSchema>;
export type TrackInput = z.input<typeof TrackSchema>;

/** Timeline marker: a labeled point at time `t` (seconds). */
export const MarkerSchema = z.object({
  id: z.string(),
  t: z.number().min(0),
  label: z.string().default(""),
  color: z.string().optional(),
});
export type Marker = z.infer<typeof MarkerSchema>;

export const AssetSchema = z.object({
  id: z.string(),
  type: z.enum(["image", "video", "audio"]),
  src: z.string().min(1),
  name: z.string().optional(),
  group: z.string().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  duration: z.number().positive().optional(),
  hash: z.string().optional(),
});
export type Asset = z.infer<typeof AssetSchema>;

export const ProjectMetaSchema = z.object({
  name: z.string().default("untitled"),
  fps: z.number().int().positive().max(120).default(30),
  width: z.number().int().positive().default(1920),
  height: z.number().int().positive().default(1080),
  background: z.string().default("#000000"),
});
export type ProjectMeta = z.infer<typeof ProjectMetaSchema>;

export const ProjectSchema = z.object({
  $schema: z.string().optional(),
  version: z.literal(SCHEMA_VERSION),
  meta: ProjectMetaSchema.default({
    name: "untitled",
    fps: 30,
    width: 1920,
    height: 1080,
    background: "#000000",
  }),
  mediaGroups: z.array(z.string()).default([]),
  customAnims: z.array(CustomAnimSchema).default([]),
  assets: z.array(AssetSchema).default([]),
  tracks: z.array(TrackSchema).default([]),
  markers: z.array(MarkerSchema).default([]),
});
export type Project = z.infer<typeof ProjectSchema>;
export type ProjectInput = z.input<typeof ProjectSchema>;

export class SchemaValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid project file:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
  }
}

export function parseProject(raw: unknown): Project {
  const result = ProjectSchema.safeParse(raw);
  if (!result.success) {
    throw new SchemaValidationError(
      result.error.issues.map((i) => `${i.path.join(".") || "<root>"}: ${i.message}`)
    );
  }
  return result.data;
}

export function migrate(raw: unknown): { ok: true; project: Project } | { ok: false; error: string } {
  const version = (raw as { version?: number } | null)?.version;
  if (version !== SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported project version: ${String(version)}` };
  }
  try {
    return { ok: true, project: parseProject(raw) };
  } catch (e) {
    if (e instanceof SchemaValidationError) return { ok: false, error: e.message };
    throw e;
  }
}

export { NUMERIC_TRANSFORM_PROPS };
