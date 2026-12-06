import type { GenerateServices } from "@gen-stage/contract";

/**
 * Controls for the default man. The model ships with this package, so the clip
 * and material names below are the model's real ones rather than a generic
 * "pick an asset" surface.
 */
export interface DefaultManParams {
  clip: string;
  clipSpeed: number;
  clipOffset: number;
  loop: boolean;
  height: number;
  bodyColor: string;
  bodyRoughness: number;
  bodyMetalness: number;
}

export interface DefaultManData {
  clip: string;
  clipSpeed: number;
  clipOffset: number;
  loop: boolean;
}

/**
 * Pure: turns parameters into playback selection. The model bytes are not read
 * here, so this runs in Node and is fully deterministic.
 */
export function generateDefaultManData(
  params: DefaultManParams,
  _seed: number,
  _services: GenerateServices,
): DefaultManData {
  return {
    clip: params.clip,
    clipSpeed: params.clipSpeed,
    clipOffset: params.clipOffset,
    loop: params.loop,
  };
}
