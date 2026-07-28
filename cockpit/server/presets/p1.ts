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
  'intent:ck-wa-103': '{"intent":"COMPLAINT","category":"other","language":"ar"}',
  'severity:ck-wa-103':
    '{"severity":"routine","reason":"Short remaining shelf life on a delivered consumable; stock is usable and no patient impact is stated."}',
  'respond:ck-wa-103':
    'شكراً لإبلاغنا. تم فتح تذكرة بخصوص تواريخ الصلاحية القصيرة في شحنتكم الأخيرة، وسيراجع فريق الجودة أرقام التشغيلات مع المستودع ويؤكد لكم خلال يوم العمل إمكانية الاستبدال بكمية ذات صلاحية أطول.',

  'intent:ck-wa-104': '{"intent":"COMPLAINT","category":"wrong_item","language":"en"}',
  'severity:ck-wa-104':
    '{"severity":"critical","reason":"Sterile IV sets arrived with damaged packaging — sterility cannot be assured, so patient safety is at risk."}',
  'respond:ck-wa-104':
    'Thank you for flagging this immediately, and we are sorry. A ticket has been raised for the IV administration sets that arrived with torn outer packaging on this delivery. Please quarantine the affected cartons and do not use them; our operations lead has been notified and will confirm the replacement and collection today.',

  'intent:ck-em-105': '{"intent":"FAQ_STATUS","category":"","language":"en"}',
  'respond:ck-em-105':
    'Thank you for asking. To raise an urgent case, mark the message URGENT and include the affected order or invoice number — critical cases such as patient impact, safety or cold-chain issues are escalated to a human manager immediately, and you will get an acknowledgement while the escalation is in progress.',

  'intent:ck-wa-106': '{"intent":"FAQ_STATUS","category":"","language":"en"}',
  // The KB has nothing on frozen storage. The responder is instructed to answer
  // only from the snippets it is given, so the honest output is to say what is
  // not covered and hand the specifics to a human — not to invent a policy.
  'respond:ck-wa-106':
    'Thank you for asking. Our published service information covers order status, delivery windows, replacements and shortages — it does not cover frozen storage at minus 70 degrees, so we cannot confirm that capability here. Your question has been passed to our operations team, who will come back to you with a definite answer on ultra-cold storage and the conditions we can commit to.',

  'intent:ck-wa-107': '{"intent":"OTHER","category":"","language":"ar"}',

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
    id: 'ck-wa-103',
    label: { en: 'AR · short shelf life', ar: 'عربي · صلاحية قصيرة' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500555666',
    name: 'مستوصف الشفاء — الدمام',
    body: 'استلمنا الشحنة اليوم بس تاريخ الصلاحية بعد شهرين بس. عادة تكون سنة على الأقل، نحتاج بديل بصلاحية أطول.',
    receivedAt: '2026-07-12T06:20:00Z',
    llmFixture: true,
    note: {
      en: 'A quality complaint with no immediate patient impact: ticket opened, answered in Arabic, graded routine — not everything is an emergency.',
      ar: 'شكوى جودة دون تأثير مباشر على المرضى: تُفتح تذكرة ويكون الرد بالعربية بتصنيف اعتيادي — ليس كل شيء طارئاً.',
    },
  },
  {
    id: 'ck-wa-104',
    label: { en: 'EN · damaged sterile packs', ar: 'إنجليزي · عبوات معقمة تالفة' },
    language: 'en',
    channel: 'whatsapp',
    from: '+966500777888',
    name: 'City Care Clinic — Khobar',
    body: 'Two cartons of IV administration sets arrived with the outer packaging torn open. We cannot confirm sterility and we have infusions scheduled this afternoon.',
    receivedAt: '2026-07-12T06:40:00Z',
    llmFixture: true,
    note: {
      en: 'Critical over WhatsApp, in English: sterility cannot be assured, so the desk escalates to a human manager rather than promising a fix.',
      ar: 'حالة حرجة عبر واتساب بالإنجليزية: لا يمكن ضمان التعقيم، فيُصعّد المكتب لمدير بشري بدلاً من الوعد بحل.',
    },
  },
  {
    id: 'ck-em-105',
    label: { en: 'EN email · how to escalate?', ar: 'بريد إنجليزي · كيف نصعّد؟' },
    language: 'en',
    channel: 'email',
    from: 'orders@sunrise-pharmacy.example.sa',
    name: 'Sunrise Pharmacy Orders',
    subject: 'How do we flag an urgent case?',
    body: 'Hello, what is the correct way to raise an urgent issue with your desk so it reaches a person quickly? We want to brief our night staff.',
    receivedAt: '2026-07-12T05:50:00Z',
    llmFixture: true,
    note: {
      en: 'A policy question that the knowledge base covers: answered from the KB with no ticket at all.',
      ar: 'سؤال عن السياسات تغطيه قاعدة المعرفة: يُجاب منها دون فتح أي تذكرة.',
    },
  },
  {
    id: 'ck-wa-106',
    label: { en: 'EN · not in the KB', ar: 'إنجليزي · غير مغطى بالمعرفة' },
    language: 'en',
    channel: 'whatsapp',
    from: '+966500333444',
    name: 'Sunrise Pharmacy — Jeddah',
    body: 'Can you keep frozen vaccines at minus 70 degrees in your warehouse for us until December?',
    receivedAt: '2026-07-12T06:05:00Z',
    llmFixture: true,
    note: {
      en: 'A question the knowledge base has no article for. The retrieval is loose, so it still hands the responder the nearest articles — and the reply says plainly what is not covered and passes the specifics to a human instead of inventing a cold-storage policy.',
      ar: 'سؤال لا تغطيه قاعدة المعرفة. الاسترجاع متساهل فيمرر أقرب المقالات للمجيب — ويقول الرد بوضوح ما هو غير مغطى ويحوّل التفاصيل لموظف بشري بدلاً من اختراع سياسة تخزين مجمّد.',
    },
  },
  {
    id: 'ck-wa-107',
    label: { en: 'AR · thank-you note', ar: 'عربي · رسالة شكر' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500111222',
    name: 'Al-Noor Clinic — Riyadh',
    body: 'شكراً جزيلاً للمندوب، وصل قبل الموعد والتعامل كان ممتاز. الله يعطيكم العافية.',
    receivedAt: '2026-07-12T06:15:00Z',
    llmFixture: true,
    note: {
      en: 'Neither a complaint nor a question. The desk classifies it as OTHER and still opens a tracked ticket so a human sees it — nothing is silently dropped.',
      ar: 'ليست شكوى ولا سؤالاً. يصنّفها المكتب كـ«أخرى» ويفتح تذكرة متابَعة ليراها موظف — لا شيء يُهمل بصمت.',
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
  {
    id: 'ck-wa-198',
    label: { en: 'AR · one-word “when?”', ar: 'عربي · «متى؟» فقط' },
    language: 'ar',
    channel: 'whatsapp',
    from: '+966500555666',
    name: 'مستوصف الشفاء — الدمام',
    body: 'متى؟',
    receivedAt: '2026-07-12T06:50:00Z',
    llmFixture: false,
    note: {
      en: 'The same cautious path, in Arabic: with nothing to classify the desk acknowledges in the customer’s language and hands the message to a human.',
      ar: 'المسار الاحترازي نفسه بالعربية: لا شيء يمكن تصنيفه، فيرد المكتب بلغة العميل ويحوّل الرسالة لموظف بشري.',
    },
  },
];
