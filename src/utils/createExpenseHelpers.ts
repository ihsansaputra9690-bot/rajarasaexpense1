import { formatDateID } from './expenseLogic';

export type CreateExpenseSectionKey = 'info' | 'items' | 'disbursement';

export const CREATE_EXPENSE_METADATA_ERROR_KEYS = [
  'requester',
  'division',
  'regional',
  'date',
  'time'
] as const;

export const CREATE_EXPENSE_INFO_ERROR_KEYS = [
  'title',
  'unitType',
  'supplierName',
  'supplierPct',
  'cbdEta'
] as const;

export const CREATE_EXPENSE_ITEMS_ERROR_KEYS = [
  'snackTotal',
  'items'
] as const;

export function formatMobileMetadataSummary(input: {
  requester?: string;
  division?: string;
  subDivision?: string;
  regional?: string;
  date?: string;
  time?: string;
}): string {
  const parts: string[] = [];
  const req = (input.requester || '').trim();
  const div = (input.division || '').trim();
  const sub = (input.subDivision || '').trim();
  const reg = (input.regional || '').trim();
  const dateText = input.date ? formatDateID(input.date) : '';
  const timeText = (input.time || '').trim().slice(0, 5).replace(':', '.');

  if (req) parts.push(req);
  if (div) parts.push(div);
  if (sub) parts.push(sub);
  if (reg) parts.push(reg);

  const dateTime = [dateText, timeText].filter(Boolean).join(' ');
  if (dateTime) parts.push(dateTime);

  return parts.join(' · ');
}

export function getCreateExpenseMissingCounts(input: {
  requester: string;
  division: string;
  regional: string;
  date: string;
  time: string;
  title: string;
  unitType: string;
  isSup: boolean;
  supplierName: string;
  isCbdPayment: boolean;
  supplierCbdEstimatedDeliveryDate: string;
  canUsePercentagePayment: boolean;
  supplierPaymentMode: 'full' | 'percentage';
  supplierPaymentPercentage: number;
  isSnack: boolean;
  snackTotal: number;
  items: Array<{ desc: string; price: number; noNominalFinance?: boolean }>;
  isPerdin: boolean;
}): {
  metadata: number;
  info: number;
  items: number;
  disbursement: number;
} {
  let metadata = 0;
  if (!input.requester.trim()) metadata++;
  if (!input.division) metadata++;
  if (!input.regional) metadata++;
  if (!input.date) metadata++;
  if (!input.time) metadata++;

  let info = 0;
  if (!input.title.trim()) info++;
  if (!input.unitType) info++;
  if (input.isSup && !input.supplierName.trim()) info++;
  if (input.isCbdPayment && !input.supplierCbdEstimatedDeliveryDate) info++;
  if (input.canUsePercentagePayment && input.supplierPaymentMode === 'percentage') {
    const pct = Number(input.supplierPaymentPercentage) || 0;
    if (pct <= 0 || pct > 100) info++;
  }

  let itemsMissing = 0;
  if (input.isSnack) {
    if ((Number(input.snackTotal) || 0) <= 0) itemsMissing++;
  } else {
    const hasValidItem = input.items.some(
      (it) =>
        it.desc.trim() &&
        (Number(it.price) > 0 || (input.isPerdin && Boolean(it.noNominalFinance)))
    );
    if (!hasValidItem) itemsMissing++;
  }

  return {
    metadata,
    info,
    items: itemsMissing,
    disbursement: 0
  };
}

export function getCreateExpenseErrorTargets(errors: Record<string, string>): {
  openMetaSheet: boolean;
  metaErrorCount: number;
  openSections: Record<CreateExpenseSectionKey, boolean>;
  firstErrorKey: string | null;
} {
  const keys = Object.keys(errors).filter((k) => Boolean(errors[k]));
  const metaKeys = CREATE_EXPENSE_METADATA_ERROR_KEYS.filter((k) => Boolean(errors[k]));
  const hasInfoErr = CREATE_EXPENSE_INFO_ERROR_KEYS.some((k) => Boolean(errors[k]));
  const hasItemsErr = CREATE_EXPENSE_ITEMS_ERROR_KEYS.some((k) => Boolean(errors[k]));

  const scrollOrder = [
    'title',
    'unitType',
    'requester',
    'division',
    'regional',
    'date',
    'time',
    'supplierName',
    'supplierPct',
    'cbdEta',
    'snackTotal',
    'items'
  ];

  // If metadata sheet opens on mobile, prioritize scrolling to the first metadata error inside it
  const firstMetaKey = metaKeys[0] || null;
  const firstOverallKey =
    scrollOrder.find((k) => Boolean(errors[k])) || keys[0] || null;

  return {
    openMetaSheet: metaKeys.length > 0,
    metaErrorCount: metaKeys.length,
    openSections: {
      info: hasInfoErr,
      items: hasItemsErr,
      disbursement: false
    },
    firstErrorKey: firstMetaKey || firstOverallKey
  };
}

export function getSectionStatusLabel(missingCount: number): string {
  return missingCount > 0 ? `${missingCount} wajib belum diisi` : 'Lengkap';
}
