// UI copy in both languages. Every string the cockpit chrome shows lives here
// so the AR/EN toggle (and full RTL) covers the whole interface, not just the
// agent messages.
import type { Language } from './types';

type Pair = { en: string; ar: string };

export const copy = {
  suiteTitle: {
    en: 'Raynix Suite — Medical-Logistics AI Cockpit',
    ar: 'منصة رينكس — قمرة قيادة الذكاء الاصطناعي للخدمات اللوجستية الطبية',
  },
  mockBadge: { en: 'MOCK MODE — synthetic data', ar: 'وضع المحاكاة — بيانات اصطناعية' },
  mockTooltip: {
    en: 'Every screen is driven by the real agents running on synthetic fixtures. No patient or client data, no live keys, no outbound calls.',
    ar: 'كل الشاشات تعمل بالوكلاء الحقيقيين على بيانات اصطناعية. لا بيانات مرضى أو عملاء، ولا مفاتيح حقيقية، ولا اتصالات خارجية.',
  },
  mock: { en: 'Mock', ar: 'محاكاة' },
  live: { en: 'Live', ar: 'مباشر' },
  liveDisabled: { en: 'configure .env to enable', ar: 'اضبط ملف .env للتفعيل' },
  speed: { en: 'Speed', ar: 'السرعة' },
  simClock: { en: 'Simulated clock', ar: 'الساعة المحاكاة' },
  simClockTooltip: {
    en: 'The synthetic fixtures are dated 2026-07-12, so the cockpit passes this timestamp to the agents as "now" — exactly as the demo scripts do.',
    ar: 'البيانات الاصطناعية مؤرخة 2026-07-12، لذا تمرر القمرة هذا التوقيت للوكلاء كـ«الآن» — كما تفعل سكربتات العرض.',
  },
  language: { en: 'Language', ar: 'اللغة' },

  // Actions
  send: { en: 'Send', ar: 'إرسال' },
  runCycle: { en: 'Run cycle', ar: 'تشغيل الدورة' },
  preview: { en: 'Preview (no send)', ar: 'معاينة (بدون إرسال)' },
  reset: { en: 'Reset', ar: 'تصفير' },
  seed: { en: 'Seed data', ar: 'تهيئة البيانات' },
  running: { en: 'Working…', ar: 'قيد التنفيذ…' },
  clear: { en: 'Clear', ar: 'مسح' },
  preset: { en: 'Preset message', ar: 'رسالة جاهزة' },
  custom: { en: 'Write your own', ar: 'اكتب رسالتك' },
  channel: { en: 'Channel', ar: 'القناة' },
  whatsapp: { en: 'WhatsApp', ar: 'واتساب' },
  email: { en: 'Email', ar: 'البريد' },
  outlet: { en: 'Outlet', ar: 'المنشأة' },

  // Panels
  liveFeed: { en: 'Live event feed', ar: 'تدفق الأحداث المباشر' },
  agentTrace: { en: 'Agent trace', ar: 'سجل الوكيل' },
  noEvents: { en: 'No events yet — run something.', ar: 'لا أحداث بعد — شغّل عملية.' },
  agentLatency: { en: 'agent latency', ar: 'زمن استجابة الوكيل' },
  kpiEventsLogged: { en: 'KPI events', ar: 'حدث مؤشر' },
  messagesSent: { en: 'messages sent', ar: 'رسالة مُرسلة' },
  realCall: { en: 'real agent call', ar: 'نداء حقيقي للوكيل' },
  analysing: { en: 'agent analysing…', ar: 'الوكيل يحلل…' },
  sent: { en: 'Sent', ar: 'تم الإرسال' },
  attachment: { en: 'attachment', ar: 'مرفق' },

  // Honesty chips
  llmFixture: { en: 'canned LLM fixture', ar: 'مخرجات نموذج جاهزة' },
  llmFixtureTip: {
    en: 'MODE=mock: this message has deterministic Claude output registered for it, so the agent runs its full classify-and-draft path.',
    ar: 'وضع المحاكاة: لهذه الرسالة مخرجات محددة مسبقاً من Claude، فيعمل الوكيل بمسار التصنيف والصياغة الكامل.',
  },
  cautiousPath: { en: 'cautious path', ar: 'المسار الاحترازي' },
  cautiousPathTip: {
    en: 'MODE=mock has no canned model output for free text, so the agent falls back to its real human-handoff path instead of inventing an answer.',
    ar: 'لا توجد مخرجات نموذج جاهزة للنص الحر في وضع المحاكاة، فيتحول الوكيل لمساره الحقيقي بتحويل الحالة لموظف بشري بدلاً من اختلاق إجابة.',
  },
  noWrite: { en: 'nothing written, nothing sent', ar: 'دون كتابة أو إرسال' },
  noWriteTip: {
    en: 'This action runs the agent’s own read path only — it creates no records, sends no messages and logs no KPI events, so you can replay it freely.',
    ar: 'هذا الإجراء يشغّل مسار القراءة الخاص بالوكيل فقط — لا ينشئ سجلات ولا يرسل رسائل ولا يسجل مؤشرات، فيمكن تكراره بحرية.',
  },
  toolProcessTip: {
    en: 'Plugging P6 into the desk is one-way — there is no unregister. So "desk alone" runs in the bridge process, which never registers it, and "plug-in on" runs in a fresh process that does. Both are the real desk.',
    ar: 'إضافة P6 إلى المكتب طريق باتجاه واحد — لا يمكن إلغاؤها. لذا يعمل «المكتب وحده» في عملية الجسر التي لا تُفعّلها أبداً، ويعمل «الأداة مفعّلة» في عملية جديدة تُفعّلها. كلاهما المكتب الحقيقي.',
  },
  templateNotice: { en: 'bilingual template', ar: 'قالب ثنائي اللغة' },
  templateNoticeTip: {
    en: 'No canned notice is registered for this trip in MODE=mock, so the agent sends its bilingual template — and it checks the drafted text is in the outlet’s language before sending either way.',
    ar: 'لا يوجد إشعار جاهز لهذه الرحلة في وضع المحاكاة، فيرسل الوكيل قالبه ثنائي اللغة — وهو يتحقق أصلاً من لغة النص قبل الإرسال في الحالتين.',
  },
  fallbackNarrative: { en: 'deterministic fallback', ar: 'نص بديل محدد' },
  fallbackNarrativeTip: {
    en: 'No canned narrative is registered for this section in MODE=mock, so the agent ships the report with its deterministic pointer to the table instead of inventing prose.',
    ar: 'لا يوجد نص جاهز لهذا القسم في وضع المحاكاة، فيصدر الوكيل التقرير بإشارة محددة إلى الجدول بدلاً من اختلاق نص.',
  },

  // Status vocabulary
  critical: { en: 'critical', ar: 'حرج' },
  routine: { en: 'routine', ar: 'اعتيادي' },
  open: { en: 'open', ar: 'مفتوحة' },
  escalated: { en: 'escalated', ar: 'مُصعّدة' },
  resolved: { en: 'resolved', ar: 'مُغلقة' },
  pending: { en: 'pending', ar: 'قيد الانتظار' },
  ok: { en: 'OK', ar: 'سليم' },
  dueToday: { en: 'due today', ar: 'مستحق اليوم' },
  notDue: { en: 'not due today', ar: 'غير مستحق اليوم' },

  bridgeDown: { en: 'Agent bridge unavailable', ar: 'جسر الوكلاء غير متاح' },
} satisfies Record<string, Pair>;

export type CopyKey = keyof typeof copy;

export function t(lang: Language, key: CopyKey): string {
  return copy[key][lang];
}

/** Pick the right half of any bilingual pair. */
export function pick(lang: Language, pair: Pair | undefined): string {
  return pair === undefined ? '' : pair[lang];
}

export const isRtl = (lang: Language): boolean => lang === 'ar';
