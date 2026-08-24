declare module "upng-js" {
  export interface UPNGFrame {
    rect?: unknown;
    delay: number;
    dispose?: number;
    blend?: number;
    data?: unknown;
  }
  export interface UPNGImage {
    width: number;
    height: number;
    depth: number;
    ctype: number;
    data?: unknown;
    frames: UPNGFrame[];
    tabs: {
      acTL?: { num_frames: number; num_plays: number };
      [key: string]: unknown;
    };
  }
  export function decode(buffer: ArrayBuffer): UPNGImage;
  export function toRGBA8(img: UPNGImage): ArrayBuffer[];
  export function encode(
    images: ArrayBuffer[] | ArrayBuffer,
    width: number,
    height: number,
    ctype?: number,
    delays?: number[],
    numPlays?: number
  ): ArrayBuffer;
}
