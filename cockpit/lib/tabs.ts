// The eight agent tabs. Labels and one-line descriptions are bilingual; each
// description says what the agent actually does, in operator language.
import {
  ClipboardCheck,
  FileText,
  Headset,
  Radio,
  Receipt,
  Siren,
  TrendingDown,
  Truck,
  type LucideIcon,
} from 'lucide-react';

export type TabId = 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8';

export interface TabMeta {
  id: TabId;
  code: string;
  icon: LucideIcon;
  label: { en: string; ar: string };
  name: { en: string; ar: string };
  description: { en: string; ar: string };
}

export const TABS: TabMeta[] = [
  {
    id: 'p1',
    code: 'P1',
    icon: Headset,
    label: { en: 'Desk', ar: 'المكتب' },
    name: { en: 'Complaint & Delivery Desk', ar: 'مكتب الشكاوى والتسليم' },
    description: {
      en: 'Answers WhatsApp and email in Arabic or English, opens tickets, and escalates the critical ones to a human.',
      ar: 'يجيب على واتساب والبريد بالعربية أو الإنجليزية، ويفتح التذاكر، ويُصعّد الحالات الحرجة لموظف بشري.',
    },
  },
  {
    id: 'p2',
    code: 'P2',
    icon: Receipt,
    label: { en: 'Invoices', ar: 'الفواتير' },
    name: { en: 'Invoice Matching', ar: 'مطابقة الفواتير' },
    description: {
      en: 'Reads each supplier invoice and matches it against the purchase order and goods receipt — clears the clean ones, queues the rest.',
      ar: 'يقرأ فاتورة كل مورّد ويطابقها مع أمر الشراء وإشعار الاستلام — يعتمد السليمة ويحوّل الباقي للمراجعة.',
    },
  },
  {
    id: 'p3',
    code: 'P3',
    icon: FileText,
    label: { en: 'Reports', ar: 'التقارير' },
    name: { en: 'Report Builder', ar: 'منشئ التقارير' },
    description: {
      en: 'Builds and sends the daily operations report, plus the month-end summary on the last day of the month.',
      ar: 'ينشئ ويرسل تقرير العمليات اليومي، وملخص نهاية الشهر في آخر يوم من الشهر.',
    },
  },
  {
    id: 'p4',
    code: 'P4',
    icon: Truck,
    label: { en: 'Check-in', ar: 'المتابعة' },
    name: { en: 'Driver Check-in & Delay', ar: 'متابعة السائقين والتأخير' },
    description: {
      en: 'Messages every driver on the road, reads their reply, and warns the outlet when a delivery is running late.',
      ar: 'يراسل كل سائق على الطريق، ويقرأ ردّه، وينبّه المنشأة عند تأخر التسليم.',
    },
  },
  {
    id: 'p5',
    code: 'P5',
    icon: TrendingDown,
    label: { en: 'Stock-out', ar: 'نفاد المخزون' },
    name: { en: 'Stock-Out Early-Warning', ar: 'الإنذار المبكر لنفاد المخزون' },
    description: {
      en: 'Works out how many days of cover each item has left and alerts procurement before it runs out.',
      ar: 'يحسب عدد أيام التغطية المتبقية لكل صنف وينبّه المشتريات قبل النفاد.',
    },
  },
  {
    id: 'p6',
    code: 'P6',
    icon: Radio,
    label: { en: 'Live status', ar: 'الحالة المباشرة' },
    name: { en: 'Live Stock & Delivery Status', ar: 'حالة المخزون والتسليم المباشرة' },
    description: {
      en: 'Plugs into the desk so "where is my order?" is answered from live delivery and stock records — or handed to a human.',
      ar: 'يُضاف إلى المكتب ليجيب على «وين طلبي؟» من سجلات التسليم والمخزون الحقيقية — أو يحوّلها لموظف بشري.',
    },
  },
  {
    id: 'p7',
    code: 'P7',
    icon: ClipboardCheck,
    label: { en: 'Pre-audit', ar: 'ما قبل التفتيش' },
    name: { en: 'Pre-Audit Prep', ar: 'التحضير للتفتيش' },
    description: {
      en: 'Compiles the SFDA audit pack from the document repository and flags anything missing or expiring before the audit date.',
      ar: 'يجمّع ملف تفتيش الهيئة من مستودع المستندات ويحدد كل ناقص أو منتهٍ قبل تاريخ التفتيش.',
    },
  },
  {
    id: 'p8',
    code: 'P8',
    icon: Siren,
    label: { en: 'Recalls', ar: 'الاستدعاءات' },
    name: { en: 'Recall & Acknowledgement Tracker', ar: 'متابعة الاستدعاء والتأكيدات' },
    description: {
      en: 'Sends a product recall to every affected outlet and chases whoever has not confirmed before the regulatory deadline.',
      ar: 'يرسل استدعاء المنتج لكل منشأة متأثرة ويتابع من لم يؤكد قبل الموعد النظامي.',
    },
  },
];

export const tabById = (id: TabId): TabMeta => {
  const found = TABS.find((tab) => tab.id === id);
  if (found === undefined) throw new Error(`Unknown tab ${id}`);
  return found;
};
