declare module "svg-path-bounds" {
  /** Returns [x1, y1, x2, y2] — tight geometric bounds of SVG path data. */
  export default function pathBounds(path: string | string[]): [number, number, number, number];
}
