// Composer presets for P1.
//
// Six of them are the suite's own inbound fixtures (shared/fixtures/*_inbound
// .json), which already have canned Claude output in the agent's
// llm_responses.json. Three more are cockpit-local, and their canned model
// output is registered through llm.registerMockResponses — the same public API
// every agent uses for its own fixtures. The agent logic (classification
// handling, ticketing, severity routing, escalation, KB grounding) is untouched
// and real; only the model's reply is a fixture, exactly as in MODE=mock.
//
// The last preset deliberately has NO canned output: it shows the desk's real
// cautious path when the model cannot classify a message.
import type { PresetWire } from './types';

/** Canned model output for the cockpit-local presets (mock mode only). */
export const p1MockLlm: Record<string, string> = {
  'intent:ck-wa-101': '{"intent":"COMPLAINT","category":"other","language":"ar"}',
  'severity:ck-wa-101':
    '{"severity":"critical","reason":"Cold-chain breach reported on a temperature-sensitive shipment — product safety and patient impact at risk."}',
  'respond:ck-wa-101':
    'نعتذر بشدة عن هذا الأمر. تم فتح تذكرة عاجلة بخصوص شحنة الأنسولين التي وصلت بدرجة حرارة غير مطابقة، وتم تصعيدها فوراً لمسؤول العمليات. نرجو عدم صرف الكمية وعزلها حتى يتواصل معكم فريقنا خلال وقت قصير لترتيب الاستبدال.',

  'intent:ck-em-102': '{"intent":"COMPLAINT","category":"short_excess","language":"en"}',
  'severity:ck-em-102':
    '{"severity":"routine","reason":"Short shipment on a non-critical consumable with replacement requested; no stated patient impact."}',
  'respond:ck-em-102':
    'Thank you for the detailed note, and we are sorry the shipment arrived short. A ticket has been opened for the 3 missing boxes of alcohol swabs against SO-1062. Our team is reconciling the quantity against the dispatch records and will confirm the replacement delivery slot with you today.',
};

