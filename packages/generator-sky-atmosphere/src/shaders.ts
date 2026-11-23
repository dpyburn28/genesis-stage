export const skyAtmosphereVertexShader = `
varying vec3 vSkyDirection;
void main() {
  vSkyDirection = normalize(position);
  gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
}
`;

export const skyAtmosphereFragmentShader = `
precision highp float;
varying vec3 vSkyDirection;

uniform float u_time;
uniform float u_nightBlend;
uniform float u_gradientPower;
uniform float u_horizonOffset;
uniform float u_hazeStrength;
uniform float u_hazeHeight;
uniform float u_twilightStrength;
uniform vec3 u_zenithDayColor;
uniform vec3 u_horizonDayColor;
uniform vec3 u_groundDayColor;
uniform vec3 u_zenithNightColor;
uniform vec3 u_horizonNightColor;
uniform vec3 u_hazeColor;
uniform vec3 u_twilightColor;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform float u_sunIntensity;
uniform float u_sunSize;
uniform float u_sunBloom;
uniform vec3 u_sunHorizonTint;
uniform float u_moonVisible;
uniform vec3 u_moonDir;
uniform vec3 u_moonColor;
uniform float u_moonBrightness;
uniform float u_moonSize;
uniform float u_moonPhase;
uniform float u_starDensity;
uniform float u_starBrightness;
uniform float u_starSize;
uniform vec3 u_starColor;
uniform float u_starTwinkle;
uniform float u_starTwinkleSpeed;
uniform float u_starHorizonFade;
uniform float u_starSeed;
uniform float u_cloud1Strength;
uniform float u_cloud1Scale;
uniform float u_cloud1Coverage;
uniform float u_cloud1Softness;
uniform float u_cloud1Height;
uniform float u_cloud1Speed;
uniform vec3 u_cloud1Direction;
uniform vec3 u_cloud1Color;
uniform vec3 u_cloud1ShadowColor;
uniform vec3 u_cloud1Offset;
uniform float u_cloud2Strength;
uniform float u_cloud2Scale;
uniform float u_cloud2Coverage;
uniform float u_cloud2Softness;
uniform float u_cloud2Height;
uniform float u_cloud2Speed;
uniform vec3 u_cloud2Direction;
uniform vec3 u_cloud2Color;
uniform vec3 u_cloud2ShadowColor;
uniform vec3 u_cloud2Offset;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float cloudFbm(vec3 p) {
  float value = 0.0;
  float weight = 0.5;
  float total = 0.0;
  for (int octave = 0; octave < 4; octave++) {
    value += noise3(p) * weight;
    total += weight;
    p = vec3(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8, p.z) * 2.03 + 2.7;
    weight *= 0.5;
  }
  return value / total;
}

float cloudLayer(
  vec3 direction,
  float scale,
  float coverage,
  float softness,
  float height,
  float speed,
  vec3 driftDirection,
  vec3 offset
) {
  vec3 p = direction * scale * 4.0 + offset;
  p += driftDirection * u_time * speed * 1.8;
  float field = cloudFbm(p);
  float clouds = smoothstep(coverage, min(1.0, coverage + softness), field);
  float altitude = smoothstep(height - 0.24, min(1.0, height + 0.24), direction.y);
  return clouds * altitude;
}

vec3 angularDisc(vec3 direction, vec3 target, float radius, float bloom) {
  float angle = acos(clamp(dot(direction, normalize(target)), -1.0, 1.0));
  float disc = 1.0 - smoothstep(radius * 0.82, radius, angle);
  float glow = exp(-angle * 5.0 / max(bloom, 0.002)) * 0.55;
  return vec3(disc, glow, disc + glow);
}

float stars(vec3 direction) {
  vec3 grid = normalize(direction) * u_starDensity;
  vec3 cell = floor(grid);
  float result = 0.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 point = cell + vec3(float(x), float(y), float(z));
        float seed = hash13(point + u_starSeed * 0.00001);
        vec3 center = point + vec3(
          hash13(point + 17.2 + u_starSeed),
          hash13(point + 51.7 + u_starSeed),
          hash13(point + 83.1 + u_starSeed)
        );
        float exists = step(0.91, seed);
        float radius = mix(0.08, 0.46, u_starSize / 3.0) * (0.5 + seed);
        float pointLight = 1.0 - smoothstep(radius * 0.2, radius, length(grid - center));
        float twinkle = mix(1.0, 0.65 + 0.35 * sin(u_time * u_starTwinkleSpeed * 3.0 + seed * 42.0), u_starTwinkle);
        result += exists * pointLight * seed * twinkle;
      }
    }
  }
  return result;
}

vec3 moonDisc(vec3 direction) {
  float angle = acos(clamp(dot(direction, normalize(u_moonDir)), -1.0, 1.0));
  float disc = 1.0 - smoothstep(u_moonSize * 0.88, u_moonSize, angle);
  if (disc <= 0.0 || u_moonVisible < 0.5) return vec3(0.0);
  vec3 up = normalize(cross(u_moonDir, vec3(0.0, 1.0, 0.0)));
  float across = dot(direction - u_moonDir, up) / max(u_moonSize, 0.001);
  float terminator = mix(-0.98, 0.98, u_moonPhase);
  float lit = smoothstep(terminator - 0.06, terminator + 0.06, across);
  return u_moonColor * disc * mix(0.08, 1.0, lit) * u_moonBrightness;
}

void main() {
  vec3 direction = normalize(vSkyDirection);
  float horizon = direction.y + u_horizonOffset;
  float skyUp = clamp(horizon, 0.0, 1.0);
  float skyDown = clamp(-horizon, 0.0, 1.0);
  vec3 day = mix(u_horizonDayColor, u_zenithDayColor, pow(skyUp, max(u_gradientPower, 0.001)));
  day = mix(day, u_groundDayColor, pow(skyDown, 0.65));
  vec3 night = mix(u_horizonNightColor, u_zenithNightColor, pow(skyUp, max(u_gradientPower, 0.001)));
  float nightBlend = clamp(u_nightBlend, 0.0, 1.0);

  float sunAlignment = max(0.0, dot(direction, normalize(u_sunDir)));
  float horizonBand = exp(-abs(horizon) / max(u_hazeHeight, 0.001));
  float haze = pow(sunAlignment, 4.0) * horizonBand * u_hazeStrength;
  day = mix(day, mix(u_hazeColor, u_sunHorizonTint, sunAlignment), clamp(haze, 0.0, 0.95));
  day = mix(day, u_twilightColor, horizonBand * smoothstep(0.0, 0.45, nightBlend)
    * (1.0 - smoothstep(0.65, 1.0, nightBlend)) * u_twilightStrength);
  vec3 color = mix(day, night, nightBlend);

  vec3 sun = angularDisc(direction, u_sunDir, u_sunSize, u_sunBloom);
  float sunVisible = smoothstep(-0.08, 0.04, u_sunDir.y);
  color += (u_sunColor * sun.x + u_sunColor * sun.y * 0.45)
    * u_sunIntensity * sunVisible * (1.0 - nightBlend * 0.65);
  color += moonDisc(direction) * (0.55 + 0.45 * nightBlend);

  float cloud1 = cloudLayer(direction, u_cloud1Scale, u_cloud1Coverage, u_cloud1Softness,
    u_cloud1Height, u_cloud1Speed, u_cloud1Direction, u_cloud1Offset) * u_cloud1Strength;
  float cloud2 = 0.0;
  if (u_cloud2Strength > 0.001) {
    cloud2 = cloudLayer(direction, u_cloud2Scale, u_cloud2Coverage, u_cloud2Softness,
      u_cloud2Height, u_cloud2Speed, u_cloud2Direction, u_cloud2Offset) * u_cloud2Strength;
  }
  float totalCloud = clamp(cloud1 + cloud2 * (1.0 - cloud1), 0.0, 1.0);
  float cloudLight1 = 0.32 + 0.68 * max(0.0, dot(direction, normalize(u_sunDir)));
  vec3 cloudColor1 = mix(u_cloud1ShadowColor, u_cloud1Color, cloudLight1) * mix(1.0, 0.28, nightBlend);
  vec3 cloudColor2 = mix(u_cloud2ShadowColor, u_cloud2Color, cloudLight1) * mix(1.0, 0.22, nightBlend);
  color = mix(color, cloudColor1, cloud1 * 0.92);
  color = mix(color, cloudColor2, cloud2 * 0.88);

  float starHorizon = smoothstep(u_starHorizonFade, min(0.99, u_starHorizonFade + 0.3), direction.y);
  color += u_starColor * stars(direction) * u_starBrightness
    * nightBlend * starHorizon * (1.0 - totalCloud * 0.96);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
