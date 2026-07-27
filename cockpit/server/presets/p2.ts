// P2 presets — annotations for the invoice documents the agent really ingests
// from agents/02-invoice-matching/fixtures/invoices/.
//
// Every note describes the DOCUMENT (what the paper says) and never the verdict:
// the match status, the exact variance and the line-level discrepancies all come
// back from the agent's own parse + 3-way match at run time.
export interface DocNote {
  label: { en: string; ar: string };
  note: { en: string; ar: string };
}

export const p2DocNotes: Record<string, DocNote> = {
  'INV-7001': {
    label: { en: 'Gloves · PO-5521', ar: 'قفازات · PO-5521' },
    note: {
      en: 'Gulf Medical: 50 boxes of surgical gloves billed at SAR 85.00 against PO-5521, which was fully received on GRN-9002.',
      ar: 'الخليج الطبية: ٥٠ علبة قفازات جراحية بسعر ٨٥٫٠٠ ريال على أمر الشراء PO-5521، المستلم بالكامل بإشعار GRN-9002.',
    },
  },
  'INV-7002': {
    label: { en: 'Gauze · price note', ar: 'شاش · ملاحظة سعر' },
    note: {
      en: 'Riyadh Pharma: gauze billed at SAR 34.00 a box with the note "price adjusted per July supplier list". PO-5522 carries SAR 32.50.',
      ar: 'الرياض فارما: شاش بسعر ٣٤٫٠٠ ريال للعلبة مع ملاحظة «تم تعديل السعر حسب قائمة يوليو». أمر الشراء PO-5522 يحمل ٣٢٫٥٠ ريال.',
    },
  },
  'INV-7003': {
    label: { en: 'IV kits · partial delivery', ar: 'أطقم وريدية · تسليم جزئي' },
    note: {
      en: 'Gulf Medical: 40 IV cannulation kits billed against PO-5523. The delivery note says "partial delivery"; GRN-9003 records 30 received.',
      ar: 'الخليج الطبية: ٤٠ طقم قسطرة وريدية على أمر الشراء PO-5523. ملاحظة التسليم تقول «تسليم جزئي»، وإشعار GRN-9003 يسجل استلام ٣٠.',
    },
  },
  'INV-7004': {
    label: { en: 'N95 · not shipped yet', ar: 'كمامات · لم تُشحن بعد' },
    note: {
      en: 'Al-Faisal: 60 boxes of N95 masks billed while the document itself says shipping is "pending carrier pickup".',
      ar: 'الفيصل: ٦٠ علبة كمامات N95 مفوترة، والمستند نفسه يقول إن الشحن «بانتظار استلام الناقل».',
    },
  },
  'INV-7005': {
    label: { en: 'Syringes · unknown PO', ar: 'محاقن · أمر شراء غير معروف' },
    note: {
      en: 'Desert Medical: syringes billed against PO-9999 — a purchase-order reference that does not exist in the ERP fixture.',
      ar: 'الصحراء الطبية: محاقن مفوترة على أمر الشراء PO-9999 — مرجع غير موجود في بيانات نظام تخطيط الموارد.',
    },
  },
  'INV-7999': {
    label: { en: 'Corrupt scan', ar: 'مسح تالف' },
    note: {
      en: 'A scanned PDF whose OCR output is binary noise. No canned parser output exists for it, so the agent runs its real "unparseable document" guard.',
      ar: 'مستند ممسوح ناتج التعرف الضوئي فيه بيانات غير مقروءة. لا توجد مخرجات محلّل جاهزة له، فيعمل الوكيل بحاجزه الحقيقي للمستندات غير القابلة للقراءة.',
    },
  },
};
