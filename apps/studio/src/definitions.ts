import type { RegisteredDefinition } from "@gen-stage/contract";
import { fieldWind } from "@gen-stage/field-wind";
import { fieldTurbulence } from "@gen-stage/field-turbulence";
import { fieldDensity } from "@gen-stage/field-density";
import { terrain } from "@gen-stage/bundle-terrain";
import { sun } from "@gen-stage/bundle-sun";
import { skyDesert, skyTemperate } from "@gen-stage/generator-sky";
import { skyAtmosphere } from "@gen-stage/generator-sky-atmosphere";
import { scatter } from "@gen-stage/generator-scatter";
import { grass, windSway } from "@gen-stage/generator-grass";
import { wildflowers } from "@gen-stage/generator-wildflowers";
import { rain } from "@gen-stage/generator-rain";
import { fireflies } from "@gen-stage/generator-fireflies";
import { fogBanks } from "@gen-stage/generator-fog-banks";
import { waterOcean } from "@gen-stage/generator-water-ocean";
import { rockFormations } from "@gen-stage/generator-rock-formations";
import { flockingBirds } from "@gen-stage/generator-flocking-birds";
import { tree } from "@gen-stage/generator-tree";
import { defaultMan } from "@gen-stage/generator-default-man";
import { orbitDots } from "@gen-stage/generator-orbit-dots";
import { sproutPatch } from "@gen-stage/generator-sprout-patch";
import { dither } from "@gen-stage/effect-dither";
import { datamosh } from "@gen-stage/effect-datamosh";
import { colorGrade } from "@gen-stage/effect-color-grade";
import { bloom } from "@gen-stage/effect-bloom";
import { orbitRig } from "@gen-stage/rig-orbit";
import { pathRig } from "@gen-stage/rig-path";
import { driftRig } from "@gen-stage/rig-drift";
import { threePointRig } from "@gen-stage/rig-three-point";
import { ambientHemiRig } from "@gen-stage/rig-ambient-hemi";
import { noiseModulator } from "@gen-stage/modulator-noise";
import { envelopeModulator } from "@gen-stage/modulator-envelope";
import { snowLayer } from "@gen-stage/layer-snow";
import { emissivePulseLayer } from "@gen-stage/layer-emissive-pulse";
import { colorTintLayer } from "@gen-stage/layer-color-tint";
import { sand } from "@gen-stage/simulation-sand";
import { lfoModulator } from "@gen-stage/runtime";
import { colorGain, feedbackTrail } from "./effects";

/**
 * The studio's static definition registry. Adding a definition package means
 * adding it to `apps/studio/package.json` and this one list.
 */
export const definitions: RegisteredDefinition[] = [
  fieldWind,
  fieldTurbulence,
  fieldDensity,
  terrain,
  sun,
  skyTemperate,
  skyDesert,
  skyAtmosphere,
  scatter,
  grass,
  windSway,
  snowLayer,
  emissivePulseLayer,
  colorTintLayer,
  wildflowers,
  rain,
  fireflies,
  fogBanks,
  waterOcean,
  rockFormations,
  flockingBirds,
  tree,
  defaultMan,
  orbitDots,
  sproutPatch,
  colorGain,
  feedbackTrail,
  dither,
  datamosh,
  colorGrade,
  bloom,
  lfoModulator,
  noiseModulator,
  envelopeModulator,
  orbitRig,
  pathRig,
  driftRig,
  threePointRig,
  ambientHemiRig,
  sand,
];

export const generatorDefinitions = definitions.filter((definition) =>
  "members" in definition
  || definition.role === "generator"
  || definition.role === "field"
  || definition.role === "simulation");
