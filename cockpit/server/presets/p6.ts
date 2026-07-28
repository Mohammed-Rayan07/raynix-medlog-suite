// P6 presets — the status queries the agent's own fixtures carry
// (agents/06-live-status/fixtures/status_inbound.json), annotated.
//
// ls-msg-000 and ls-msg-001 are the same question twice by design: the first
// is asked with the desk alone, the second with the live-status tool plugged
// in, which is the before/after story. They need distinct ids because the desk
// deduplicates messages it has already handled.
import type { PresetWire } from './types';

export interface StatusPreset extends PresetWire {
  /** The outlet the desk resolves the sender to (contacts fixture). */
  outletName: string;
  /** Ask this one with the desk alone — the "before" half of the pair. */
  withoutTool?: boolean;
}

export const p6Presets: StatusPreset[] = [
  {
    id: 'ls-msg-000',
    label: { en: 'EN · trip status (desk alone)', ar: 'حالة الرحلة (المكتب وحده)' },
    language: 'en',
    channel: 'whatsapp',
    body: 'Any update on TRIP-302 please?',
    from: '+966500333444',
    name: 'Sunrise Pharmacy — Jeddah',
    outletName: 'Sunrise Pharmacy — Jeddah',
    receivedAt: '2026-07-12T08:50:00Z',
    llmFixture: true,
    withoutTool: true,
    note: {
      en: 'The "before" half: the desk has no live data source, so it opens a ticket and routes the question to a human rather than answering it.',
      ar: 'النصف «قبل»: لا مصدر بيانات مباشر لدى المكتب، فيفتح تذكرة ويحوّل السؤال لموظف بدلاً من الإجابة.',
    },
  },
  {
    id: 'ls-msg-001',
    label: { en: 'EN · trip status (tool on)', ar: 'حالة الرحلة (الأداة مفعّلة)' },
    language: 'en',
    channel: 'whatsapp',
    body: 'Any update on TRIP-302 please?',
    from: '+966500333444',
    name: 'Sunrise Pharmacy — Jeddah',
    outletName: 'Sunrise Pharmacy — Jeddah',
    receivedAt: '2026-07-12T08:55:00Z',
    llmFixture: true,
    note: {
      en: 'The same question with the tool plugged in: the trip reference is resolved against the delivery records and the answer cites the real status and ETA.',
      ar: 'السؤال نفسه مع تفعيل الأداة: يُطابق رقم الرحلة مع سجلات التسليم ويستشهد الرد بالحالة والموعد الحقيقيين.',
    },
  },
  {
    id: 'ls-msg-002',
    label: { en: 'AR · “when does our shipment arrive?”', ar: 'عربي · «متى توصل شحنتنا؟»' },
    language: 'ar',
    channel: 'whatsapp',
    body: 'متى توصل شحنتنا اليوم؟',
    from: '+966500111222',
    name: 'Al-Noor Clinic — Riyadh',
    outletName: 'Al-Noor Clinic — Riyadh',
    receivedAt: '2026-07-12T08:20:00Z',
    llmFixture: true,
    note: {
      en: 'No reference quoted at all: the lookup matches the sender’s own outlet to today’s trips and answers in Arabic.',
      ar: 'لا يوجد رقم مرجعي: يطابق البحث منشأة المرسل مع رحلات اليوم ويجيب بالعربية.',
    },
  },
  {
    id: 'ls-msg-003',
    label: { en: 'EN · stock, low', ar: 'إنجليزي · مخزون منخفض' },
    language: 'en',
    channel: 'email',
    subject: 'Sterile gauze availability',
    body: 'Do you have sterile gauze in stock? We need 20 boxes urgently.',
    from: 'orders@sunrise-pharmacy.example.sa',
    name: 'Sunrise Pharmacy Orders',
    outletName: 'Sunrise Pharmacy — Jeddah',
    receivedAt: '2026-07-12T09:05:00Z',
    llmFixture: true,
    note: {
      en: 'Gauze is below its reorder level. The answer says "limited stock" with the real number instead of promising 20 boxes.',
      ar: 'الشاش تحت حد إعادة الطلب. يقول الرد «كمية محدودة» بالرقم الحقيقي بدلاً من الوعد بعشرين علبة.',
    },
  },
  {
    id: 'ls-msg-004',
    label: { en: 'AR · stock, available', ar: 'عربي · مخزون متوفر' },
    language: 'ar',
    channel: 'whatsapp',
    body: 'هل القفازات متوفرة عندكم حالياً؟',
    from: '+966500555666',
    name: 'مستوصف الشفاء — الدمام',
    outletName: 'مستوصف الشفاء — الدمام',
    receivedAt: '2026-07-12T09:10:00Z',
    llmFixture: true,
    note: {
      en: 'The Arabic product word "قفازات" maps to the glove SKU through the bilingual term list — content, not code.',
      ar: 'كلمة «قفازات» تُربط برمز القفازات عبر قائمة المصطلحات ثنائية اللغة — محتوى لا كود.',
    },
  },
  {
    id: 'ls-msg-005',
    label: { en: 'EN · order ref (no API)', ar: 'إنجليزي · رقم طلب بلا واجهة' },
    language: 'en',
    channel: 'whatsapp',
    body: 'Where is order SO-9999? It was due this morning.',
    from: '+966500777888',
    name: 'City Care Clinic — Khobar',
    outletName: 'City Care Clinic — Khobar',
    receivedAt: '2026-07-12T09:15:00Z',
    llmFixture: true,
    note: {
      en: 'Sales-order references have no live endpoint, so the tool declines the whole query and the desk’s own safe path answers instead.',
      ar: 'أرقام أوامر البيع بلا واجهة مباشرة، فترفض الأداة الاستعلام كاملاً ويتولى مسار المكتب الآمن الرد.',
    },
  },
  {
    id: 'ls-msg-006',
    label: { en: 'EN · delivery + stock', ar: 'إنجليزي · تسليم ومخزون' },
    language: 'en',
    channel: 'whatsapp',
    body: 'Is TRIP-301 still arriving today? And do you have alcohol swabs available?',
    from: '+966500111222',
    name: 'Al-Noor Clinic — Riyadh',
    outletName: 'Al-Noor Clinic — Riyadh',
    receivedAt: '2026-07-12T09:20:00Z',
    llmFixture: true,
    note: {
      en: 'Two questions in one message: the lookup resolves both kinds and the reply covers the trip and the item together.',
      ar: 'سؤالان في رسالة واحدة: يحل البحث النوعين ويغطي الرد الرحلة والصنف معاً.',
    },
  },
];
