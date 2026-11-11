import { useState, type FormEvent } from "react";
import type { DisplaySettings } from "@/lib/display-settings";
import { isShipDimension, MAX_SHIP_DIMENSION_M, MIN_SHIP_DIMENSION_M, shipDimensions } from "@/lib/ship-size";
import { ShipSymbolPicker } from "@/components/ship-symbol-picker";

type Props = {
  settings: DisplaySettings;
  onChange: (patch: Partial<DisplaySettings>) => void;
  onReset: () => void;
};

function Slider({ id, label, value, min, max, step = 1, readout, onChange, disabled = false }: {
  id: string; label: string; value: number; min: number; max: number; step?: number; disabled?: boolean;
  readout: string; onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="font-semibold text-sand" dir="ltr">{readout}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={readout} onChange={(event) => onChange(Number(event.target.value))} className="w-full accent-accent disabled:opacity-40" dir="ltr" />
    </div>
  );
}

function ShipDimensionsForm({ settings, onChange }: Pick<Props, "settings" | "onChange">) {
  const [length, setLength] = useState(settings.shipLengthM?.toString() ?? "");
  const [width, setWidth] = useState(settings.shipWidthM?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  function apply(event: FormEvent) {
    event.preventDefault();
    const shipLengthM = Number(length);
    const shipWidthM = Number(width);
    if (!length.trim() || !width.trim() || !isShipDimension(shipLengthM) || !isShipDimension(shipWidthM)) {
      setError(`أدخل طولًا وعرضًا صحيحين بين ${MIN_SHIP_DIMENSION_M} و${MAX_SHIP_DIMENSION_M} متر.`);
      return;
    }
    setError(null);
    onChange({ shipLengthM, shipWidthM, shipManualScale: false });
  }
  return <form onSubmit={apply} noValidate className="space-y-2" aria-label="أبعاد السفينة الحقيقية">
    <div className="grid grid-cols-2 gap-2">
      <label className="grid min-w-0 gap-1" htmlFor="settings-ship-length">طول السفينة بالمتر
        <input id="settings-ship-length" type="number" inputMode="decimal" min={MIN_SHIP_DIMENSION_M} max={MAX_SHIP_DIMENSION_M} step="any" value={length} onChange={(event) => setLength(event.target.value)} placeholder="مثال: 100" dir="ltr" className="w-full min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" />
      </label>
      <label className="grid min-w-0 gap-1" htmlFor="settings-ship-width">عرض السفينة بالمتر
        <input id="settings-ship-width" type="number" inputMode="decimal" min={MIN_SHIP_DIMENSION_M} max={MAX_SHIP_DIMENSION_M} step="any" value={width} onChange={(event) => setWidth(event.target.value)} placeholder="مثال: 20" dir="ltr" className="w-full min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" />
      </label>
    </div>
    <button type="submit" className="rounded-md border border-line bg-surface-2 px-3 py-1.5 font-medium">تطبيق الأبعاد الحقيقية</button>
    {error ? <p role="alert" className="text-sand">{error}</p> : null}
  </form>;
}

export function DisplaySettingsPanel({ settings, onChange, onReset }: Props) {
  const dimensions = shipDimensions(settings);
  return (
    <div className="settings-panel" dir="rtl">
      <fieldset className="min-w-0 space-y-3 rounded-xl border border-line bg-surface p-3 text-xs">
        <legend className="px-1 font-semibold text-accent">السفينة</legend>
        <ShipSymbolPicker value={settings.shipSymbol} onChange={(shipSymbol) => onChange({ shipSymbol })} measured={dimensions != null} />
        <ShipDimensionsForm key={`${settings.shipLengthM}:${settings.shipWidthM}`} settings={settings} onChange={onChange} />
        <label className="flex items-center gap-2"><input type="checkbox" checked={settings.shipManualScale} onChange={(event) => onChange({ shipManualScale: event.target.checked })} className="size-4 accent-accent" />التحجيم اليدوي للسفينة</label>
        <Slider id="settings-ship-size" label="حجم السفينة على الخريطة والنموذج" min={0.25} max={4} step={0.05} value={settings.shipSize} readout={settings.shipManualScale ? `${settings.shipSize.toFixed(2)}×` : `محفوظ: ${settings.shipSize.toFixed(2)}×`} disabled={!settings.shipManualScale} onChange={(shipSize) => onChange({ shipSize })} />
        <p role="status" aria-label="وضع حجم السفينة" className="text-[11px] leading-5 text-muted">
          {settings.shipSymbol === "circles-only" ? "رمز دائري مبسّط؛ تبقى الأبعاد الحقيقية محفوظة لبقية الرموز." : settings.shipManualScale ? "الحجم اليدوي مفعّل؛ أوقفه للرجوع إلى الأبعاد الحقيقية." : dimensions ? `المقياس الحقيقي مفعّل: الطول ${dimensions.lengthM} م × العرض ${dimensions.widthM} م. يتغير حجم الرسم مع تكبير الخريطة.` : "أدخل الطول والعرض لتفعيل المقياس الحقيقي؛ يظهر حاليًا رمز إرشادي."}
        </p>
        <p className="text-[11px] leading-5 text-muted">مركز الرسم هو موقع السفينة الحالي. يحتفظ الخيار اليدوي بآخر قيمة للتكبير والتصغير.</p>
      </fieldset>

      <fieldset className="min-w-0 space-y-3 rounded-xl border border-line bg-surface p-3 text-xs">
        <legend className="px-1 font-semibold text-accent"><bdi>Past track</bdi> — المسار السابق</legend>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings.trackVisible} onChange={(event) => onChange({ trackVisible: event.target.checked })} className="size-4 accent-accent" />
          إظهار Past track
        </label>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="settings-track-color">لون Past track</label>
          <div className="flex items-center gap-2" dir="ltr">
            <input id="settings-track-color" type="color" value={settings.trackColor} onChange={(event) => onChange({ trackColor: event.target.value })} className="h-8 w-12 cursor-pointer rounded border border-line bg-surface-2 p-0.5" />
            <span className="font-mono text-[11px] text-muted">{settings.trackColor}</span>
          </div>
        </div>
        <Slider id="settings-track-width" label="سُمك خط Past track" min={1} max={8} value={settings.trackWidth} readout={`${settings.trackWidth} px`} onChange={(trackWidth) => onChange({ trackWidth })} />
        <Slider id="settings-track-opacity" label="وضوح خط Past track" min={20} max={100} value={Math.round(settings.trackOpacity * 100)} readout={`${Math.round(settings.trackOpacity * 100)}%`} onChange={(value) => onChange({ trackOpacity: value / 100 })} />
        <label className="flex flex-wrap items-center justify-between gap-2">
          طول السجل المعروض
          <select aria-label="طول السجل المعروض" value={settings.trackPoints} onChange={(event) => onChange({ trackPoints: Number(event.target.value) })} className="rounded-md border border-line bg-surface-2 px-2 py-1">
            {[500, 2000, 4000, 8000].map((count) => <option key={count} value={count}>آخر {count} نقطة</option>)}
          </select>
        </label>
        <svg viewBox="0 0 220 22" className="h-6 w-full rounded bg-bg" role="img" aria-label="معاينة خط Past track">
          <path d="M8 16 L62 6 L114 15 L170 6 L212 12" fill="none" stroke={settings.trackColor} strokeWidth={settings.trackWidth} strokeOpacity={settings.trackOpacity} strokeLinecap="round" />
        </svg>
      </fieldset>

      <fieldset className="min-w-0 space-y-3 rounded-xl border border-line bg-surface p-3 text-xs">
        <legend className="px-1 font-semibold text-accent">الخريطة والملاحة</legend>
        <Slider id="settings-depth-opacity" label="وضوح طبقات الأعماق على الخريطة" min={20} max={100} value={Math.round(settings.depthOpacity * 100)} readout={`${Math.round(settings.depthOpacity * 100)}%`} onChange={(value) => onChange({ depthOpacity: value / 100 })} />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings.speedVectorVisible} onChange={(event) => onChange({ speedVectorVisible: event.target.checked })} className="size-4 accent-accent" />
          إظهار Speed vector — 10 دقائق
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:col-span-full">
        <p className="text-muted">تُحفظ اختياراتك تلقائيًا على هذا الجهاز.</p>
        <button type="button" onClick={onReset} className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-medium hover:bg-surface">استعادة الإعدادات الافتراضية</button>
      </div>
    </div>
  );
}
