// Bundled festival Lottie animations (built by scripts/festival-lottie/generate.mjs; fireworks is the older crackers.json).
// Names must match backend/utils/festivalPresets.js FESTIVAL_ANIMATIONS. Each file is loaded only when it is first used.
/* eslint-disable @typescript-eslint/no-require-imports */
const LOADERS: Record<string, () => object> = {
  pongal_pot: () => require('@/assets/animations/festival/pongal_pot.json'),
  sun_rise: () => require('@/assets/animations/festival/sun_rise.json'),
  diya: () => require('@/assets/animations/festival/diya.json'),
  diya_row: () => require('@/assets/animations/festival/diya_row.json'),
  fireworks: () => require('@/assets/animations/crackers.json'),
  sparkles: () => require('@/assets/animations/festival/sparkles.json'),
  petals: () => require('@/assets/animations/festival/petals.json'),
  kolam: () => require('@/assets/animations/festival/kolam.json'),
  thoranam: () => require('@/assets/animations/festival/thoranam.json'),
  string_lights: () => require('@/assets/animations/festival/string_lights.json'),
  lanterns: () => require('@/assets/animations/festival/lanterns.json'),
  peacock_feather: () => require('@/assets/animations/festival/peacock_feather.json'),
  footprints: () => require('@/assets/animations/festival/footprints.json'),
  gift_box: () => require('@/assets/animations/festival/gift_box.json'),
  confetti: () => require('@/assets/animations/festival/confetti.json'),
  xmas_star: () => require('@/assets/animations/festival/xmas_star.json'),
  snow: () => require('@/assets/animations/festival/snow.json'),
  crescent: () => require('@/assets/animations/festival/crescent.json'),
  temple_bell: () => require('@/assets/animations/festival/temple_bell.json'),
  vel: () => require('@/assets/animations/festival/vel.json'),
  sale_tag: () => require('@/assets/animations/festival/sale_tag.json'),
  waves: () => require('@/assets/animations/festival/waves.json'),
  modak: () => require('@/assets/animations/festival/modak.json'),
};

export const FESTIVAL_ANIMATION_NAMES = Object.keys(LOADERS);

/** width / height of the wide animations (the rest are square) */
export const ANIMATION_ASPECT: Record<string, number> = {
  thoranam: 400 / 70,
  string_lights: 400 / 70,
  diya_row: 400 / 110,
  waves: 300 / 120,
  sparkles: 300 / 200,
};

/** the animation object, null for 'none'; a name this build does not know (newer server) falls back to sparkles */
export const getFestivalAnimation = (name?: string | null): object | null => {
  if (!name || name === 'none') return null;
  const load = LOADERS[name] || LOADERS.sparkles;
  return load();
};
