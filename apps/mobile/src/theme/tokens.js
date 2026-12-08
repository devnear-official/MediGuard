// MediBox design tokens — single source for Tailwind classes and JS (charts, icons, navigation).
// Contrast: brand-700 / teal-700 / ink-900 on white and white on brand-700 all exceed WCAG AA (4.5:1).
const colors = {
  brand: {
    50: "#F1F5FD",
    100: "#E2EAFA",
    200: "#C3D4F4",
    300: "#93B1EA",
    400: "#5B86DB",
    500: "#2F63C9",
    600: "#1C4FB0",
    700: "#0F3D8C", // primary — deep healthcare blue
    800: "#0C3170",
    900: "#0A2654",
  },
  teal: {
    50: "#EFFBF8",
    100: "#D2F4EC",
    200: "#A6E8DA",
    400: "#2FC1A6",
    500: "#13A58C",
    600: "#0B8573", // secondary
    700: "#0A6B5D",
  },
  surface: "#F6F8FB",
  card: "#FFFFFF",
  line: "#E3E8EF",
  ink: {
    900: "#0F172A",
    700: "#334155",
    500: "#5B6779",
    400: "#8A94A6",
    300: "#B8C0CC",
  },
  success: { 50: "#ECFDF3", 600: "#15803D", 700: "#166534" },
  warning: { 50: "#FFF8EB", 600: "#B45309", 700: "#92400E" },
  danger: { 50: "#FEF2F2", 600: "#DC2626", 700: "#B91C1C" },
  info: { 50: "#EFF6FF", 600: "#2563EB" },
};

module.exports = { colors };
