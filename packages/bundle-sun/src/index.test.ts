import { describe, expect, it } from "vitest";
import { sunDirection, type SunParams } from "./index";

describe("sun bundle", () => {
  it("maps azimuth and elevation into a unit direction", () => {
    const params: SunParams = {
      azimuth: 45,
      elevation: 35,
      distance: 800,
      intensity: 2,
      sunSize: 0.03,
      sunBloom: 0.4,
      meshRadius: 120,
      color: "#fff0c2",
      meshVisible: true,
      hideMeshBelowHorizon: true,
    };
    const direction = sunDirection(params);
    expect(direction.length()).toBeCloseTo(1);
    expect(direction.y).toBeGreaterThan(0);
  });

  it("places a low sun near the horizon", () => {
    const params: SunParams = {
      azimuth: 0,
      elevation: 0,
      distance: 800,
      intensity: 1,
      sunSize: 0.03,
      sunBloom: 0.4,
      meshRadius: 120,
      color: "#ffffff",
      meshVisible: true,
      hideMeshBelowHorizon: true,
    };
    const direction = sunDirection(params);
    expect(direction.y).toBeCloseTo(0);
  });
});
