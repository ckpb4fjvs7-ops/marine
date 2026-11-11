// Own-ship outline, double circle and heading/beam lines follow the symbol families
// described in IMO SN.1/Circ.243/Rev.2. These are locally drawn display styles.
export const SHIP_SYMBOLS = [
  { id: "ship", label: "سفينة تفصيلية", english: "Vessel", description: "شكل سفينة ملوّن مع تفاصيل السطح." },
  { id: "outline", label: "هيكل مفرّغ", english: "Outline", description: "رسم حدود السفينة." },
  { id: "double-circle", label: "دائرتان", english: "Double circle", description: "رمز دائري مبسّط لموقع السفينة." },
  { id: "circles-only", label: "دائرتان فقط", english: "Circles only", description: "دائرتان داخل بعضهما فقط عند مركز موقع السفينة." },
  { id: "cross", label: "تقاطع راداري", english: "Radar cross", description: "رمز راداري متقاطع عند مركز الموقع." },
  { id: "triangle", label: "مثلث ملاحي", english: "Navigation triangle", description: "رمز اتجاهي مبسّط للسفينة." },
] as const;

export type ShipSymbol = typeof SHIP_SYMBOLS[number]["id"];
export const DEFAULT_SHIP_SYMBOL: ShipSymbol = "ship";

export function normalizeShipSymbol(value: unknown): ShipSymbol {
  return SHIP_SYMBOLS.some((symbol) => symbol.id === value) ? value as ShipSymbol : DEFAULT_SHIP_SYMBOL;
}

const HULL = "M50 0 L100 25 V100 H0 V25 Z";
const LEGACY_SHIP = '<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><path d="M32 4 L46 26 L44 50 Q32 60 20 50 L18 26 Z" fill="#f0b64f" stroke="#173746" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 12 V28" stroke="#173746" stroke-width="2" stroke-linecap="round"/><rect x="25" y="30" width="14" height="11" rx="1.5" fill="#087f83"/><path d="M18 42 H46" stroke="#173746" stroke-width="1.6"/></svg>';
const MEASURED_SHIP = `<path d="${HULL}" fill="#f0b64f" stroke="#173746" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="M50 12 V43" stroke="#173746" stroke-width="1.2" vector-effect="non-scaling-stroke"/><rect x="20" y="53" width="60" height="24" rx="3" fill="#087f83" stroke="#173746" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="M10 85 H90" stroke="#173746" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
const HULL_OUTLINE = `<path d="${HULL}" fill="none" stroke="#173746" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="${HULL}" fill="none" stroke="#f0b64f" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
const OUTLINE = `${HULL_OUTLINE}<path d="M50 0 V100 M0 50 H100" fill="none" stroke="#173746" stroke-width="3" vector-effect="non-scaling-stroke"/><path d="M50 0 V100 M0 50 H100" fill="none" stroke="#f0b64f" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
const MARKERS = {
  "double-circle": '<g fill="none" stroke="#173746" stroke-width="9"><circle cx="50" cy="50" r="35"/><circle cx="50" cy="50" r="18"/></g><g fill="none" stroke="#f0b64f" stroke-width="5"><circle cx="50" cy="50" r="35"/><circle cx="50" cy="50" r="18"/></g>',
  cross: '<path d="M50 0 V100 M0 50 H100" fill="none" stroke="#173746" stroke-width="9"/><path d="M50 0 V100 M0 50 H100" fill="none" stroke="#f0b64f" stroke-width="5"/>',
  triangle: '<path d="M50 3 L96 95 L50 77 L4 95 Z" fill="#f0b64f" stroke="#173746" stroke-width="3" stroke-linejoin="round"/>',
} as const;

function svg(body: string, attributes = ""): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="48" height="48" aria-hidden="true" ${attributes}>${body}</svg>`;
}

/** Static whitelisted SVG only; no saved value can inject markup or an external URL. */
export function shipSymbolSvg(value: unknown, measured: boolean): string {
  const symbol = normalizeShipSymbol(value);
  if (symbol === "ship") return measured ? svg(MEASURED_SHIP, 'preserveAspectRatio="none"') : LEGACY_SHIP;
  if (symbol === "outline") {
    return measured ? svg(OUTLINE, 'preserveAspectRatio="none"')
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 0 200 100" width="48" height="48" preserveAspectRatio="none" aria-hidden="true">${OUTLINE}</svg>`;
  }
  if (symbol === "circles-only") return svg(MARKERS["double-circle"]);
  const marker = svg(MARKERS[symbol], measured ? 'class="ship-choice-marker"' : "");
  if (!measured) return marker;
  // A circular marker stays circular. A separate outline carries the actual footprint.
  return svg(HULL_OUTLINE, 'class="ship-footprint" preserveAspectRatio="none"') + marker;
}

export const SHIP_SYMBOL_PREVIEWS = SHIP_SYMBOLS.map((symbol) => {
  const markup = shipSymbolSvg(symbol.id, false);
  const standalone = markup.includes("xmlns=") ? markup : markup.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  return { ...symbol, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standalone)}` };
});
