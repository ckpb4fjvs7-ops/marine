export const MIN_SHIP_DIMENSION_M = 0.1;
export const MAX_SHIP_DIMENSION_M = 1000;

export type ShipSizeSettings = {
  shipLengthM: number | null;
  shipWidthM: number | null;
  shipManualScale: boolean;
  shipSize: number;
};

export function isShipDimension(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= MIN_SHIP_DIMENSION_M && value <= MAX_SHIP_DIMENSION_M;
}

export function shipDimensions(settings: ShipSizeSettings) {
  return isShipDimension(settings.shipLengthM) && isShipDimension(settings.shipWidthM)
    ? { lengthM: settings.shipLengthM, widthM: settings.shipWidthM } : null;
}

function manualFactor(settings: ShipSizeSettings): number {
  return settings.shipManualScale && Number.isFinite(settings.shipSize) ? Math.min(4, Math.max(0.25, settings.shipSize)) : 1;
}

/** True size uses ground metres per pixel at the vessel, without a minimum pixel size. */
export function shipMapSize(settings: ShipSizeSettings, metresPerPixel: number) {
  const dimensions = shipDimensions(settings);
  if (dimensions && !settings.shipManualScale && Number.isFinite(metresPerPixel) && metresPerPixel > 0) {
    return { widthPx: dimensions.widthM / metresPerPixel, lengthPx: dimensions.lengthM / metresPerPixel, scale: 1, measured: true, mode: "true" as const };
  }
  const unit = dimensions ? 48 / Math.max(dimensions.lengthM, dimensions.widthM) : 1;
  return {
    widthPx: dimensions ? dimensions.widthM * unit : 48,
    lengthPx: dimensions ? dimensions.lengthM * unit : 48,
    scale: manualFactor(settings), measured: dimensions != null,
    mode: settings.shipManualScale ? "manual" as const : "symbol" as const,
  };
}

/** Model coordinates are metres; vertical proportions follow length, since height is not supplied. */
export function shipModelScale(settings: ShipSizeSettings, baseWidth: number, baseLength: number) {
  const dimensions = shipDimensions(settings);
  const factor = manualFactor(settings);
  if (!dimensions || !Number.isFinite(baseWidth) || !Number.isFinite(baseLength) || baseWidth <= 0 || baseLength <= 0) {
    return { x: 12 * factor, y: 12 * factor, z: 12 * factor };
  }
  return { x: dimensions.widthM / baseWidth * factor, y: dimensions.lengthM / baseLength * factor, z: dimensions.lengthM / baseLength * factor };
}
