import { SHIP_SYMBOL_PREVIEWS, normalizeShipSymbol, type ShipSymbol } from "@/lib/ship-symbols";

export function ShipSymbolPicker({ value, onChange, measured }: { value: ShipSymbol; onChange: (symbol: ShipSymbol) => void; measured: boolean }) {
  const selected = SHIP_SYMBOL_PREVIEWS.find((symbol) => symbol.id === value) ?? SHIP_SYMBOL_PREVIEWS[0];
  const geometric = value !== "ship" && value !== "outline";
  return <div className="space-y-1.5">
    <label htmlFor="settings-ship-symbol" className="block">رمز السفينة</label>
    <div className="flex min-w-0 items-center gap-2">
      <select id="settings-ship-symbol" value={value} onChange={(event) => onChange(normalizeShipSymbol(event.target.value))} aria-describedby="ship-symbol-description" className="h-11 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-2">
        {SHIP_SYMBOL_PREVIEWS.map((symbol) => <option key={symbol.id} value={symbol.id}>{symbol.label} — {symbol.english}</option>)}
      </select>
      <div className="grid size-11 shrink-0 place-items-center rounded-md border border-line bg-bg">
        <img src={selected.src} width={36} height={36} alt={`معاينة رمز ${selected.label}`} className="size-9 object-contain" />
      </div>
    </div>
    <p id="ship-symbol-description" className="text-[11px] leading-5 text-muted">{geometric && measured && value !== "circles-only" ? "الرمز إرشادي؛ تظهر تحته حدود السفينة بالأبعاد المدخلة." : selected.description}</p>
  </div>;
}
