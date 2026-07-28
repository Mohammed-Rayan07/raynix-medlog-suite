// P5 presets — consumption scenarios for the what-if panel.
//
// There is no message and no model here: a scenario is just a SKU and a daily
// rate to substitute into the consumption feed. The days of cover, the
// stock-out date and the severity that come back are computeAssessment()'s,
// and raising alerts goes through the agent's own deduping path.
export interface ConsumptionScenario {
  id: string;
  sku: string;
  /** Units per day to substitute for this SKU's ERP rate. */
  avgDailyUse: number;
  label: { en: string; ar: string };
  note: { en: string; ar: string };
}

export const p5Scenarios: ConsumptionScenario[] = [
  {
    id: 'swab-spike',
    sku: 'SKU-ALC-70',
    avgDailyUse: 120,
    label: { en: 'Swabs: usage triples', ar: 'المسحات: الاستهلاك ×٣' },
    note: {
      en: 'The demo’s escalation case. Alcohol swabs go from a comfortable amber to red, and a worsening SKU is the one case that earns a second alert.',
      ar: 'حالة التصعيد في العرض. تنتقل مسحات الكحول من برتقالي مريح إلى أحمر، والصنف المتدهور هو الحالة الوحيدة التي تستحق إنذاراً ثانياً.',
    },
  },
  {
    id: 'flu-season',
    sku: 'SKU-GZE-10',
    avgDailyUse: 45,
    label: { en: 'Gauze: flu-season demand', ar: 'الشاش: ذروة موسم الإنفلونزا' },
    note: {
      en: 'A critical item already below its reorder point, now consumed nearly twice as fast — cover halves from 3.6 days to 2 and the predicted stock-out moves a day closer.',
      ar: 'صنف حرج تحت نقطة إعادة الطلب أصلاً، ويُستهلك الآن بضعف السرعة تقريباً — تنخفض التغطية من ٣٫٦ يوم إلى يومين ويقترب تاريخ النفاد المتوقع يوماً كاملاً.',
    },
  },
  {
    id: 'theatre-block',
    sku: 'SKU-IVK-01',
    avgDailyUse: 20,
    label: { en: 'IV kits: extra theatre list', ar: 'الأطقم الوريدية: قائمة عمليات إضافية' },
    note: {
      en: 'Elective surgery added to the week. The tightest item on the board gets tighter — this is what the early warning exists to catch.',
      ar: 'إضافة عمليات اختيارية للأسبوع. الصنف الأضيق على اللوحة يزداد ضيقاً — وهذا ما وُجد الإنذار المبكر لالتقاطه.',
    },
  },
  {
    id: 'masks-feed-fixed',
    sku: 'SKU-MSK-N95',
    avgDailyUse: 25,
    label: { en: 'N95: consumption feed fixed', ar: 'الكمامات: إصلاح تغذية الاستهلاك' },
    note: {
      en: 'The data gap resolved. The moment a usable rate exists the SKU stops being an unknown and gets a real forecast — which is exactly why the gap was surfaced rather than hidden.',
      ar: 'نقص البيانات تم حله. بمجرد توفر معدل صالح يخرج الصنف من حالة «مجهول» ويحصل على تنبؤ حقيقي — ولهذا بالضبط عُرض النقص بدل إخفائه.',
    },
  },
  {
    id: 'gloves-quiet-week',
    sku: 'SKU-GLV-M',
    avgDailyUse: 12,
    label: { en: 'Gloves: quiet week', ar: 'القفازات: أسبوع هادئ' },
    note: {
      en: 'The other direction: lower demand pushes cover past three weeks and the item stays green. Not every scenario is a crisis.',
      ar: 'الاتجاه الآخر: انخفاض الطلب يمدد التغطية لأكثر من ثلاثة أسابيع ويبقى الصنف أخضر. ليست كل الحالات أزمة.',
    },
  },
];