export const p1Presets: PresetWire[] = [
  {
    id: 'wa-msg-001',
    label: { en: 'AR · where is my order?', ar: 'عربي · وين طلبي؟' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500111222',
    name: 'Al-Noor Clinic — Riyadh',
    body: 'وين طلبي؟ المفروض يوصل اليوم الصباح، رقم الطلب SO-1043',
    receivedAt: '2026-07-12T06:45:00Z',
    llmFixture: true,
    note: {
      en: 'A status question. The desk answers from the knowledge base — no ticket needed.',
      ar: 'سؤال عن حالة الطلب. يجيب المكتب من قاعدة المعرفة — دون فتح تذكرة.',
    },
  },
  {
    id: 'wa-msg-002',
    label: { en: 'EN · wrong item received', ar: 'إنجليزي · صنف خاطئ' },
    language: 'en',
    channel: 'whatsapp',
    from: '+966500333444',
    name: 'Sunrise Pharmacy — Jeddah',
    body: 'We received the wrong item in order SO-1038 — we ordered surgical gloves size M but got size S. We need a replacement urgently before Sunday’s clinic day.',
    receivedAt: '2026-07-12T07:02:00Z',
    llmFixture: true,
    note: {
      en: 'A complaint: the desk opens a ticket, replies with the replacement policy, and grades severity as routine.',
      ar: 'شكوى: يفتح المكتب تذكرة، ويرد بسياسة الاستبدال، ويصنّف الأهمية كاعتيادية.',
    },
  },
  {
    id: 'wa-msg-003',
    label: { en: 'AR · short shipment', ar: 'عربي · شحنة ناقصة' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500555666',
    name: 'مستوصف الشفاء — الدمام',
    body: 'الشحنة وصلت ناقصة صندوقين شاش معقم من أصل ١٠ صناديق، رقم الفاتورة INV-2207. نرجو التعويض بأسرع وقت.',
    receivedAt: '2026-07-12T07:15:00Z',
    llmFixture: true,
    note: {
      en: 'Arabic complaint about a shortage — ticket opened, answered in Arabic.',
      ar: 'شكوى بالعربية عن نقص في الكمية — تُفتح تذكرة ويكون الرد بالعربية.',
    },
  },
  {
    id: 'wa-msg-004',
    label: { en: 'EN · delivery hours (Eid)', ar: 'إنجليزي · مواعيد التسليم' },
    language: 'en',
    channel: 'whatsapp',
    from: '+966500777888',
    name: 'City Care Clinic — Khobar',
    body: 'What are your delivery hours during Eid week? We want to schedule a large order.',
    receivedAt: '2026-07-11T22:30:00Z',
    llmFixture: true,
    note: {
      en: 'A policy question answered from the knowledge base.',
      ar: 'سؤال عن السياسات يُجاب من قاعدة المعرفة.',
    },
  },
  {
    id: 'em-msg-001',
    label: { en: 'EN email · late, CRITICAL', ar: 'بريد إنجليزي · تأخير حرج' },
    language: 'en',
    channel: 'email',
    from: 'procurement@alnoor-clinic.example.sa',
    name: 'Al-Noor Clinic Procurement',
    subject: 'Late delivery — PO-5521',
    body: 'Dear team, our order against PO-5521 (surgical gloves) is now two days late. We are running low and have procedures scheduled. Please confirm a delivery date today.',
    receivedAt: '2026-07-12T05:20:00Z',
    llmFixture: true,
    note: {
      en: 'Procedures are scheduled and stock is low, so the desk grades this critical and escalates it to a human manager.',
      ar: 'هناك عمليات مجدولة والمخزون منخفض، فيصنّف المكتب الحالة كحرجة ويُصعّدها لمدير بشري.',
    },
  },
  {
    id: 'em-msg-002',
    label: { en: 'AR email · order status', ar: 'بريد عربي · حالة الطلب' },
    language: 'ar',
    channel: 'email',
    from: 'admin@alshifa-center.example.sa',
    name: 'مركز الشفاء الطبي',
    subject: 'استفسار عن حالة الطلب',
    body: 'السلام عليكم، نرجو تزويدنا بحالة الطلب SO-1051 وموعد التسليم المتوقع. شكراً لكم.',
    receivedAt: '2026-07-12T06:10:00Z',
    llmFixture: true,
    note: {
      en: 'Arabic email, answered in Arabic on the same channel it arrived on.',
      ar: 'بريد بالعربية، والرد بالعربية على القناة نفسها التي وصل منها.',
    },
  },
  {
    id: 'ck-wa-101',
    label: { en: 'AR · cold-chain breach', ar: 'عربي · اختلال سلسلة التبريد' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500111222',
    name: 'Al-Noor Clinic — Riyadh',
    body: 'الأنسولين وصل اليوم والثلج ذايب ودرجة الحرارة داخل الصندوق ١٤ مئوية. ما نقدر نصرفه للمرضى، نبي حل الآن.',
    receivedAt: '2026-07-12T06:55:00Z',
    llmFixture: true,
    note: {
      en: 'A critical Arabic complaint: temperature-sensitive product, patient impact — escalated to a human, in Arabic.',
      ar: 'شكوى عربية حرجة: منتج حساس للحرارة وتأثير على المرضى — تُصعّد لموظف بشري، بالعربية.',
    },
  },
  {
    id: 'ck-em-102',
    label: { en: 'EN email · short by 3 boxes', ar: 'بريد إنجليزي · نقص ٣ صناديق' },
    language: 'en',
    channel: 'email',
    from: 'orders@sunrise-pharmacy.example.sa',
    name: 'Sunrise Pharmacy Orders',
    subject: 'Short shipment on SO-1062',
    body: 'Good morning, the delivery against SO-1062 arrived this morning with 7 boxes of alcohol swabs instead of the 10 we ordered. Please arrange the missing 3 boxes with the next run and confirm.',
    receivedAt: '2026-07-12T06:30:00Z',
    llmFixture: true,
    note: {
      en: 'Routine shortage by email — ticket opened, replacement acknowledged, no escalation.',
      ar: 'نقص اعتيادي عبر البريد — تُفتح تذكرة ويُقر بالاستبدال دون تصعيد.',
    },
  },
  {
    id: 'ck-wa-199',
    label: { en: 'EN · ambiguous 👍', ar: 'غير واضح 👍' },
    language: 'en',
    channel: 'whatsapp',
    from: '+966500999000',
    name: 'Unknown Sender',
    body: '👍',
    llmFixture: false,
    note: {
      en: 'Nothing to classify. The desk never guesses: it sends a safe acknowledgement and opens a ticket for a human.',
      ar: 'لا شيء يمكن تصنيفه. لا يخمّن المكتب أبداً: يرسل إشعاراً آمناً ويفتح تذكرة لموظف بشري.',
    },
  },
];
