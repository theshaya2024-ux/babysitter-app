/**
 * Babysitter.com look: calm and natural, for grown-ups. Warm linen paper,
 * deep evergreen for the main actions, clay as the second color, soft gold for
 * "waiting" states. Classic serif titles, clean sans-serif text.
 */
export const colors = {
  bg: '#f6f2ea',
  panel: '#ffffff',
  text: '#1f2a24',
  muted: '#6a716a',
  line: '#e3ddd1',
  // main colors
  primary: '#2f5d4e',
  primaryDeep: '#234639',
  primarySoft: '#e4ede7',
  accent: '#9a6347',
  accentDeep: '#7b4c35',
  accentSoft: '#f3e7df',
  honey: '#c9a24a',
  honeyDeep: '#a9852f',
  honeySoft: '#f5eed9',
  honeyInk: '#5b4513',
  deep: '#1f3d33',
  deepDeep: '#162e26',
  sky: '#e8efe9',
  // status colors
  night: '#1f3d33',
  night2: '#2f5d4e',
  lamp: '#c9a24a',
  lampInk: '#5b4513',
  lampSoft: '#f5eed9',
  ok: '#2f6b4f',
  okSoft: '#e1efe6',
  bad: '#a63d2f',
  badSoft: '#f7e3df',
};

export const fonts = {
  display: 'DMSerifDisplay_400Regular',
  displayBold: 'DMSerifDisplay_400Regular',
  body: 'Inter_400Regular',
  semi: 'Inter_500Medium',
  bold: 'Inter_600SemiBold',
  heavy: 'Inter_700Bold',
};

/** Pick the Inter file that matches a weight, so bold text is really bold. */
export function bodyFont(weight?: string | number) {
  const w = Number(weight ?? 400);
  return w >= 800 ? fonts.heavy : w >= 700 ? fonts.bold : w >= 600 ? fonts.semi : fonts.body;
}

export const radius = { sm: 10, md: 12, lg: 16, xl: 22 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const maxWidth = 600;
