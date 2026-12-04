export interface AccentPreset {
  name: string;
  accent: string;
  soft: string;
  fg: string;
}

export interface BackgroundPreset {
  name: string;
  shell: string;
  deep: string;
  sidebar: string;
  surface: string;
  elevated: string;
  hover: string;
  selected: string;
  borderSubtle: string;
  borderSelected: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  kbdBg: string;
  isLight: boolean;
}

export interface FontPreset {
  id: string;
  label: string;
  stack: string;
}

export interface TypographySettings {
  fontFamily?: string;
  fontSize?: number;
  monoFontFamily?: string;
  uiDensity?: string;
}

export const FONT_FAMILY_PRESETS: FontPreset[] = [
  {
    id: "system",
    label: "System Default",
    stack: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
  },
  {
    id: "segoe",
    label: "Segoe UI",
    stack: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  },
  {
    id: "inter",
    label: "Inter",
    stack: '"Inter", "Segoe UI", system-ui, sans-serif',
  },
  {
    id: "mono",
    label: "Monospace",
    stack: '"Cascadia Code", "JetBrains Mono", "Consolas", monospace',
  },
];

export const MONO_FONT_PRESETS: FontPreset[] = [
  {
    id: "cascadia",
    label: "Cascadia Code",
    stack: '"Cascadia Code", "Cascadia Mono", "Consolas", monospace',
  },
  {
    id: "consolas",
    label: "Consolas",
    stack: '"Consolas", "Courier New", monospace',
  },
  {
    id: "jetbrains",
    label: "JetBrains Mono",
    stack: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
  },
];

export const FONT_SIZE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 13, label: "Compact (13px)" },
  { value: 14, label: "Default (14px)" },
  { value: 15, label: "Comfortable (15px)" },
  { value: 16, label: "Large (16px)" },
];

export const UI_DENSITY_OPTIONS: Array<{
  value: "comfortable" | "compact";
  label: string;
}> = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
];

export const ACCENT_PRESETS: AccentPreset[] = [
  { name: "Lagoon", accent: "#00b4d8", soft: "#142c33", fg: "#0a1418" },
  { name: "Ocean", accent: "#0077b6", soft: "#152530", fg: "#ffffff" },
  { name: "Indigo", accent: "#6e7bf2", soft: "#1f233a", fg: "#ffffff" },
  { name: "Emerald", accent: "#34d399", soft: "#162e26", fg: "#111111" },
  { name: "Amber", accent: "#f59e0b", soft: "#332512", fg: "#111111" },
  { name: "Coral", accent: "#ff6363", soft: "#331c1e", fg: "#ffffff" },
  { name: "Violet", accent: "#a78bfa", soft: "#27213a", fg: "#ffffff" },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    name: "Charcoal",
    shell: "#191919",
    deep: "#121212",
    sidebar: "#151515",
    surface: "#242424",
    elevated: "#202020",
    hover: "#2a2a2a",
    selected: "#2f2f2f",
    borderSubtle: "#323232",
    borderSelected: "#525252",
    textPrimary: "#f3f3f3",
    textSecondary: "#b4b4b4",
    textMuted: "#808080",
    kbdBg: "#2c2c2c",
    isLight: false,
  },
  {
    name: "Dark Lagoon",
    shell: "#070d1f",
    deep: "#050917",
    sidebar: "#060b1b",
    surface: "#0d1730",
    elevated: "#112040",
    hover: "#132344",
    selected: "#172d54",
    borderSubtle: "#1b2e52",
    borderSelected: "#245582",
    textPrimary: "#eef9fc",
    textSecondary: "#a8d4e6",
    textMuted: "#6c92ad",
    kbdBg: "#132442",
    isLight: false,
  },
  {
    name: "OLED Black",
    shell: "#0c0c0e",
    deep: "#050506",
    sidebar: "#09090b",
    surface: "#161619",
    elevated: "#121215",
    hover: "#1c1c21",
    selected: "#232329",
    borderSubtle: "#26262c",
    borderSelected: "#44444f",
    textPrimary: "#f4f4f5",
    textSecondary: "#a1a1aa",
    textMuted: "#71717a",
    kbdBg: "#1e1e23",
    isLight: false,
  },
  {
    name: "Slate",
    shell: "#111827",
    deep: "#0b101b",
    sidebar: "#0e1422",
    surface: "#1b2436",
    elevated: "#161f30",
    hover: "#222d42",
    selected: "#29364f",
    borderSubtle: "#2c3a52",
    borderSelected: "#475c80",
    textPrimary: "#f1f5f9",
    textSecondary: "#94a3b8",
    textMuted: "#64748b",
    kbdBg: "#232e44",
    isLight: false,
  },
  {
    name: "Warm Mocha",
    shell: "#1c1917",
    deep: "#141210",
    sidebar: "#181513",
    surface: "#292524",
    elevated: "#231f1e",
    hover: "#312c2a",
    selected: "#3a3432",
    borderSubtle: "#3c3633",
    borderSelected: "#5c534e",
    textPrimary: "#f5f5f4",
    textSecondary: "#a8a29e",
    textMuted: "#78716c",
    kbdBg: "#312c2a",
    isLight: false,
  },
];

