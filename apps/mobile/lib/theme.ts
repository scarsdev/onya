export const palette = {
  canvas: "#F6F7F5",
  surface: "#FFFFFF",
  surfaceMuted: "#ECEDE9",
  brand: "#2455E6",
  brandDark: "#17181A",
  brandSoft: "#E8EDFF",
  accent: "#2455E6",
  accentPressed: "#173DB8",
  ink: "#17181A",
  muted: "#5F625F",
  subtle: "#656966",
  outline: "#DDDEDA",
  white: "#FFFFFF",
  danger: "#B42318",
  dangerSoft: "#FCE8E6",
  success: "#187653",
  successSoft: "#E6F4EE",
  warning: "#9A5B00",
  cobalt: "#2455E6",
  coral: "#2455E6",
  black: "#17181A",
} as const;

export const radius = {
  small: 10,
  medium: 16,
  large: 24,
  pill: 999,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36,
} as const;

export const type = {
  body: "Inter_400Regular",
  label: "Inter_600SemiBold",
  strong: "Inter_700Bold",
  display: "Inter_800ExtraBold",
} as const;

export const typeSize = {
  caption: 12,
  meta: 14,
  body: 16,
  subheading: 20,
  title: 24,
  heading: 32,
  display: 40,
} as const;

export const shadow = {
  card: {
    elevation: 2,
    shadowColor: "#17181A",
    shadowOffset: { height: 4, width: 0 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
} as const;
