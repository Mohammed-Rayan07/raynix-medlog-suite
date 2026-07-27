// P4 presets — driver replies.
//
// The first three are the agent's own fixtures (kept on their fixture ids, so
// the canned parser output applies exactly as in the demo). The last two are
// cockpit-local: their model output is registered through the adapter's public
// registerMockResponses API, the same call every agent demo makes.
//
// llmFixture=false means no canned parse exists, so the agent runs its real
// "reply could not be understood" path instead of guessing a trip status.
import type { PresetWire } from './types';

export interface ReplyPreset extends PresetWire {
  tripId: string;
  driverId: string;
}

export const p4Presets: ReplyPreset[] = [
  {
    id: 'reply-301',
    label: { en: 'AR · on the way', ar: 'عربي · في الطريق' },
    language: 'ar',
    channel: 'whatsapp',
    tripId: 'TRIP-301',
    driverId: 'DRV-11',
    body: 'في الطريق الحين، أوصل العيادة خلال ٢٠ دقيقة إن شاء الله',
    receivedAt: '2026-07-12T07:55:00Z',
    llmFixture: true,
    note: {
      en: 'A normal Arabic reply. The board keeps en_route and records the check-in — no alert, no notice.',
      ar: 'رد عربي اعتيادي. تبقى الرحلة «في الطريق» ويُسجَّل الرد — دون إنذار أو إشعار.',
    },
  },
  {
    id: 'reply-302',
    label: { en: 'EN · 45 min late', ar: 'إنجليزي · تأخر ٤٥ دقيقة' },
    language: 'en',
    channel: 'whatsapp',
    tripId: 'TRIP-302',
    driverId: 'DRV-14',
    body: 'Stuck at a checkpoint on the highway, will be around 45 minutes late. Sorry',
    receivedAt: '2026-07-12T07:56:00Z',
    llmFixture: true,
    note: {
      en: 'A delay in free-form English. Sunrise Pharmacy prefers English, and this trip has a Claude-drafted notice registered — watch the outlet message.',
      ar: 'تأخير بصياغة إنجليزية حرة. صيدلية Sunrise تفضّل الإنجليزية، ولهذه الرحلة إشعار مصاغ من Claude — راقب رسالة المنشأة.',
    },
  },
  {
    id: 'reply-999',
    label: { en: 'EN · ambiguous 👍', ar: 'غامض 👍' },
    language: 'en',
    channel: 'whatsapp',
    tripId: 'TRIP-999',
    driverId: 'DRV-16',
    body: '👍',
    receivedAt: '2026-07-12T07:58:00Z',
    llmFixture: false,
    note: {
      en: 'A thumbs-up says nothing about the trip. The agent refuses to guess: the board is left alone and the coordinator is asked to call the driver.',
      ar: 'علامة الإعجاب لا تقول شيئاً عن الرحلة. يرفض الوكيل التخمين: تُترك اللوحة كما هي ويُطلب من المنسق الاتصال بالسائق.',
    },
  },
  {
    id: 'ck-reply-401',
    label: { en: 'AR · delivered', ar: 'عربي · تم التسليم' },
    language: 'ar',
    channel: 'whatsapp',
    tripId: 'TRIP-301',
    driverId: 'DRV-11',
    body: 'وصلت العيادة وسلمت الشحنة كاملة واستلم المسؤول',
    receivedAt: '2026-07-12T08:20:00Z',
    llmFixture: true,
    note: {
      en: 'Delivery confirmed in Arabic: the trip closes on the board and the driver drops off the active list.',
      ar: 'تأكيد تسليم بالعربية: تُغلق الرحلة على اللوحة ويخرج السائق من قائمة الرحلات النشطة.',
    },
  },
  {
    id: 'ck-reply-402',
    label: { en: 'EN · breakdown, 90 min', ar: 'إنجليزي · عطل ٩٠ دقيقة' },
    language: 'en',
    channel: 'whatsapp',
    tripId: 'TRIP-999',
    driverId: 'DRV-16',
    body: 'Truck broke down on the ring road, recovery is on the way, at least 90 minutes',
    receivedAt: '2026-07-12T08:25:00Z',
    llmFixture: true,
    note: {
      en: 'A long delay with no canned outlet notice registered for this trip — so the notice falls back to the bilingual template rather than being invented.',
      ar: 'تأخير طويل دون إشعار جاهز لهذه الرحلة — فيرجع الإشعار إلى القالب ثنائي اللغة بدلاً من اختلاق نص.',
    },
  },
];

/** Canned Claude output for the cockpit-local presets above. */
export const p4MockLlm: Record<string, string> = {
  'checkin_parse:ck-reply-401': JSON.stringify({
    status: 'delivered',
    delay_min: 0,
    note: 'Driver confirms the full shipment was handed over at the clinic.',
  }),
  'checkin_parse:ck-reply-402': JSON.stringify({
    status: 'delayed',
    delay_min: 90,
    note: 'Vehicle breakdown on the ring road, recovery en route.',
  }),
};
