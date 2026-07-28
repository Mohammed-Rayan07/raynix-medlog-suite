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

/** A cockpit-local document: not in the agent's folder, so not part of the batch. */
export interface CockpitDoc {
  id: string;
  text: string;
  doc_url: string;
  annotation: DocNote;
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

/**
 * Extra documents for the inspector only. They live here rather than in the
 * agent's fixtures/invoices/ folder on purpose: that folder is what
 * runInvoiceMatching() ingests and what the P2 demo asserts on, and the cockpit
 * does not get to change either. Their canned parser output is registered
 * through the adapter's public API, exactly like the agents' own fixtures.
 */
export const p2CockpitDocs: CockpitDoc[] = [
  {
    id: 'CK-INV-8001',
    doc_url: 'cockpit/presets/CK-INV-8001 (inspector only)',
    text: `TAX INVOICE
Gulf Medical Supplies Co.

Invoice No: CK-INV-8001
Date: 12/07/2026
Customer PO Ref: PO-5521

Line items:
1. Surgical gloves size M (box of 100) — SKU-GLV-M
   Qty: 60 boxes  ·  Unit price: SAR 85.00  ·  Line total: SAR 5,100.00

TOTAL DUE: SAR 5,100.00
Note: quantity revised upward after a verbal request from the ward.`,
    annotation: {
      label: { en: 'Gloves · over-billed', ar: 'قفازات · كمية زائدة' },
      note: {
        en: 'Same price as PO-5521, but 60 boxes billed where GRN-9002 records 50 received. The "verbal request" note carries no weight with the matcher.',
        ar: 'السعر نفسه كأمر الشراء PO-5521، لكن الفوترة ٦٠ علبة والمستلم في إشعار GRN-9002 هو ٥٠. ملاحظة «الطلب الشفهي» لا وزن لها عند المطابق.',
      },
    },
  },
  {
    id: 'CK-INV-8002',
    doc_url: 'cockpit/presets/CK-INV-8002 (inspector only)',
    text: `TAX INVOICE — فاتورة ضريبية
Riyadh Pharma Trading — الرياض فارما للتجارة

Invoice No: CK-INV-8002
Date: 12/07/2026
PO Reference: PO-5522

Items:
1. Sterile gauze 10x10cm (box of 50) — SKU-GZE-10
   Quantity: 100  ·  Unit: SAR 32.50  ·  Amount: SAR 3,250.00
2. Disposable apron (pack of 50) — SKU-APR-50
   Quantity: 20  ·  Unit: SAR 45.00  ·  Amount: SAR 900.00

Subtotal: SAR 4,150.00
TOTAL: SAR 4,150.00
Note: aprons added as a goodwill top-up.`,
    annotation: {
      label: { en: 'Gauze OK + extra line', ar: 'شاش سليم + بند إضافي' },
      note: {
        en: 'The gauze line matches PO-5522 exactly. The aprons were never ordered — an added line item nobody approved is a different kind of leak from a price error.',
        ar: 'بند الشاش مطابق تماماً لأمر الشراء PO-5522. أما المرايل فلم تُطلب أبداً — بند مضاف دون موافقة، وهو تسرّب من نوع مختلف عن خطأ السعر.',
      },
    },
  },
  {
    id: 'CK-INV-8003',
    doc_url: 'cockpit/presets/CK-INV-8003 (inspector only)',
    text: `TAX INVOICE
Gulf Medical Supplies Co.

Invoice No: CK-INV-8003
Date: 12/07/2026
Customer PO: PO-5523

Line items:
1. IV cannulation kit — SKU-IVK-01
   Qty: 30  ·  Unit price: SAR 145.00  ·  Line total: SAR 4,350.00

TOTAL DUE: SAR 4,350.00
Delivery note: invoiced for the delivered quantity only; remainder to be billed on completion.`,
    annotation: {
      label: { en: 'IV kits · billed correctly', ar: 'أطقم وريدية · فوترة صحيحة' },
      note: {
        en: 'The corrected version of INV-7003: the supplier bills the 30 kits actually received instead of the full 40 ordered. Clean, and cleared without a human.',
        ar: 'النسخة المصححة من INV-7003: يفوتر المورّد الـ٣٠ طقماً المستلمة فعلاً بدل الـ٤٠ المطلوبة. سليمة وتُعتمد دون تدخل بشري.',
      },
    },
  },
];

/** Canned parser output for the cockpit-local documents (mock mode only). */
export const p2MockLlm: Record<string, string> = {
  'invoice_parse:CK-INV-8001': JSON.stringify({
    supplier: 'Gulf Medical Supplies Co.',
    po_ref: 'PO-5521',
    currency: 'SAR',
    line_items: [
      { sku: 'SKU-GLV-M', desc: 'Surgical gloves size M (box of 100)', qty: 60, unit_price: 85, line_total: 5100 },
    ],
    total: 5100,
    notes: 'Quantity revised upward after a verbal request from the ward.',
  }),
  'invoice_parse:CK-INV-8002': JSON.stringify({
    supplier: 'Riyadh Pharma Trading',
    po_ref: 'PO-5522',
    currency: 'SAR',
    line_items: [
      { sku: 'SKU-GZE-10', desc: 'Sterile gauze 10x10cm (box of 50)', qty: 100, unit_price: 32.5, line_total: 3250 },
      { sku: 'SKU-APR-50', desc: 'Disposable apron (pack of 50)', qty: 20, unit_price: 45, line_total: 900 },
    ],
    total: 4150,
    notes: 'Aprons added as a goodwill top-up.',
  }),
  'invoice_parse:CK-INV-8003': JSON.stringify({
    supplier: 'Gulf Medical Supplies Co.',
    po_ref: 'PO-5523',
    currency: 'SAR',
    line_items: [
      { sku: 'SKU-IVK-01', desc: 'IV cannulation kit', qty: 30, unit_price: 145, line_total: 4350 },
    ],
    total: 4350,
    notes: 'Invoiced for the delivered quantity only; remainder to be billed on completion.',
  }),
};
