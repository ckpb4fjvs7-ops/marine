import { DEFAULT_LAN_CONFIG, DEFAULT_UDP_CONFIG } from "@/lib/network-udp-types";
import { lanSubnetHint } from "@/lib/network-lan";
import type { NetworkUdpController } from "@/lib/use-network-udp";

export function NetworkUdpPanel({ network }: { network: NetworkUdpController }) {
  const { config, status, phase } = network;
  const lan = network.profile === "jrc-lan";
  const name = lan ? "LAN" : "UDP";
  const busy = phase === "starting";
  const locked = network.running || busy;
  const patch = (value: Partial<typeof config>) => network.setConfig((current) => ({ ...current, ...value }));
  const stats = network.running ? status?.stats : undefined;
  const noPackets = network.running && !stats?.packets;
  const adapter = status?.interfaces.find((item) => item.address === config.interfaceIp);
  const subnet = lanSubnetHint(config.sourceIp, adapter);
  function downloadDiagnostics() {
    const report = { application: "MARINE360", connection: lan ? "JRC LAN" : "Network UDP", createdAt: new Date().toISOString(), browser: navigator.userAgent, phase, config, bridgeUrl: network.bridgeUrl, error: network.error, status };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `MARINE360-${name}-diagnostics.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section id="network-sensor-panel" className="network-udp-panel rounded-xl border border-line bg-surface p-3 text-xs" dir="rtl" aria-label={lan ? "LAN sensor" : "Network UDP sensor"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-accent" dir="ltr">{lan ? "LAN — JRC GPS Navigator" : "Network UDP — R5 SUPREME"}</h2>
        <span className="text-sand" role="status">
          {busy ? `فتح منفذ ${name}…` : phase === "reconnecting" ? "إعادة الاتصال بالخدمة…" : network.running ? (config.sourceIp ? network.live ? `موقع حي عبر ${name}` : "المنفذ مفتوح — بانتظار الموقع" : "اكتشاف المصادر فقط") : "غير متصل"}
        </span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1">IP الجهاز المرسل
          <input aria-label={`${name} device IP`} value={config.sourceIp} disabled={locked} placeholder={lan ? "IP ADDR من جهاز JRC" : "192.168.1.10"} onChange={(event) => patch({ sourceIp: event.target.value.trim() })} className="min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" dir="ltr" inputMode="decimal" />
        </label>
        <label className="grid gap-1">UDP Port — منفذ الاستقبال
          <input aria-label={`${name} port`} type="number" min={1} max={65535} value={config.port} disabled={locked} onChange={(event) => patch({ port: Number(event.target.value) })} className="min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" dir="ltr" />
        </label>
        <label className="grid gap-1">نوع الاستقبال
          <select aria-label={`${name} reception mode`} value={config.mode} disabled={locked} onChange={(event) => patch({ mode: event.target.value as "multicast" | "unicast" })} className="min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5">
            <option value="multicast">{lan ? "Multicast — أدخل مجموعة JRC الفعلية" : "R5 / IEC 61162-450 Multicast"}</option>
            <option value="unicast">UDP عادي — Unicast / Broadcast</option>
          </select>
        </label>
        <label className="grid gap-1">بطاقة الشبكة المتصلة بالجهاز
          <select aria-label={`${name} local interface`} value={config.interfaceIp} disabled={locked} onChange={(event) => patch({ interfaceIp: event.target.value })} className="min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" dir="ltr">
            <option value="0.0.0.0">تلقائي — 0.0.0.0</option>
            {status?.interfaces.map((item) => <option key={`${item.name}-${item.address}`} value={item.address}>{item.name} — {item.address}</option>)}
            {!status?.interfaces.some((item) => item.address === config.interfaceIp) && config.interfaceIp !== "0.0.0.0" ? <option value={config.interfaceIp}>{config.interfaceIp}</option> : null}
          </select>
        </label>
        {config.mode === "multicast" ? <label className="grid gap-1">عنوان مجموعة Multicast
          <input aria-label={`${name} multicast group`} value={config.group} disabled={locked} placeholder={lan ? "المجموعة من إعدادات الجهاز" : undefined} onChange={(event) => patch({ group: event.target.value.trim() })} className="min-w-0 rounded-md border border-line bg-surface-2 px-2 py-1.5" dir="ltr" />
        </label> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {network.running || busy ? <button type="button" onClick={() => void network.disconnect()} className="rounded-lg bg-sand px-3 py-2 font-semibold text-bg">Disconnect {name}</button>
          : <button type="button" onClick={() => void network.connect()} className={`rounded-lg bg-accent px-3 py-2 font-semibold ${lan ? "lan-primary-action" : "text-bg"}`}>{config.sourceIp ? `Connect ${name}` : `اكتشاف مصدر ${name}`}</button>}
        <button type="button" disabled={busy} onClick={() => void network.refresh()} className="rounded-lg border border-line bg-surface-2 px-3 py-2">تحديث بطاقات الشبكة</button>
        <button type="button" disabled={locked} onClick={() => network.setConfig((current) => ({ ...(lan ? DEFAULT_LAN_CONFIG : DEFAULT_UDP_CONFIG), sourceIp: current.sourceIp, interfaceIp: current.interfaceIp }))} className="rounded-lg border border-line bg-surface-2 px-3 py-2">{lan ? "إعداد JRC / Unicast" : "إعداد R5 / NAVD"}</button>
        <button type="button" onClick={downloadDiagnostics} className="rounded-lg border border-line bg-surface-2 px-3 py-2">تنزيل تقرير الربط</button>
        {lan ? <a href="/downloads/MARINE360-LAN-Windows7.zip" download className="rounded-lg border border-line bg-surface-2 px-3 py-2 underline underline-offset-2">تنزيل خدمة LAN لـWindows 7</a> : null}
      </div>
      {lan ? <>
        <div className="lan-addresses mt-3 grid gap-2 border-y border-line py-2 sm:grid-cols-2" aria-label="JRC destination settings">
          <p>في الجهاز: <bdi>TO IP</bdi> = <output aria-label="JRC To IP" dir="ltr" className="font-semibold text-accent">{adapter && !adapter.internal ? adapter.address : "اختر بطاقة Ethernet أولًا"}</output></p>
          <p>في الجهاز: <bdi>PORT No.</bdi> = <output aria-label="JRC Port No" dir="ltr" className="font-semibold text-accent">{config.port}</output></p>
          {adapter ? <p className="text-muted">قناع شبكة الكمبيوتر: <bdi>{adapter.netmask === "0.0.0.0" ? "غير متاح — راجع خصائص IPv4" : adapter.netmask}</bdi></p> : null}
          <p className="text-muted">{status ? <>الخدمة المحلية جاهزة{status.runtime ? <> · <bdi>{status.runtime}</bdi></> : null}</> : "شغّل START-LAN.cmd ثم حدّث بطاقات الشبكة"}</p>
        </div>
        {config.sourceIp === "0.0.0.0" ? <p role="alert" className="mt-2 text-sand">0.0.0.0 الظاهر في الصورة ليس عنوانًا صالحًا للربط. اضبط IP ADDR في JRC إلى عنوان متاح في شبكة Ethernet، ثم أدخله هنا.</p> : null}
        {subnet === "different" ? <p className="mt-2 text-sand">IP الجهاز وبطاقة الكمبيوتر في شبكتين مختلفتين بحسب قناع البطاقة. طابق إعداداتهما للربط المباشر، أو تحقق من وجود توجيه شبكي صحيح.</p> : null}
        {subnet === "same-address" ? <p role="alert" className="mt-2 text-sand">عنوان الجهاز مطابق لعنوان الكمبيوتر؛ استخدم عنوانين مختلفين ضمن الشبكة نفسها.</p> : null}
        {subnet === "loopback" ? <p className="mt-2 text-sand">هذه بطاقة اختبار محلي. للربط بالجهاز اختر بطاقة Ethernet المتصلة بالكابل.</p> : null}
        <details className="mt-3 leading-5 text-muted"><summary className="cursor-pointer font-semibold text-fg">إعداد جهاز JRC وWindows 7 خطوة بخطوة</summary>
          <ol className="mt-2 list-decimal space-y-1 ps-5">
            <li>صِل منفذ ETHERNET باللابتوب، وشغّل START-LAN.cmd من الحزمة المحلية، ثم حدّث بطاقات الشبكة واختر بطاقة الكابل.</li>
            <li>اجعل IP الكمبيوتر وIP ADDR في JRC عنوانين مختلفين ضمن الشبكة نفسها. يظهر قناع الكمبيوتر أعلاه؛ 0.0.0.0 ليس IP للجهاز.</li>
            <li>من إعدادات JRC افتح <bdi>DATA I/O → LAN → DATA OUT</bdi>. اختر <bdi>CONNECT: UNICAST</bdi> وأدخل <bdi>TO IP</bdi> و<bdi>PORT No.</bdi> المعروضين أعلاه.</li>
            <li>اختر <bdi>FORMAT: NMEA Ver2.3</bdi> وفعّل <bdi>GGA, RMC, VTG, ZDA</bdi> بفاصل <bdi>1s</bdi>. اضبط <bdi>DATUM: WGS84</bdi> لمطابقة الخريطة.</li>
            <li>أدخل IP الجهاز هنا واضغط Connect LAN؛ أو اتركه فارغًا للاكتشاف، ثم اختر مصدر JRC من قائمة المرسلين.</li>
          </ol>
          <p className="mt-2">10110 منفذ استقبال مقترح للتطبيق، ويجب ضبطه في الجهاز؛ ليس منفذ JRC افتراضيًا مؤكدًا. يدعم خيار Multicast استقبال NMEA عند إدخال المجموعة والمنفذ الفعليين من إعدادات شبكتك؛ لا يمكن استنتاجهما من الصورة.</p>
          <p className="mt-2">افتح الموقع باستخدام Chrome / Edge 109 أو أحدث؛ Internet Explorer غير مدعوم. عند فتح الموقع المنشور، تبقى خدمة LAN مطلوبة على اللابتوب المتصل بالجهاز.</p>
          <a className="mt-2 inline-block underline underline-offset-2" href="https://www.navteam.com/images/Downloads/user_manuals/JLR-7500-7800_instruction_manual.pdf#page=158" target="_blank" rel="noreferrer">دليل JRC — إعداد LAN وIP</a>
        </details>
      </> : null}
      <p className="mt-2 leading-5 text-muted">أدخل IP المصدر لتطبيق بياناته على السفينة. تركه فارغًا يفعّل الاكتشاف فقط؛ اختر المصدر من القائمة بعد وصول الحزم. المنفذ هنا هو منفذ الاستقبال على الكمبيوتر، ويجب أن يطابق منفذ الإرسال في الجهاز.</p>
      {network.error ? <p role="alert" className="mt-2 text-sand">{network.error}</p> : null}
      {stats ? <div className="mt-3 rounded-lg bg-bg p-2">
        <dl className="flex flex-wrap gap-x-5 gap-y-1" aria-label={`${name} diagnostics`}>
          <div>حزم: <b>{stats.packets}</b></div><div>بايت: <b>{stats.bytes}</b></div><div>NMEA: <b>{stats.sentences}</b></div><div>مواقع صالحة: <b>{stats.fixes}</b></div><div>checksum مرفوض: <b>{stats.invalidChecksums}</b></div><div>مصادر مستبعدة: <b>{stats.filtered}</b></div>
        </dl>
        {stats.format ? <p className="mt-1 text-muted" dir="ltr">{stats.format}</p> : null}
        {stats.lastPacketAt ? <p className="mt-1 text-muted">آخر حزمة منذ {Math.max(0, Math.floor((Date.now() - stats.lastPacketAt) / 1000))} ث — {stats.lastFixAt ? `آخر موقع صالح منذ ${Math.max(0, Math.floor((Date.now() - stats.lastFixAt) / 1000))} ث` : "بانتظار موقع GNSS صالح"}</p> : null}
        {stats.lastLine ? <pre className="mt-2 max-w-full overflow-x-auto text-[10px] text-accent" dir="ltr" aria-label={`Last ${name} NMEA sentence`}>{stats.lastLine}</pre> : null}
        {Boolean(stats.unsupported) && !stats.sentences ? <p className="mt-2 text-sand">تصل بيانات بتنسيق غير مقروء. تأكد من DATA OUT وصيغة NMEA؛ نزّل تقرير الربط لفحص عينة الحزمة.</p> : null}
        {stats.senders.length ? <div className="mt-2 flex flex-wrap gap-2">{stats.senders.map((sender) => <button key={sender.ip} type="button" disabled={busy} onClick={() => void network.connect({ ...config, sourceIp: sender.ip })} className="rounded-md border border-line px-2 py-1" dir="ltr" title="استخدام هذا المصدر للسفينة">{sender.ip} · {sender.packets} packets</button>)}</div> : null}
      </div> : null}
      {noPackets ? <p className="mt-2 leading-5 text-sand">لم تصل حزم بعد. تحقق من خرج Ethernet/NMEA في {lan ? "JRC" : "R5"}، ومن الكابل والشبكة المشتركة والبطاقة الصحيحة، ثم راجع سماح جدار الحماية لبرنامج الخدمة بمنفذ UDP المحدد. فتح المنفذ وحده لا يؤكد وصول بيانات الجهاز.</p> : null}
      {network.running && Boolean(stats?.packets) && !stats?.fixes ? <p className="mt-2 text-sand">تصل حزم، لكن لم يصل موقع GNSS صالح بعد. فعّل RMC أو GGA/GLL، وVTG للسرعة والاتجاه، وراجع checksum وIP المصدر.</p> : null}
      <details className="mt-3 text-muted"><summary className="cursor-pointer">إعدادات الخدمة المحلية</summary>
        <label className="mt-2 grid gap-1">عنوان خدمة {name}
          <input aria-label={`${name} bridge URL`} value={network.bridgeUrl} disabled={locked} onChange={(event) => network.setBridgeUrl(event.target.value)} className="rounded-md border border-line bg-surface-2 px-2 py-1.5" dir="ltr" />
        </label>
        <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={config.requireChecksum} disabled={locked} onChange={(event) => patch({ requireChecksum: event.target.checked })} className="accent-accent" />التحقق من NMEA checksum</label>
        <p className="mt-2 leading-5">{lan ? "تعمل حزمة START-LAN.cmd على Windows 7 باستخدام .NET، دون Node.js. اترك نافذة الخدمة مفتوحة أثناء الربط. دليل الإعداد في docs/JRC_LAN_AR.md." : "تعمل الخدمة على الكمبيوتر المتصل بشبكة الجهاز. في التشغيل المحلي تُفتح تلقائيًا عند الاتصال؛ للتشغيل اليدوي استخدم scripts/start-network-udp.ps1. دليل الإعداد والتشخيص موجود في docs/NETWORK_UDP_AR.md."}</p>
      </details>
    </section>
  );
}
