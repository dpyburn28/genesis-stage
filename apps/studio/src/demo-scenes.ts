export const demoSceneFiles = {
  m5: "/composition.json",
  "dynamic-sky": "/dynamic-sky-composition.json",
  "night-sky": "/night-sky-composition.json",
  grass: "/grass-composition.json",
  wildflowers: "/wildflowers-composition.json",
  rain: "/rain-composition.json",
  fireflies: "/fireflies-composition.json",
  fog: "/fog-composition.json",
  water: "/water-composition.json",
  rocks: "/rocks-circle-composition.json",
  "rocks-desert": "/rocks-desert-composition.json",
  birds: "/birds-composition.json",
  desert: "/desert-composition.json",
  "desert-sand": "/desert-sand-composition.json",
  effects: "/effect-composition.json",
  "guide-trial": "/guide-trial-composition.json",
} as const;

export type DemoSceneId = keyof typeof demoSceneFiles;
