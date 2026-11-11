import { isShipDimension } from "./ship-size.ts";
import { DEFAULT_SHIP_SYMBOL, normalizeShipSymbol, type ShipSymbol } from "./ship-symbols.ts";

export const DISPLAY_SETTINGS_KEY = "marine360-display-settings-v1";

export type DisplaySettings = {
  shipSize: number;
  shipLengthM: number | null;
  shipWidthM: number | null;
  shipManualScale: boolean;
  shipSymbol: ShipSymbol;
  trackColor: string;
  trackWidth: number;
  trackOpacity: number;
  trackPoints: number;
  trackVisible: boolean;
  speedVectorVisible: boolean;
  depthOpacity: number;
};

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  shipSize: 1,
  shipLengthM: null,
  shipWidthM: null,
  shipManualScale: false,
  shipSymbol: DEFAULT_SHIP_SYMBOL,
  trackColor: "#bd641d",
  trackWidth: 3,
  trackOpacity: 0.92,
  trackPoints: 8000,
  trackVisible: true,
  speedVectorVisible: true,
  depthOpacity: 1,
};

/** Validate saved preferences before they reach Leaflet, CSS or the 3D renderer. */
export function normalizeDisplaySettings(value: unknown): DisplaySettings {
  const saved = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const number = (key: keyof DisplaySettings, min: number, max: number) => {
    const candidate = saved[key];
    return typeof candidate === "number" && Number.isFinite(candidate)
      ? Math.min(max, Math.max(min, candidate)) : DEFAULT_DISPLAY_SETTINGS[key] as number;
  };
  const boolean = (key: "trackVisible" | "speedVectorVisible") => typeof saved[key] === "boolean" ? saved[key] : DEFAULT_DISPLAY_SETTINGS[key];
  return {
    shipSize: number("shipSize", 0.25, 4),
    shipLengthM: isShipDimension(saved.shipLengthM) ? saved.shipLengthM : null,
    shipWidthM: isShipDimension(saved.shipWidthM) ? saved.shipWidthM : null,
    // Preserve a pre-existing manual magnification when loading preferences saved before dimensions existed.
    shipManualScale: typeof saved.shipManualScale === "boolean" ? saved.shipManualScale : typeof saved.shipSize === "number" && Number.isFinite(saved.shipSize) && saved.shipSize !== 1,
    shipSymbol: normalizeShipSymbol(saved.shipSymbol),
    trackColor: typeof saved.trackColor === "string" && /^#[0-9a-f]{6}$/i.test(saved.trackColor) ? saved.trackColor.toLowerCase() : DEFAULT_DISPLAY_SETTINGS.trackColor,
    trackWidth: number("trackWidth", 1, 8),
    trackOpacity: number("trackOpacity", 0.2, 1),
    trackPoints: typeof saved.trackPoints === "number" && [500, 2000, 4000, 8000].includes(saved.trackPoints) ? saved.trackPoints : DEFAULT_DISPLAY_SETTINGS.trackPoints,
    trackVisible: boolean("trackVisible"),
    speedVectorVisible: boolean("speedVectorVisible"),
    depthOpacity: number("depthOpacity", 0.2, 1),
  };
}

export function parseDisplaySettings(source: string | null): DisplaySettings {
  try { return normalizeDisplaySettings(source ? JSON.parse(source) : null); }
  catch { return { ...DEFAULT_DISPLAY_SETTINGS }; }
}
