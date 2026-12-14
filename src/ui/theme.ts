/**
 * Babysitkinder.com design system: premium, calm and trustworthy.
 * Evergreen for the main actions, warm cream background, white cards,
 * subtle gold accents. Elegant serif headings, clean Inter text.
 */
export const colors = {
  // surfaces
  bg: '#f7f3ec',          // warm cream page
  panel: '#ffffff',       // cards
  panelAlt: '#fbf8f3',    // quiet inner areas of a card
  text: '#1b2621',
  muted: '#66706a',
  faint: '#8d958f',
  line: '#e8e1d5',
  lineStrong: '#d9d0c1',
  // evergreen (main)
  primary: '#25594a',
  primaryDeep: '#1a4337',
  primarySoft: '#e6efea',
  primaryInk: '#163a2f',
  // clay (second action color, used sparingly)
  accent: '#9a6347',
  accentDeep: '#7b4c35',
  accentSoft: '#f4e9e1',
  // gold (accents and "waiting" states)
  honey: '#c4a05a',
  honeyDeep: '#a5843f',
  honeySoft: '#f7f0df',
  honeyInk: '#5b4513',
  gold: '#c4a05a',
  goldSoft: '#f7f0df',
  // hero band
  deep: '#1d4639',
  deepDeep: '#14342a',
  sky: '#e8efe9',
  night: '#1d4639',
  night2: '#25594a',
  lamp: '#c4a05a',
  lampInk: '#5b4513',
  lampSoft: '#f7f0df',
  // status
  ok: '#2b6a4e',
  okSoft: '#e3f0e8',
  bad: '#a63d2f',
  badSoft: '#f8e5e1',
  info: '#36597a',
  infoSoft: '#e6eef5',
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

/** Type scale (font sizes and line heights), readable on small phones. */
export const type = {
  hero: { fontSize: 38, lineHeight: 44 },
  title: { fontSize: 32, lineHeight: 38 },
  h1: { fontSize: 28, lineHeight: 34 },
  h2: { fontSize: 19, lineHeight: 26 },
  h3: { fontSize: 16, lineHeight: 22 },
  body: { fontSize: 16, lineHeight: 24 },
  small: { fontSize: 14, lineHeight: 20 },
  tiny: { fontSize: 12, lineHeight: 16 },
};

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const maxWidth = 600;

/** Soft shadows (work on phones and the website). */
export const shadow = {
  card: '0px 1px 2px rgba(27, 38, 33, 0.04), 0px 6px 20px rgba(27, 38, 33, 0.06)',
  raised: '0px 2px 4px rgba(27, 38, 33, 0.06), 0px 12px 32px rgba(27, 38, 33, 0.10)',
  button: '0px 1px 2px rgba(22, 58, 47, 0.18), 0px 4px 12px rgba(22, 58, 47, 0.16)',
};