export function normalizeHexColor(input: string | undefined): string | null {
  const raw = (input ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const [r, g, b] = raw.split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return `#${raw}`.toLowerCase();
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function mixHex(
  baseRgb: [number, number, number],
  targetRgb: [number, number, number],
  ratio: number
): string {
  const mix = (base: number, target: number) =>
    Math.round(base * (1 - ratio) + target * ratio);
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(baseRgb[0], targetRgb[0]))}${toHex(mix(baseRgb[1], targetRgb[1]))}${toHex(mix(baseRgb[2], targetRgb[2]))}`;
}

function deriveBackgroundPreset(hex: string): BackgroundPreset {
  const rgb = hexToRgb(hex);
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  const black: [number, number, number] = [0, 0, 0];
  const white: [number, number, number] = [255, 255, 255];

  if (lum < 0.42) {
    return {
      name: "Custom",
      shell: hex,
      deep: mixHex(rgb, black, 0.3),
      sidebar: mixHex(rgb, black, 0.15),
      elevated: mixHex(rgb, white, 0.04),
      surface: mixHex(rgb, white, 0.06),
      hover: mixHex(rgb, white, 0.09),
      selected: mixHex(rgb, white, 0.12),
      borderSubtle: mixHex(rgb, white, 0.14),
      borderSelected: mixHex(rgb, white, 0.28),
      textPrimary: "#f3f4f6",
      textSecondary: "#b4bac4",
      textMuted: "#7f8794",
      kbdBg: mixHex(rgb, white, 0.1),
      isLight: false,
    };
  }

  return {
    name: "Custom",
    shell: hex,
    deep: mixHex(rgb, black, 0.06),
    sidebar: mixHex(rgb, black, 0.04),
    elevated: mixHex(rgb, white, 0.5),
    surface: mixHex(rgb, white, 0.65),
    hover: mixHex(rgb, black, 0.06),
    selected: mixHex(rgb, black, 0.11),
    borderSubtle: mixHex(rgb, black, 0.13),
    borderSelected: mixHex(rgb, black, 0.3),
    textPrimary: "#111827",
    textSecondary: "#4b5563",
    textMuted: "#6b7280",
    kbdBg: mixHex(rgb, black, 0.08),
    isLight: true,
  };
}

export function resolveBackgroundPreset(
  hex: string | undefined
): BackgroundPreset {
  const normalized = normalizeHexColor(hex);
  if (!normalized) {
    return BACKGROUND_PRESETS[0];
  }
  const builtIn = BACKGROUND_PRESETS.find(
    (preset) => preset.shell.toLowerCase() === normalized
  );
  if (builtIn) {
    return builtIn;
  }
  return deriveBackgroundPreset(normalized);
}

function deriveSoftTint(
  r: number,
  g: number,
  b: number,
  baseRgb: [number, number, number] = [25, 25, 25]
): string {
  return mixHex(baseRgb, [r, g, b], 0.18);
}

function pickContrastFg(r: number, g: number, b: number): "#111111" | "#ffffff" {
  const lum = relativeLuminance(r, g, b);
  const contrastWhite = 1.05 / (lum + 0.05);
  const darkLum = relativeLuminance(17, 17, 17);
  const contrastDark = (lum + 0.05) / (darkLum + 0.05);
  return contrastDark >= contrastWhite ? "#111111" : "#ffffff";
}

export function resolveAccentPreset(
  hex: string | undefined,
  backgroundShellHex?: string
): AccentPreset {
  const normalized = normalizeHexColor(hex);
  const bgNormalized = normalizeHexColor(backgroundShellHex);
  const baseRgb = bgNormalized ? hexToRgb(bgNormalized) : undefined;
  const hasCustomBg = Boolean(bgNormalized && bgNormalized !== "#191919");

  if (!normalized) {
    const def = ACCENT_PRESETS[0];
    if (hasCustomBg && baseRgb) {
      const [r, g, b] = hexToRgb(def.accent);
      return { ...def, soft: deriveSoftTint(r, g, b, baseRgb) };
    }
    return def;
  }

  const builtIn = ACCENT_PRESETS.find(
    (preset) => preset.accent.toLowerCase() === normalized
  );
  if (builtIn) {
    if (hasCustomBg && baseRgb) {
      const [r, g, b] = hexToRgb(builtIn.accent);
      return { ...builtIn, soft: deriveSoftTint(r, g, b, baseRgb) };
    }
    return builtIn;
  }

  const [r, g, b] = hexToRgb(normalized);
  return {
    name: "Custom",
    accent: normalized,
    soft: deriveSoftTint(r, g, b, baseRgb),
    fg: pickContrastFg(r, g, b),
  };
}

export function sanitizeCustomFontName(raw: string | undefined): string {
  return (raw ?? "").replace(/["';{}\r\n]/g, "").trim();
}

export function resolveFontFamilyStack(value: string | undefined): string {
  const clean = sanitizeCustomFontName(value);
  if (!clean) {
    return FONT_FAMILY_PRESETS[0].stack;
  }
  const preset = FONT_FAMILY_PRESETS.find(
    (p) => p.id === clean.toLowerCase()
  );
  if (preset) {
    return preset.stack;
  }
  return `"${clean}", "Inter", "Segoe UI", system-ui, sans-serif`;
}

export function resolveMonoFontStack(value: string | undefined): string {
  const clean = sanitizeCustomFontName(value);
  if (!clean) {
    return MONO_FONT_PRESETS[0].stack;
  }
  const preset = MONO_FONT_PRESETS.find(
    (p) => p.id === clean.toLowerCase()
  );
  if (preset) {
    return preset.stack;
  }
  return `"${clean}", "Cascadia Code", "Consolas", monospace`;
}

export function clampFontSize(size: number | undefined): number {
  if (typeof size !== "number" || !Number.isFinite(size)) {
    return 14;
  }
  return Math.min(16, Math.max(12, Math.round(size)));
}

export function resolveUiDensity(
  density: string | undefined
): "comfortable" | "compact" {
  return density === "compact" ? "compact" : "comfortable";
}

export function applyTypographyTheme(typography: TypographySettings): void {
  const rootStyle = document.documentElement.style;
  const density = resolveUiDensity(typography.uiDensity);

  rootStyle.setProperty(
    "--font-sans",
    resolveFontFamilyStack(typography.fontFamily)
  );
  rootStyle.setProperty(
    "--font-mono",
    resolveMonoFontStack(typography.monoFontFamily)
  );
  rootStyle.setProperty(
    "--font-size-base",
    `${clampFontSize(typography.fontSize)}px`
  );

  if (density === "compact") {
    rootStyle.setProperty("--row-pad-y", "5px");
    rootStyle.setProperty("--clip-row-pad-y", "4px");
    rootStyle.setProperty("--item-gap", "7px");
    rootStyle.setProperty("--setting-row-pad-y", "8px");
  } else {
    rootStyle.setProperty("--row-pad-y", "9px");
    rootStyle.setProperty("--clip-row-pad-y", "7px");
    rootStyle.setProperty("--item-gap", "10px");
    rootStyle.setProperty("--setting-row-pad-y", "12px");
  }
}

export function applyAppearanceTheme(
  accentHex: string | undefined,
  backgroundHex: string | undefined,
  typography?: TypographySettings
): { accent: AccentPreset; background: BackgroundPreset } {
  const background = resolveBackgroundPreset(backgroundHex);
  const accent = resolveAccentPreset(accentHex, background.shell);
  const rootStyle = document.documentElement.style;

  rootStyle.setProperty("color-scheme", background.isLight ? "light" : "dark");
  rootStyle.setProperty("--bg-shell", background.shell);
  rootStyle.setProperty("--bg-deep", background.deep);
  rootStyle.setProperty("--bg-sidebar", background.sidebar);
  rootStyle.setProperty("--bg-surface", background.surface);
  rootStyle.setProperty("--bg-elevated", background.elevated);
  rootStyle.setProperty("--bg-hover", background.hover);
  rootStyle.setProperty("--bg-selected", background.selected);
  rootStyle.setProperty("--border-subtle", background.borderSubtle);
  rootStyle.setProperty("--border-selected", background.borderSelected);
  rootStyle.setProperty("--text-primary", background.textPrimary);
  rootStyle.setProperty("--text-secondary", background.textSecondary);
  rootStyle.setProperty("--text-muted", background.textMuted);
  rootStyle.setProperty("--kbd-bg", background.kbdBg);

  rootStyle.setProperty("--accent", accent.accent);
  rootStyle.setProperty("--accent-soft", accent.soft);
  rootStyle.setProperty("--accent-fg", accent.fg);

  if (typography) {
    applyTypographyTheme(typography);
  }

  return { accent, background };
}

export function applyAccentTheme(hex: string | undefined): AccentPreset {
  const preset = resolveAccentPreset(hex);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--accent", preset.accent);
  rootStyle.setProperty("--accent-soft", preset.soft);
  rootStyle.setProperty("--accent-fg", preset.fg);
  return preset;
}
