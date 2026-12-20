import {
  UNIT_TYPES,
  MULTI_BATCH_UNITS,
  UNIT_DISBURSEMENT_MODE,
  UNIT_REQUIRES_LPJ,
  DEFAULT_DEPARTMENTS,
  DEFAULT_REGIONALS,
  DEFAULT_DIVISION_VISIBILITY,
  DEFAULT_FINANCE_SLA_SETTINGS,
  NAV_MENU_MODULES,
  DEFAULT_APPROVAL_MATRIX,
  DEFAULT_SUPER_ADMIN_SETTINGS,
  type ApprovalMatrixLayer,
  type ApprovalStep,
  type BatchDisburseProofMap,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type DivisionVisibilitySettings,
  type Expense,
  type ExpenseHoldInterval,
  type ExpenseItem,
  type FinanceSlaDayMode,
  type FinanceSlaSettings,
  type LpjStatus,
  type PendingUserAccessChange,
  type PerdinGradePolicy,
  type ProcurementLpjBatch,
  type ProcurementReturnLog,
  type SuperAdminRole,
  type SuperAdminSettings,
  type SupplierChargeItem,
  type UnitDisbursementMode,
  type UnitType,
  type UpdateUserBatchPayload,
  type UploadedFileEntry,
  type UploadedProofData,
  type UserAccessChangeAction,
  type UserAccount,
  type UserRole
} from '../types/expense';

export function isMultiBatchUnit(type: string): boolean {
  return MULTI_BATCH_UNITS.includes(type);
}

export function isFixedSupplierUnit(type: string): boolean {
  return type === 'Pembayaran Supplier';
}

export function isProcurementGoodsUnit(type: string): boolean {
  return type === 'Pengajuan Pengadaan Barang';
}

export function getUnitDisbursementMode(type: string): UnitDisbursementMode {
  return (UNIT_DISBURSEMENT_MODE as Partial<Record<UnitType, UnitDisbursementMode>>)[type as UnitType] || 'standard_full';
}

export function isSimpleDisbursementUnit(type: string): boolean {
  return getUnitDisbursementMode(type) === 'simple_proof_note';
}

export function isUnitLpjRequired(type: string): boolean {
  const configured = (UNIT_REQUIRES_LPJ as Partial<Record<UnitType, boolean>>)[type as UnitType];
  return configured !== false;
}

export function canUseSimpleDisbursement(
  exp: Pick<Expense, 'type' | 'status' | 'disbursementLogs' | 'supplierPaymentMode'>
): boolean {
  if (!isSimpleDisbursementUnit(exp.type)) return false;
  if (exp.status !== 'Siap Dicairkan') return false;
  if (Array.isArray(exp.disbursementLogs) && exp.disbursementLogs.length > 0) return false;
  if (exp.supplierPaymentMode === 'percentage') return false;
  return true;
}

export function formatDisbursementDestination(
  exp: Pick<Expense, 'disburseMethod' | 'bank' | 'accountNumber' | 'accountName' | 'cashLocation' | 'cashReceiver'>
): string {
  if (exp.disburseMethod === 'Transfer') {
    const bank = (exp.bank || '-').trim();
    const accNo = (exp.accountNumber || '-').trim();
    const accName = (exp.accountName || '-').trim();
    return `${bank} · ${accNo} · a.n. ${accName}`;
  }
  const loc = (exp.cashLocation || '-').trim();
  const recv = (exp.cashReceiver || '-').trim();
  return `${loc} · Penerima: ${recv}`;
}

export interface PartialDisbursementOptions {
  note?: string;
  useSimpleTotalNet?: boolean;
}

export type PartialDisbursementResult =
  | { ok: true; expense: Expense; batchAmount: number; allDone: boolean }
  | { ok: false; reason: 'stale_status' | 'no_items'; expense: Expense };

export function applyPartialDisbursementToExpense(params: {
  expense: Expense;
  picks: { idx: number; realized: number }[];
  vendorAcc: string;
  ref: string;
  today: string;
  proof?: UploadedProofData;
  options?: PartialDisbursementOptions;
}): PartialDisbursementResult {
  const { expense, picks, vendorAcc, ref, today, proof, options } = params;
  const wantSimple = Boolean(options?.useSimpleTotalNet);

  if (wantSimple) {
    if (!canUseSimpleDisbursement(expense)) {
      return { ok: false, reason: 'stale_status', expense };
    }
  } else if (expense.status !== 'Siap Dicairkan' && expense.status !== 'Dicairkan Parsial') {
    return { ok: false, reason: 'stale_status', expense };
  }

  const pickMap = new Map(picks.map((p) => [p.idx, p.realized]));
  const selectedNames: string[] = [];
  let itemsSum = 0;

  const nextItems = (expense.items || []).map((it, idx) => {
    if (!pickMap.has(idx) || it.disbursed) return it;
    const realized = pickMap.get(idx) || 0;
    selectedNames.push(it.desc);
    itemsSum += realized;
    const qty = Math.max(1, Number(it.qty) || 1);
    return {
      ...it,
      disbursed: true,
      disbursedDate: today,
      vendorNote: vendorAcc,
      realizedSubtotal: realized,
      ...(it.noNominalFinance ? { price: Math.round(realized / qty) } : {})
    };
  });

  if (selectedNames.length === 0) {
    return { ok: false, reason: 'no_items', expense };
  }

  const batchAmount = wantSimple ? calculateExpenseTotals(expense).net : itemsSum;
  const trimmedNote = options?.note?.trim() || '';
  const allDone = nextItems.every((it) => it.disbursed);
  const nextLogs = [
    ...(expense.disbursementLogs || []),
    {
      date: today,
      itemsSummary: selectedNames.join(', '),
      vendorAccount: vendorAcc,
      method: expense.disburseMethod,
      ref,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      amount: batchAmount,
      proofFile: proof?.fileName || '',
      proofDataUrl: proof?.dataUrl || '',
      proofPages: proof?.pages || []
    }
  ];
  const closedIntervals = expense.holdIntervals?.map((iv) => (iv.endDate ? iv : { ...iv, endDate: today }));

  return {
    ok: true,
    batchAmount,
    allDone,
    expense: {
      ...expense,
      items: nextItems,
      disbursementLogs: nextLogs,
      status: allDone ? 'Dicairkan' : 'Dicairkan Parsial',
      disbursedDate: today,
      ...(closedIntervals ? { holdIntervals: closedIntervals } : {})
    }
  };
}

export function getLocalTodayDateStr(dateObj: Date = new Date()): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIDR(num: number | string | undefined): string {
  return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

export function formatDateID(dateStr?: string): string {
  if (!dateStr) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const mIdx = parseInt(parts[1], 10) - 1;
  return `${parts[2]} ${months[mIdx] || parts[1]} ${parts[0]}`;
}

export function terbilang(nilaiInput: number | string): string {
  const nilai = Math.floor(Math.abs(Number(nilaiInput) || 0));
  if (nilai === 0) return 'Nol Rupiah';
  const huruf = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  function sebut(n: number): string {
    if (n < 12) return ' ' + huruf[n];
    if (n < 20) return sebut(n - 10) + ' Belas';
    if (n < 100) return sebut(Math.floor(n / 10)) + ' Puluh' + sebut(n % 10);
    if (n < 200) return ' Seratus' + sebut(n - 100);
    if (n < 1000) return sebut(Math.floor(n / 100)) + ' Ratus' + sebut(n % 100);
    if (n < 2000) return ' Seribu' + sebut(n - 1000);
    if (n < 1000000) return sebut(Math.floor(n / 1000)) + ' Ribu' + sebut(n % 1000);
    if (n < 1000000000) return sebut(Math.floor(n / 1000000)) + ' Juta' + sebut(n % 1000000);
    if (n < 1000000000000) return sebut(Math.floor(n / 1000000000)) + ' Miliar' + sebut(n % 1000000000);
    return sebut(Math.floor(n / 1000000000000)) + ' Triliun' + sebut(n % 1000000000000);
  }
  return (sebut(nilai) + ' Rupiah').trim().replace(/\s+/g, ' ');
}

export function getExpenseItemNumbers(
  it: Pick<ExpenseItem, 'qty' | 'price' | 'noNominalFinance' | 'realizedSubtotal'>
): { qty: number; unitPrice: number; subtotal: number; hasRealizedNominal: boolean } {
  const qty = Number(it.qty) || 0;
  if (it.noNominalFinance) {
    if (typeof it.realizedSubtotal === 'number' && it.realizedSubtotal > 0) {
      const subtotal = Math.round(it.realizedSubtotal);
      return {
        qty,
        unitPrice: qty > 0 ? Math.round(subtotal / qty) : subtotal,
        subtotal,
        hasRealizedNominal: true
      };
    }
    const unitPrice = Number(it.price) || 0;
    if (unitPrice > 0) {
      return {
        qty,
        unitPrice,
        subtotal: qty * unitPrice,
        hasRealizedNominal: true
      };
    }
    return { qty, unitPrice: 0, subtotal: 0, hasRealizedNominal: false };
  }
  const unitPrice = Number(it.price) || 0;
  const subtotal = qty * unitPrice;
  return { qty, unitPrice, subtotal, hasRealizedNominal: subtotal > 0 || unitPrice > 0 };
}

export function calculateExpenseTotals(
  exp: Pick<
    Expense,
    | 'items'
    | 'hasPpn'
    | 'pphRate'
    | 'supplierAdditionalFees'
    | 'supplierDeductions'
    | 'supplierPaymentType'
    | 'supplierPaymentMode'
    | 'supplierPaymentPercentage'
  >
) {
  const items = exp.items || [];
  const dpp = items.reduce((sum, it) => sum + getExpenseItemNumbers(it).subtotal, 0);
  const hasPerItemPphFlag = items.some((it) => typeof it.isTaxablePph === 'boolean');
  const taxablePphDpp = hasPerItemPphFlag
    ? items.filter((it) => it.isTaxablePph).reduce((sum, it) => sum + getExpenseItemNumbers(it).subtotal, 0)
    : dpp;
  const ppn = exp.hasPpn ? Math.round(dpp * 0.11) : 0;
  const pph = Math.round(taxablePphDpp * (Number(exp.pphRate) || 0));
  const additionalFeesTotal = (exp.supplierAdditionalFees || []).reduce(
    (sum, f) => sum + Math.max(0, Number(f.amount) || 0),
    0
  );
  const deductionsTotal = (exp.supplierDeductions || []).reduce(
    (sum, d) => sum + Math.max(0, Number(d.amount) || 0),
    0
  );
  const contractTotal = Math.max(0, dpp + ppn - pph + additionalFeesTotal - deductionsTotal);
  const isPercentageEligible = exp.supplierPaymentType !== 'Pembayaran Dimuka (CBD)';
  const isPercentageMode = exp.supplierPaymentMode === 'percentage' && isPercentageEligible;
  const rawPct = Number(exp.supplierPaymentPercentage);
  const paymentPercentage = isPercentageMode && Number.isFinite(rawPct) ? Math.min(100, Math.max(1, rawPct)) : 100;
  const net = isPercentageMode ? Math.round(contractTotal * (paymentPercentage / 100)) : contractTotal;
  return {
    dpp,
    taxablePphDpp,
    ppn,
    pph,
    additionalFeesTotal,
    deductionsTotal,
    contractTotal,
    paymentPercentage,
    isPercentageMode,
    net
  };
}

export function applyFullDisbursementToExpense(params: {
  expense: Expense;
  date: string;
  ref: string;
  proof?: { fileName: string; dataUrl: string; pages: string[] };
  realizedItemAmounts?: Record<number, number>;
}): Expense {
  const { expense, date, ref, proof, realizedItemAmounts } = params;
  const closedIntervals = expense.holdIntervals?.map((iv) => (iv.endDate ? iv : { ...iv, endDate: date }));
  const nextItems = (expense.items || []).map((it, idx) => {
    if (it.noNominalFinance) {
      if (realizedItemAmounts && realizedItemAmounts[idx] !== undefined) {
        const realized = Math.max(0, Math.round(Number(realizedItemAmounts[idx]) || 0));
        const qty = Math.max(1, Number(it.qty) || 1);
        return {
          ...it,
          realizedSubtotal: realized,
          price: Math.round(realized / qty),
          disbursed: true,
          disbursedDate: date
        };
      }
      return {
        ...it,
        disbursed: true,
        disbursedDate: date
      };
    }
    return it;
  });
  return {
    ...expense,
    items: nextItems,
    status: 'Dicairkan',
    disbursedDate: date,
    disburseRef: ref,
    transferProofFile: proof?.fileName || expense.transferProofFile,
    transferProofDataUrl: proof?.dataUrl || expense.transferProofDataUrl,
    transferProofPages: proof?.pages || expense.transferProofPages,
    ...(closedIntervals ? { holdIntervals: closedIntervals } : {})
  };
}

export interface PerdinSopCompliance {
  sakuActual: number;
  makanActual: number;
  allowanceActual: number;
  otherActual: number;
  isSakuOverLimit: boolean;
  isMakanOverLimit: boolean;
  isOverLimit: boolean;
}

export function evaluatePerdinSopCompliance(
  items: Pick<ExpenseItem, 'desc' | 'qty' | 'price' | 'noNominalFinance'>[],
  summary: { totalPocket: number; totalMeal: number; grandLimit: number }
): PerdinSopCompliance {
  let sakuActual = 0;
  let makanActual = 0;
  let otherActual = 0;

  (items || []).forEach((it) => {
    if (it.noNominalFinance) return;
    const sub = Math.max(0, (Number(it.qty) || 0) * (Number(it.price) || 0));
    const d = (it.desc || '').trim().toLowerCase();
    if (d.includes('uang saku') || d.includes('saku perdin')) {
      sakuActual += sub;
    } else if (d.includes('uang makan') || d.includes('makan perdin')) {
      makanActual += sub;
    } else {
      otherActual += sub;
    }
  });

  const allowanceActual = sakuActual + makanActual;
  const isSakuOverLimit = sakuActual > Math.max(0, Number(summary.totalPocket) || 0);
  const isMakanOverLimit = makanActual > Math.max(0, Number(summary.totalMeal) || 0);
  const grandLimit = Math.max(0, Number(summary.grandLimit) || 0);
  const isOverLimit =
    grandLimit > 0 && (isSakuOverLimit || isMakanOverLimit || allowanceActual > grandLimit);

  return {
    sakuActual,
    makanActual,
    allowanceActual,
    otherActual,
    isSakuOverLimit,
    isMakanOverLimit,
    isOverLimit
  };
}

export function isPerdinAllowanceItem(
  it: Pick<ExpenseItem, 'desc' | 'noNominalFinance'>
): boolean {
  if (it.noNominalFinance) return false;
  const d = (it.desc || '').trim().toLowerCase();
  return (
    d.includes('uang saku') ||
    d.includes('saku perdin') ||
    d.includes('uang makan') ||
    d.includes('makan perdin')
  );
}

export function isItemExemptFromLpj(
  unitType: string,
  it: Pick<ExpenseItem, 'desc' | 'noNominalFinance'>
): boolean {
  return unitType === 'Pengajuan Perjalanan Dinas' && isPerdinAllowanceItem(it);
}

export function getLpjRequiredItems(
  exp: Pick<Expense, 'type' | 'items'>
): ExpenseItem[] {
  const items = exp.items || [];
  if (exp.type === 'Pengajuan Perjalanan Dinas') {
    return items.filter((it) => !isPerdinAllowanceItem(it));
  }
  return items;
}

export function getPerdinExemptAllowanceTotal(
  exp: Pick<Expense, 'type' | 'items'>
): number {
  if (exp.type !== 'Pengajuan Perjalanan Dinas') return 0;
  return (exp.items || [])
    .filter((it) => isPerdinAllowanceItem(it))
    .reduce((sum, it) => sum + getExpenseItemNumbers(it).subtotal, 0);
}

export type LpjActivityFields = Partial<
  Pick<
    Expense,
    | 'lpjStatus'
    | 'lpjFile'
    | 'lpjDataUrl'
    | 'lpjPages'
    | 'lpjFiles'
    | 'lpjSubmittedDate'
    | 'lpjRefundAmount'
    | 'lpjRefundProofFile'
    | 'lpjRefundProofDataUrl'
    | 'lpjDeficitAmount'
    | 'lpjRealizedAmount'
    | 'lpjVerifiedRealizedAmount'
    | 'lpjMessages'
    | 'procurementLpjBatches'
    | 'autoReimburseExpenseId'
  >
>;

export function hasLpjActivity(exp: LpjActivityFields): boolean {
  if (exp.lpjStatus && exp.lpjStatus !== 'Belum Dikirim') return true;
  if (exp.lpjFile || exp.lpjDataUrl) return true;
  if (Array.isArray(exp.lpjPages) && exp.lpjPages.length > 0) return true;
  if (Array.isArray(exp.lpjFiles) && exp.lpjFiles.length > 0) return true;
  if (exp.lpjSubmittedDate) return true;
  if ((Number(exp.lpjRefundAmount) || 0) > 0) return true;
  if (exp.lpjRefundProofFile || exp.lpjRefundProofDataUrl) return true;
  if ((Number(exp.lpjDeficitAmount) || 0) > 0) return true;
  if (exp.lpjRealizedAmount !== undefined && exp.lpjRealizedAmount !== null) return true;
  if (exp.lpjVerifiedRealizedAmount !== undefined && exp.lpjVerifiedRealizedAmount !== null) return true;
  if (Array.isArray(exp.lpjMessages) && exp.lpjMessages.length > 0) return true;
  if (Array.isArray(exp.procurementLpjBatches) && exp.procurementLpjBatches.length > 0) return true;
  if (exp.autoReimburseExpenseId) return true;
  return false;
}

export function requiresLpjSubmission(
  exp: Pick<Expense, 'type' | 'items' | 'isReimburse'> & LpjActivityFields
): boolean {
  if (exp.isReimburse) return false;
  if (!isUnitLpjRequired(exp.type)) {
    return hasLpjActivity(exp);
  }
  if (exp.type === 'Pengajuan Perjalanan Dinas') {
    return getLpjRequiredItems(exp).length > 0;
  }
  return true;
}

export function getLpjBaseAmount(
  exp: Pick<
    Expense,
    | 'type'
    | 'items'
    | 'hasPpn'
    | 'pphRate'
    | 'supplierAdditionalFees'
    | 'supplierDeductions'
    | 'supplierPaymentType'
    | 'supplierPaymentMode'
    | 'supplierPaymentPercentage'
    | 'disbursementLogs'
  > & { isReimburse?: boolean } & LpjActivityFields
): number {
  if (!isUnitLpjRequired(exp.type) && !hasLpjActivity(exp)) {
    return 0;
  }
  if (exp.type === 'Pengajuan Perjalanan Dinas' && getPerdinExemptAllowanceTotal(exp) > 0) {
    const reqItems = getLpjRequiredItems(exp);
    if (reqItems.length === 0) return 0;
    return calculateExpenseTotals({ ...exp, items: reqItems }).net;
  }
  return getDisbursedNetAmount(exp);
}

export interface PerdinSopSummaryRow {
  grade: string;
  name: string;
  pocketRate: number;
  mealRate: number;
  pocket: number;
  meal: number;
  limit: number;
}

export interface PerdinSopSummary {
  days: number;
  nights: number;
  totalPocket: number;
  totalMeal: number;
  grandLimit: number;
  rowLimits: number[];
  rows: PerdinSopSummaryRow[];
}

export function calculatePerdinSopSummary(params: {
  people: { name?: string; gradeIdx: number }[];
  policy: PerdinGradePolicy[];
  category: string;
  days: number;
  nights: number;
}): PerdinSopSummary {
  const safeDays = Math.max(0, Math.floor(Number(params.days) || 0));
  const safeNights = Math.max(0, Math.floor(Number(params.nights) || 0));
  let totalPocket = 0;
  let totalMeal = 0;

  const rows: PerdinSopSummaryRow[] = (params.people || []).map((person) => {
    const pol = params.policy[person.gradeIdx] || params.policy[0];
    const pocketRate = Math.max(0, Number(pol?.pocketNight) || 0);
    const mealRate =
      params.category === '60_100_no'
        ? Math.max(0, Number(pol?.meal_60_100_no) || 0)
        : params.category === 'gt100_no'
          ? Math.max(0, Number(pol?.meal_gt100_no) || 0)
          : params.category === 'gt100_stay_a'
            ? Math.max(0, Number(pol?.meal_gt100_stay_a) || 0)
            : Math.max(0, Number(pol?.meal_gt100_stay_b) || 0);
    const pocket = safeNights * pocketRate;
    const meal = safeDays * mealRate;
    totalPocket += pocket;
    totalMeal += meal;
    return {
      grade: pol?.grade || '',
      name: (person.name || '').trim(),
      pocketRate,
      mealRate,
      pocket,
      meal,
      limit: pocket + meal
    };
  });

  return {
    days: safeDays,
    nights: safeNights,
    totalPocket,
    totalMeal,
    grandLimit: totalPocket + totalMeal,
    rowLimits: rows.map((r) => r.limit),
    rows
  };
}

export function buildPerdinAllowanceItems(params: {
  destination: string;
  people: { name?: string; gradeIdx: number }[];
  policy: PerdinGradePolicy[];
  category: string;
  days: number;
  nights: number;
}): ExpenseItem[] {
  const dest = (params.destination || '').trim() || 'Luar Kota';
  const summary = calculatePerdinSopSummary(params);
  const nextItems: ExpenseItem[] = [];

  if (summary.nights > 0) {
    const pocketGroups = new Map<number, { rate: number; qty: number; grades: string[] }>();
    summary.rows.forEach((row) => {
      if (row.pocketRate <= 0) return;
      const existing = pocketGroups.get(row.pocketRate);
      if (existing) {
        existing.qty += summary.nights;
        if (row.grade && !existing.grades.includes(row.grade)) existing.grades.push(row.grade);
      } else {
        pocketGroups.set(row.pocketRate, {
          rate: row.pocketRate,
          qty: summary.nights,
          grades: row.grade ? [row.grade] : []
        });
      }
    });
    const multiPocket = pocketGroups.size > 1;
    pocketGroups.forEach((g) => {
      const desc =
        multiPocket && g.grades.length > 0
          ? `Uang Saku Perdin (${dest} · ${g.grades.join('/')})`
          : `Uang Saku Perdin (${dest})`;
      nextItems.push({
        desc,
        qty: g.qty,
        price: g.rate,
        isTaxablePph: false,
        disbursed: false
      });
    });
  }

  if (summary.days > 0) {
    const mealGroups = new Map<number, { rate: number; qty: number; grades: string[] }>();
    summary.rows.forEach((row) => {
      if (row.mealRate <= 0) return;
      const existing = mealGroups.get(row.mealRate);
      if (existing) {
        existing.qty += summary.days;
        if (row.grade && !existing.grades.includes(row.grade)) existing.grades.push(row.grade);
      } else {
        mealGroups.set(row.mealRate, {
          rate: row.mealRate,
          qty: summary.days,
          grades: row.grade ? [row.grade] : []
        });
      }
    });
    const multiMeal = mealGroups.size > 1;
    mealGroups.forEach((g) => {
      const desc =
        multiMeal && g.grades.length > 0
          ? `Uang Makan Perdin (${dest} · ${g.grades.join('/')})`
          : `Uang Makan Perdin (${dest})`;
      nextItems.push({
        desc,
        qty: g.qty,
        price: g.rate,
        isTaxablePph: false,
        disbursed: false
      });
    });
  }

  return nextItems;
}

export function getDisbursedNetAmount(
  exp: Pick<Expense, 'items' | 'hasPpn' | 'pphRate' | 'supplierAdditionalFees' | 'supplierDeductions' | 'disbursementLogs'>
): number {
  const logs = exp.disbursementLogs || [];
  if (logs.length > 0) {
    return logs.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  }
  return calculateExpenseTotals(exp).net;
}

export function getPartialProgress(exp: Expense) {
  const items = exp.items || [];
  const totalItems = items.length;
  const disbursedItems = items.filter((it) => it.disbursed).length;
  const dppDisbursed = items
    .filter((it) => it.disbursed)
    .reduce((s, it) => s + getExpenseItemNumbers(it).subtotal, 0);
  const ppnDisbursed = exp.hasPpn ? Math.round(dppDisbursed * 0.11) : 0;
  const pphDisbursed = Math.round(dppDisbursed * (Number(exp.pphRate) || 0));
  const netDisbursedProposed = Math.max(0, dppDisbursed + ppnDisbursed - pphDisbursed);
  const actualLogged = (exp.disbursementLogs || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const totalNet = calculateExpenseTotals(exp).net;
  const remainingNet = Math.max(0, totalNet - netDisbursedProposed);
  return { totalItems, disbursedItems, netDisbursedProposed, actualLogged, remainingNet, totalNet };
}

export function getSuperAdminRole(u?: Pick<UserAccount, 'superAdminRole'> | null): SuperAdminRole {
  const r = u?.superAdminRole;
  return r === 'maker' || r === 'releaser' ? r : 'none';
}

export function isSuperAdmin(u?: Pick<UserAccount, 'superAdminRole'> | null): boolean {
  return getSuperAdminRole(u) !== 'none';
}

export function getSuperAdminRoleLabel(role: SuperAdminRole): string {
  if (role === 'releaser') return 'Super Admin Releaser';
  if (role === 'maker') return 'Super Admin Maker';
  return 'Bukan Super Admin';
}

export function ensureUserGranularPermissions(u: UserAccount): UserAccount {
  if (!u.email) {
    const slug = (u.name || 'user').toLowerCase().replace(/[^a-z0-9]/g, '');
    u.email = `${slug}@rajarasakuliner.co.id`;
  }
  if (!u.pin) u.pin = '123456';
  if (u.superAdminRole !== 'maker' && u.superAdminRole !== 'releaser') {
    u.superAdminRole = 'none';
  }

  const allNavIds = NAV_MENU_MODULES.map((m) => m.id);
  const fullPolicyIds = ['users', 'matrix', 'perdin-policy'];

  if (isSuperAdmin(u)) {
    u.allowedUnits = [...UNIT_TYPES];
    const currentNav = (Array.isArray(u.allowedNavMenus) ? [...u.allowedNavMenus] : []).filter((id) => id !== 'reports');
    allNavIds.forEach((id) => {
      if (id === 'disbursement') return;
      if (!currentNav.includes(id)) currentNav.push(id);
    });
    u.allowedNavMenus = currentNav;
    const currentPol = Array.isArray(u.allowedPolicyMenus) ? [...u.allowedPolicyMenus] : [];
    fullPolicyIds.forEach((id) => {
      if (!currentPol.includes(id)) currentPol.push(id);
    });
    u.allowedPolicyMenus = currentPol;
    u._lpjNavMigrated = true;
    u._analyticsNavMigrated = true;
    u._profileNavMigrated = true;
    return u;
  }

  if (!Array.isArray(u.allowedUnits) || u.allowedUnits.length === 0) u.allowedUnits = [...UNIT_TYPES];
  if (!Array.isArray(u.allowedNavMenus) || u.allowedNavMenus.length === 0) {
    const posLow = (u.position || '').trim().toLowerCase();
    const isDefaultFinanceDisburserPos =
      posLow.includes('spv finance') || posLow.includes('admin finance');
    if (u.role === 'finance_admin') {
      u.allowedNavMenus = ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile'];
    } else if (u.role === 'approver') {
      u.allowedNavMenus = isDefaultFinanceDisburserPos
        ? ['dashboard', 'analytics', 'all', 'approval', 'disbursement', 'lpj-monitor', 'profile']
        : ['dashboard', 'analytics', 'all', 'approval', 'lpj-monitor', 'profile'];
    } else {
      u.allowedNavMenus = isDefaultFinanceDisburserPos
        ? ['dashboard', 'analytics', 'all', 'disbursement', 'lpj-monitor', 'profile']
        : ['dashboard', 'analytics', 'all', 'lpj-monitor', 'profile'];
    }
    u._lpjNavMigrated = true;
    u._analyticsNavMigrated = true;
    u._profileNavMigrated = true;
  } else {
    if (u.allowedNavMenus.includes('reports')) {
      u.allowedNavMenus = Array.from(
        new Set(u.allowedNavMenus.map((id) => (id === 'reports' ? 'analytics' : id)))
      );
    }
    if (!u.allowedNavMenus.includes('lpj-monitor') && !u._lpjNavMigrated) {
      u.allowedNavMenus.push('lpj-monitor');
      u._lpjNavMigrated = true;
    }
    if (!u.allowedNavMenus.includes('analytics') && !u._analyticsNavMigrated) {
      const dashIdx = u.allowedNavMenus.indexOf('dashboard');
      if (dashIdx >= 0) u.allowedNavMenus.splice(dashIdx + 1, 0, 'analytics');
      else u.allowedNavMenus.unshift('analytics');
      u._analyticsNavMigrated = true;
    }
    if (!u.allowedNavMenus.includes('profile') && !u._profileNavMigrated) {
      u.allowedNavMenus.push('profile');
      u._profileNavMigrated = true;
    }
  }
  if (!Array.isArray(u.allowedPolicyMenus)) {
    u.allowedPolicyMenus = u.role === 'finance_admin' ? ['users', 'matrix', 'perdin-policy'] : [];
  }
  return u;
}

export function ensureSuperAdminAccounts(
  rawUsers: UserAccount[],
  rawSettings?: Partial<SuperAdminSettings> | null
): { users: UserAccount[]; superAdminSettings: SuperAdminSettings } {
  const settings: SuperAdminSettings = {
    requireMakerReleaser: rawSettings?.requireMakerReleaser ?? DEFAULT_SUPER_ADMIN_SETTINGS.requireMakerReleaser,
    _defaultsSeeded: Boolean(rawSettings?._defaultsSeeded)
  };
  const users = (Array.isArray(rawUsers) ? rawUsers : []).map((u) => ensureUserGranularPermissions({ ...u }));

  if (!settings._defaultsSeeded) {
    const isPuteraAccount = (u: UserAccount) => {
      const em = (u.email || '').trim().toLowerCase();
      const nm = (u.name || '').trim().toLowerCase();
      return em.startsWith('putera@') || nm.includes('putera') || nm.includes('iksan saputra');
    };
    const isArifinAccount = (u: UserAccount) => {
      const em = (u.email || '').trim().toLowerCase();
      const nm = (u.name || '').trim().toLowerCase();
      return em.startsWith('arifin@') || em.includes('muhammad.arifin') || nm.includes('muhammad arifin');
    };

    const existingPutera = users.find(isPuteraAccount);
    if (existingPutera) {
      existingPutera.superAdminRole = 'releaser';
      ensureUserGranularPermissions(existingPutera);
    } else {
      users.push(
        ensureUserGranularPermissions({
          id: 'USR-SA-PUTERA',
          name: 'Putera',
          email: 'putera@rajarasakuliner.co.id',
          pin: '123456',
          position: 'Super Admin Releaser',
          department: 'Operasional Pusat',
          role: 'finance_admin',
          superAdminRole: 'releaser',
          allowedUnits: [...UNIT_TYPES],
          allowedNavMenus: NAV_MENU_MODULES.map((m) => m.id),
          allowedPolicyMenus: ['users', 'matrix', 'perdin-policy']
        })
      );
    }

    const existingArifin = users.find(isArifinAccount);
    if (existingArifin) {
      existingArifin.superAdminRole = 'maker';
      ensureUserGranularPermissions(existingArifin);
    } else {
      users.push(
        ensureUserGranularPermissions({
          id: 'USR-SA-ARIFIN',
          name: 'Muhammad Arifin',
          email: 'arifin@rajarasakuliner.co.id',
          pin: '123456',
          position: 'Super Admin Maker',
          department: 'Operasional Pusat',
          role: 'finance_admin',
          superAdminRole: 'maker',
          allowedUnits: [...UNIT_TYPES],
          allowedNavMenus: NAV_MENU_MODULES.map((m) => m.id),
          allowedPolicyMenus: ['users', 'matrix', 'perdin-policy']
        })
      );
    }
    settings._defaultsSeeded = true;
  }

  return { users, superAdminSettings: settings };
}

export function canManageUsersSettings(u?: UserAccount | null): boolean {
  if (!u) return false;
  return isSuperAdmin(u) || (Array.isArray(u.allowedPolicyMenus) && u.allowedPolicyMenus.includes('users'));
}

export function mustQueueUserAccessChange(
  actor: UserAccount | undefined,
  settings: SuperAdminSettings,
  users: UserAccount[]
): boolean {
  if (!settings?.requireMakerReleaser) return false;
  const actorSaRole = getSuperAdminRole(actor);
  if (actorSaRole === 'releaser') return false;
  if (actorSaRole === 'maker') return true;
  const hasReleaser = users.some((u) => getSuperAdminRole(u) === 'releaser');
  return hasReleaser;
}

export function canUserReleaseAccessChange(
  actor: UserAccount | undefined,
  change: PendingUserAccessChange | undefined
): boolean {
  if (!actor || !change || change.status !== 'Pending') return false;
  if (getSuperAdminRole(actor) !== 'releaser') return false;
  return change.makerUserId !== actor.id;
}

function areStringSetsEqual(a: string[] = [], b: string[] = []): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  if (sa.length !== sb.length) return false;
  return sa.every((v, i) => v === sb[i]);
}

export function getChangedUserBatchFields(
  target: UserAccount,
  updates: Partial<UserAccount>
): string[] {
  const changed: string[] = [];
  if (updates.name !== undefined && String(updates.name).trim() !== (target.name || '').trim()) {
    changed.push('Nama');
  }
  if (
    updates.email !== undefined &&
    String(updates.email).trim().toLowerCase() !== (target.email || '').trim().toLowerCase()
  ) {
    changed.push('Email');
  }
  if (
    updates.pin !== undefined &&
    String(updates.pin).trim().length > 0 &&
    String(updates.pin).trim() !== String(target.pin || '').trim()
  ) {
    changed.push('Reset PIN');
  }
  if (updates.position !== undefined && String(updates.position) !== (target.position || '')) {
    changed.push('Jabatan');
  }
  if (updates.role !== undefined && updates.role !== target.role) {
    changed.push('Role');
  }
  if (updates.department !== undefined && String(updates.department) !== (target.department || '')) {
    changed.push('Divisi');
  }
  if (updates.subDivision !== undefined && String(updates.subDivision) !== (target.subDivision || '')) {
    changed.push('Sub-Divisi');
  }
  if (
    updates.directSupervisorId !== undefined &&
    String(updates.directSupervisorId) !== (target.directSupervisorId || '')
  ) {
    changed.push('Atasan Langsung');
  }
  if (updates.superAdminRole !== undefined && updates.superAdminRole !== getSuperAdminRole(target)) {
    changed.push('Peran Super Admin');
  }
  if (Array.isArray(updates.allowedUnits) && !areStringSetsEqual(updates.allowedUnits, target.allowedUnits || [])) {
    changed.push('Akses Unit');
  }
  if (
    Array.isArray(updates.allowedNavMenus) &&
    !areStringSetsEqual(updates.allowedNavMenus, target.allowedNavMenus || [])
  ) {
    changed.push('Menu Navigasi');
  }
  if (
    Array.isArray(updates.allowedPolicyMenus) &&
    !areStringSetsEqual(updates.allowedPolicyMenus, target.allowedPolicyMenus || [])
  ) {
    changed.push('Menu Kebijakan');
  }
  return changed;
}

export function applyUserAccessChange(params: {
  users: UserAccount[];
  superAdminSettings: SuperAdminSettings;
  action: UserAccessChangeAction;
  payload: Record<string, unknown>;
}): { ok: boolean; error?: string; users: UserAccount[]; superAdminSettings: SuperAdminSettings; changedFields?: string[] } {
  const { action, payload } = params;
  let nextUsers = (params.users || []).map((u) => ensureUserGranularPermissions({ ...u }));
  let nextSettings: SuperAdminSettings = {
    requireMakerReleaser: params.superAdminSettings?.requireMakerReleaser ?? true,
    _defaultsSeeded: Boolean(params.superAdminSettings?._defaultsSeeded ?? true)
  };

  const countReleasers = (list: UserAccount[]) => list.filter((u) => getSuperAdminRole(u) === 'releaser').length;

  if (action === 'ADD_USER') {
    const rawUser = payload.user as UserAccount | undefined;
    if (!rawUser || !rawUser.email || !rawUser.name) {
      return { ok: false, error: 'Data akun karyawan baru tidak lengkap.', users: nextUsers, superAdminSettings: nextSettings };
    }
    if (nextUsers.some((u) => (u.email || '').trim().toLowerCase() === rawUser.email.trim().toLowerCase())) {
      return { ok: false, error: 'Email sudah terdaftar pada akun lain.', users: nextUsers, superAdminSettings: nextSettings };
    }
    nextUsers = [...nextUsers, ensureUserGranularPermissions({ ...rawUser })];
    return { ok: true, users: nextUsers, superAdminSettings: nextSettings };
  }

  if (action === 'UPDATE_USER_FIELD') {
    const userId = String(payload.userId || '');
    const field = String(payload.field || '') as keyof UserAccount;
    const value = String(payload.value ?? '');
    if (field === 'email') {
      const cleanEmail = value.trim().toLowerCase();
      if (!cleanEmail) return { ok: false, error: 'Email tidak boleh kosong.', users: nextUsers, superAdminSettings: nextSettings };
      if (nextUsers.some((u) => u.id !== userId && (u.email || '').trim().toLowerCase() === cleanEmail)) {
        return { ok: false, error: 'Email sudah digunakan oleh akun lain.', users: nextUsers, superAdminSettings: nextSettings };
      }
    }
    nextUsers = nextUsers.map((u) =>
      u.id === userId ? ensureUserGranularPermissions({ ...u, [field]: field === 'email' ? value.trim().toLowerCase() : value.trim() }) : u
    );
    return { ok: true, users: nextUsers, superAdminSettings: nextSettings };
  }

  if (action === 'UPDATE_USER_POSITION') {
    const userId = String(payload.userId || '');
    const position = String(payload.position || '');
    const role = (String(payload.role || 'staff') as UserRole) || 'staff';
    nextUsers = nextUsers.map((u) =>
      u.id === userId ? ensureUserGranularPermissions({ ...u, position, role }) : u
    );
    return { ok: true, users: nextUsers, superAdminSettings: nextSettings };
  }

  if (action === 'TOGGLE_USER_PERMISSION') {
    const userId = String(payload.userId || '');
    const key = String(payload.key || '') as 'allowedUnits' | 'allowedNavMenus' | 'allowedPolicyMenus';
    const itemVal = String(payload.itemVal || '');
    const checked = Boolean(payload.checked);
    nextUsers = nextUsers.map((u) => {
      if (u.id !== userId) return u;
      const list = Array.isArray(u[key]) ? [...u[key]] : [];
      const updatedList = checked
        ? list.includes(itemVal)
          ? list
          : [...list, itemVal]
        : list.filter((x) => x !== itemVal);
      return ensureUserGranularPermissions({
        ...u,
        [key]: updatedList,
        ...(key === 'allowedNavMenus' ? { _lpjNavMigrated: true, _analyticsNavMigrated: true, _profileNavMigrated: true } : {})
      });
    });
    return { ok: true, users: nextUsers, superAdminSettings: nextSettings };
  }

  if (action === 'DELETE_USER') {
    const userId = String(payload.userId || '');
    const target = nextUsers.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'Akun target tidak ditemukan.', users: nextUsers, superAdminSettings: nextSettings };
    }
    const remaining = nextUsers.filter((u) => u.id !== userId);
    if (nextSettings.requireMakerReleaser && getSuperAdminRole(target) === 'releaser' && countReleasers(remaining) === 0) {
      return {
        ok: false,
        error: 'Tidak dapat menghapus Super Admin Releaser terakhir selama alur Maker–Releaser aktif.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    return { ok: true, users: remaining, superAdminSettings: nextSettings };
  }

  if (action === 'UPDATE_SUPER_ADMIN_ROLE') {
    const userId = String(payload.userId || '');
    const superAdminRole = (String(payload.superAdminRole || 'none') as SuperAdminRole) || 'none';
    const target = nextUsers.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'Akun target tidak ditemukan.', users: nextUsers, superAdminSettings: nextSettings };
    }
    const updated = nextUsers.map((u) =>
      u.id === userId ? ensureUserGranularPermissions({ ...u, superAdminRole }) : u
    );
    if (nextSettings.requireMakerReleaser && countReleasers(updated) === 0) {
      return {
        ok: false,
        error: 'Minimal harus terdapat 1 akun Super Admin Releaser aktif.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    return { ok: true, users: updated, superAdminSettings: nextSettings };
  }

  if (action === 'UPDATE_SUPER_ADMIN_SETTINGS') {
    const requireMakerReleaser = Boolean(payload.requireMakerReleaser);
    if (requireMakerReleaser && countReleasers(nextUsers) === 0) {
      return {
        ok: false,
        error: 'Tetapkan minimal 1 Super Admin Releaser terlebih dahulu sebelum mengaktifkan mode Maker–Releaser.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    nextSettings = { ...nextSettings, requireMakerReleaser, _defaultsSeeded: true };
    return { ok: true, users: nextUsers, superAdminSettings: nextSettings };
  }

  if (action === 'UPDATE_USER_BATCH') {
    const typedPayload = payload as Partial<UpdateUserBatchPayload>;
    const userId = String(typedPayload.userId || '');
    const target = nextUsers.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'Akun target tidak ditemukan.', users: nextUsers, superAdminSettings: nextSettings };
    }
    const rawUpdates = typedPayload.updates;
    if (!rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
      return {
        ok: false,
        error: 'Data perubahan akun (updates) tidak ditemukan atau tidak valid.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    const patch = rawUpdates as Partial<UserAccount>;
    if (patch.email !== undefined) {
      const cleanEmail = String(patch.email || '').trim().toLowerCase();
      if (!cleanEmail) return { ok: false, error: 'Email tidak boleh kosong.', users: nextUsers, superAdminSettings: nextSettings };
      if (nextUsers.some((u) => u.id !== userId && (u.email || '').trim().toLowerCase() === cleanEmail)) {
        return { ok: false, error: 'Email sudah digunakan oleh akun lain.', users: nextUsers, superAdminSettings: nextSettings };
      }
    }
    if (patch.name !== undefined && !String(patch.name || '').trim()) {
      return { ok: false, error: 'Nama karyawan tidak boleh kosong.', users: nextUsers, superAdminSettings: nextSettings };
    }
    const requestedChangedFields = getChangedUserBatchFields(target, patch);
    if (requestedChangedFields.length === 0) {
      return {
        ok: false,
        error: 'Tidak ada perubahan akun yang diterapkan (patch kosong atau sama dengan data saat ini).',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    let appliedUser: UserAccount | null = null;
    const updated = nextUsers.map((u) => {
      if (u.id !== userId) return u;
      appliedUser = ensureUserGranularPermissions({
        ...u,
        ...(patch.name !== undefined ? { name: String(patch.name).trim() } : {}),
        ...(patch.email !== undefined ? { email: String(patch.email).trim().toLowerCase() } : {}),
        ...(patch.pin !== undefined && String(patch.pin).trim() ? { pin: String(patch.pin).trim() } : {}),
        ...(patch.position !== undefined ? { position: String(patch.position) } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.department !== undefined ? { department: String(patch.department) } : {}),
        ...(patch.subDivision !== undefined ? { subDivision: String(patch.subDivision) } : {}),
        ...(patch.directSupervisorId !== undefined ? { directSupervisorId: String(patch.directSupervisorId) } : {}),
        ...(patch.superAdminRole !== undefined ? { superAdminRole: patch.superAdminRole } : {}),
        ...(Array.isArray(patch.allowedUnits) ? { allowedUnits: [...patch.allowedUnits] } : {}),
        ...(Array.isArray(patch.allowedNavMenus)
          ? { allowedNavMenus: [...patch.allowedNavMenus], _lpjNavMigrated: true, _analyticsNavMigrated: true, _profileNavMigrated: true }
          : {}),
        ...(Array.isArray(patch.allowedPolicyMenus) ? { allowedPolicyMenus: [...patch.allowedPolicyMenus] } : {})
      });
      return appliedUser;
    });
    const effectiveChangedFields = appliedUser ? getChangedUserBatchFields(target, appliedUser) : [];
    if (effectiveChangedFields.length === 0) {
      return {
        ok: false,
        error: 'Tidak ada perubahan akun yang berubah setelah aturan hak akses dijalankan.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    if (nextSettings.requireMakerReleaser && countReleasers(updated) === 0) {
      return {
        ok: false,
        error: 'Minimal harus terdapat 1 akun Super Admin Releaser aktif.',
        users: nextUsers,
        superAdminSettings: nextSettings
      };
    }
    return { ok: true, users: updated, superAdminSettings: nextSettings, changedFields: effectiveChangedFields };
  }

  return { ok: false, error: 'Tipe aksi perubahan tidak dikenali.', users: nextUsers, superAdminSettings: nextSettings };
}

export function ensureFourLayerApprovalMatrix(matrix: ApprovalMatrixLayer[] = []): ApprovalMatrixLayer[] {
  const base = Array.isArray(matrix) ? [...matrix] : [];
  const rawL1 = base[0];
  const rawL2 = base[1];
  const rawL3 = base[2];
  const l2Max = Number(rawL2?.maxAmount) || 25000000;
  const isLegacy10mDefault = Number(rawL1?.maxAmount) === 10000000 && !rawL1?._migrated25m;
  const l1Max = isLegacy10mDefault ? l2Max : Number(rawL1?.maxAmount) || l2Max;
  const l3Max = base.length >= 4 && Number(rawL3?.maxAmount) ? Number(rawL3.maxAmount) : 100000000;
  const l2Min = l1Max < l2Max ? l1Max + 1 : 0;
  return [
    {
      id: 'L1',
      layer: 1,
      role: 'Supervisor (Opsional) / Manager',
      minAmount: 0,
      maxAmount: l1Max,
      note: `Layer 1 (Rp 0 s/d ${formatIDR(l1Max)}): Approval SPV (bila ada di divisi) & Manager, lalu wajib lanjut ke General Manager`,
      _migrated25m: true
    },
    {
      id: 'L2',
      layer: 2,
      role: 'General Manager',
      minAmount: l2Min,
      maxAmount: l2Max,
      note:
        l2Min === 0
          ? `Layer 2 (Rp 0 s/d ${formatIDR(l2Max)}): Wajib approval General Manager (atau Direktur bila divisi tanpa SPV & tanpa GM)`
          : `Layer 2 (${formatIDR(l2Min)} s/d ${formatIDR(l2Max)}): Dilanjutkan ke General Manager (GM)`
    },
    {
      id: 'L3',
      layer: 3,
      role: 'Direktur',
      minAmount: l2Max + 1,
      maxAmount: l3Max,
      note: `Layer 3 (${formatIDR(l2Max + 1)} s/d ${formatIDR(l3Max)} atau Tanpa Potongan PPh / URGENT / Over-Limit SOP): Dilanjutkan ke Direktur`
    },
    {
      id: 'L4',
      layer: 4,
      role: 'Direktur Utama',
      minAmount: l3Max + 1,
      maxAmount: 999999999999,
      note: `Layer 4 (> ${formatIDR(l3Max)}): Otorisasi final Direktur Utama`
    }
  ];
}

function classifyRuleLayerTier(role: string): 1 | 2 | 3 | 4 {
  const rLow = (role || '').trim().toLowerCase();
  if (rLow.includes('direktur utama')) return 4;
  if (rLow.includes('direktur')) return 3;
  if (rLow.includes('general manager') || rLow === 'gm') return 2;
  return 1;
}

export function getDefaultMinAmountForRuleRole(
  role: string,
  approvalMatrix: ApprovalMatrixLayer[] = DEFAULT_APPROVAL_MATRIX
): number {
  const normalized = ensureFourLayerApprovalMatrix(approvalMatrix);
  const l2Max = Number(normalized[1]?.maxAmount) || 25000000;
  const l3Max = Number(normalized[2]?.maxAmount) || 100000000;
  const tier = classifyRuleLayerTier(role);
  if (tier === 4) return l3Max;
  if (tier === 3) return l2Max;
  return 0;
}

export function buildDefaultDivisionRuleLayers(
  approvalMatrix: ApprovalMatrixLayer[] = DEFAULT_APPROVAL_MATRIX
): DivisionApprovalRule['layers'] {
  const normalized = ensureFourLayerApprovalMatrix(approvalMatrix);
  const l2Max = Number(normalized[1]?.maxAmount) || 25000000;
  const l3Max = Number(normalized[2]?.maxAmount) || 100000000;
  return [
    { role: 'Supervisor / Manager', assignedUserId: '', minAmount: 0 },
    { role: 'General Manager', assignedUserId: '', minAmount: 0 },
    { role: 'Direktur Bagian', assignedUserId: '', minAmount: l2Max },
    { role: 'Direktur Utama', assignedUserId: '', minAmount: l3Max }
  ];
}

export function getDivisionRuleThresholdIssues(
  rule: DivisionApprovalRule,
  approvalMatrix: ApprovalMatrixLayer[] = DEFAULT_APPROVAL_MATRIX
): string[] {
  const normalized = ensureFourLayerApprovalMatrix(approvalMatrix);
  const l2Max = Number(normalized[1]?.maxAmount) || 25000000;
  const l3Max = Number(normalized[2]?.maxAmount) || 100000000;
  const layers = Array.isArray(rule?.layers) ? rule.layers : [];
  const issues: string[] = [];

  let seenDirUtama = false;
  let hasDir = false;
  let hasDirUtama = false;

  layers.forEach((ly, idx) => {
    const tier = classifyRuleLayerTier(ly.role);
    const minVal = Number(ly.minAmount) || 0;
    if (tier === 3) hasDir = true;
    if (tier === 4) hasDirUtama = true;

    if (seenDirUtama && tier < 4) {
      issues.push(`Layer ${idx + 1} (${ly.role}) duplikat setelah Direktur Utama`);
      return;
    }
    if (tier === 4) {
      seenDirUtama = true;
      if (minVal !== l3Max) {
        issues.push(`${ly.role} mulai di ${formatIDR(minVal)} (standar matriks: > ${formatIDR(l3Max)})`);
      }
    } else if (tier === 3) {
      if (minVal !== l2Max) {
        issues.push(`${ly.role} mulai di ${formatIDR(minVal)} (standar matriks: > ${formatIDR(l2Max)})`);
      }
    } else if (minVal > 0) {
      issues.push(`${ly.role} mulai di ${formatIDR(minVal)} (standar matriks: Rp 0)`);
    }
  });

  if (!hasDir) {
    issues.push(`Belum ada layer Direktur untuk nominal > ${formatIDR(l2Max)} s/d ${formatIDR(l3Max)}`);
  }
  if (!hasDirUtama) {
    issues.push(`Belum ada layer Direktur Utama untuk nominal > ${formatIDR(l3Max)}`);
  }

  return issues;
}

export function alignDivisionRuleLayersToMatrix(
  rule: DivisionApprovalRule,
  approvalMatrix: ApprovalMatrixLayer[] = DEFAULT_APPROVAL_MATRIX
): DivisionApprovalRule {
  const normalized = ensureFourLayerApprovalMatrix(approvalMatrix);
  const l2Max = Number(normalized[1]?.maxAmount) || 25000000;
  const l3Max = Number(normalized[2]?.maxAmount) || 100000000;

  let seenDirUtama = false;
  const cleanedLayers = (Array.isArray(rule.layers) ? rule.layers : [])
    .filter((ly) => {
      const tier = classifyRuleLayerTier(ly.role);
      if (seenDirUtama && tier < 4) return false;
      if (tier === 4) seenDirUtama = true;
      return true;
    })
    .map((ly) => ({
      ...ly,
      minAmount: getDefaultMinAmountForRuleRole(ly.role, normalized)
    }));

  const hasDir = cleanedLayers.some((ly) => classifyRuleLayerTier(ly.role) === 3);
  if (!hasDir) {
    const dirLayer = { role: 'Direktur Bagian', assignedUserId: '', minAmount: l2Max };
    const dirUtamaIdx = cleanedLayers.findIndex((ly) => classifyRuleLayerTier(ly.role) === 4);
    if (dirUtamaIdx >= 0) cleanedLayers.splice(dirUtamaIdx, 0, dirLayer);
    else cleanedLayers.push(dirLayer);
  }

  const hasDirUtama = cleanedLayers.some((ly) => classifyRuleLayerTier(ly.role) === 4);
  if (!hasDirUtama) {
    cleanedLayers.push({ role: 'Direktur Utama', assignedUserId: '', minAmount: l3Max });
  }

  return {
    ...rule,
    layers: cleanedLayers,
    _migratedTierLimits: true
  };
}

export function normalizeDivisionApprovalRules(
  rules: DivisionApprovalRule[] = [],
  approvalMatrix: ApprovalMatrixLayer[] = DEFAULT_APPROVAL_MATRIX
): DivisionApprovalRule[] {
  if (!Array.isArray(rules)) return [];
  const normalizedMatrix = ensureFourLayerApprovalMatrix(approvalMatrix);
  return rules.map((rule) => {
    if (!rule || rule._migratedTierLimits) return rule;
    const issues = getDivisionRuleThresholdIssues(rule, normalizedMatrix);
    if (issues.length === 0) return rule;
    return alignDivisionRuleLayersToMatrix(rule, normalizedMatrix);
  });
}

export function canUserApproveLayer(
  user: UserAccount | undefined,
  exp: Expense | undefined,
  layerRole: string,
  stepObj: ApprovalStep | null | undefined,
  allUsers: UserAccount[]
): boolean {
  if (!user || !exp) return false;
  if ((exp.requester || '').trim().toLowerCase() === (user.name || '').trim().toLowerCase()) {
    return false;
  }
  if (exp.beneficiaryName && exp.beneficiaryName.trim().toLowerCase() === (user.name || '').trim().toLowerCase()) {
    return false;
  }
  const targetUserId = stepObj && stepObj.assignedUserId ? stepObj.assignedUserId : '';
  if (targetUserId) {
    return user.id === targetUserId;
  }

  const pos = (user.position || '').trim().toLowerCase();
  if (pos.includes('staff') || pos.includes('operator')) return false;

  const r = (layerRole || '').trim().toLowerCase();
  const isDirUtama = pos.includes('direktur utama');
  const isDirBiasa = pos.includes('direktur') && !isDirUtama;
  const isGM = pos.includes('general manager') || pos === 'gm';
  const isSpvOrMgr = (pos.includes('supervisor') || pos.includes('spv') || pos.includes('manager')) && !isGM;

  if (r.includes('direktur utama')) return isDirUtama;
  if (r.includes('direktur')) return isDirBiasa;
  if (r.includes('general manager') || r === 'gm') return isGM;
  if (r.includes('supervisor') || r.includes('manager') || r.includes('spv')) {
    if (!isSpvOrMgr) return false;
    const wantsOnlyManager = r.includes('manager') && !r.includes('supervisor') && !r.includes('spv');
    const wantsOnlySpv = (r.includes('supervisor') || r.includes('spv')) && !r.includes('manager');
    if (wantsOnlyManager && getApproverSeniority(user) !== 2) return false;
    if (wantsOnlySpv && getApproverSeniority(user) !== 1) return false;

    const reqUser = allUsers.find((u) => (u.name || '').trim().toLowerCase() === (exp.requester || '').trim().toLowerCase());
    if (reqUser && reqUser.directSupervisorId) {
      const supUser = allUsers.find((u) => u.id === reqUser.directSupervisorId);
      const supMatchesLayer =
        supUser &&
        (!wantsOnlyManager || getApproverSeniority(supUser) === 2) &&
        (!wantsOnlySpv || getApproverSeniority(supUser) === 1);
      if (supMatchesLayer) return user.id === reqUser.directSupervisorId;
    }
    const userDept = (user.department || '').trim().toLowerCase();
    const expDept = (exp.division || '').trim().toLowerCase();
    if (userDept && expDept && !userDept.includes('finance & accounting')) {
      if (userDept !== expDept) return false;
      const userSub = (user.subDivision || '').trim().toLowerCase();
      const expSub = (exp.subDivision || '').trim().toLowerCase();
      if (userSub && expSub && userSub !== expSub) return false;
      return true;
    }
    return true;
  }
  return pos === r;
}

export function getActivePendingApprovalLayer(exp: Expense | undefined): ApprovalStep | undefined {
  if (!exp || exp.status !== 'Menunggu Approval') return undefined;
  return (exp.approvalChain || []).find((l) => l.status === 'Pending');
}

export function isExpensePendingApprovalForUser(
  exp: Expense | undefined,
  user: UserAccount | undefined,
  allUsers: UserAccount[] = []
): boolean {
  if (!exp || !user || exp.status !== 'Menunggu Approval') return false;
  const pendingLayer = getActivePendingApprovalLayer(exp);
  if (!pendingLayer) return false;
  return canUserApproveLayer(user, exp, pendingLayer.role, pendingLayer, allUsers);
}

const INDONESIAN_MONTH_NUM: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mei: 5,
  may: 5,
  jun: 6,
  jul: 7,
  agu: 8,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  des: 12,
  dec: 12
};

export function normalizeFinanceSlaSettings(raw?: Partial<FinanceSlaSettings> | null): FinanceSlaSettings {
  const anchorMode = raw?.anchorMode === 'created' ? 'created' : 'full_approval';
  const dayMode: FinanceSlaDayMode =
    raw?.dayMode === 'workdays_mon_fri' || raw?.dayMode === 'calendar' ? raw.dayMode : 'workdays_mon_sat';
  const rawTime = (raw?.cutoffTime || DEFAULT_FINANCE_SLA_SETTINGS.cutoffTime).trim();
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(rawTime);
  const hh = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 14;
  const mm = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  const cutoffTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const rawNormal = Number(raw?.normalDays);
  const normalDays = Number.isFinite(rawNormal) ? Math.min(30, Math.max(0, Math.round(rawNormal))) : DEFAULT_FINANCE_SLA_SETTINGS.normalDays;
  const rawAfter = Number(raw?.afterCutoffDays);
  const afterCutoffDays = Number.isFinite(rawAfter) ? Math.min(30, Math.max(0, Math.round(rawAfter))) : DEFAULT_FINANCE_SLA_SETTINGS.afterCutoffDays;
  const pauseOnHold = typeof raw?.pauseOnHold === 'boolean' ? raw.pauseOnHold : DEFAULT_FINANCE_SLA_SETTINGS.pauseOnHold;

  return {
    anchorMode,
    cutoffTime,
    normalDays,
    afterCutoffDays,
    dayMode,
    pauseOnHold
  };
}

function parseIsoDateUtc(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function formatUtcIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addCalendarDaysIso(dateStr: string, deltaDays: number): string {
  const dt = parseIsoDateUtc(dateStr);
  if (!dt) return dateStr;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcIsoDate(dt);
}

export function isSlaWorkingDay(dateStr: string, dayMode: FinanceSlaDayMode = 'workdays_mon_sat'): boolean {
  if (dayMode === 'calendar') return true;
  const dt = parseIsoDateUtc(dateStr);
  if (!dt) return true;
  const dow = dt.getUTCDay(); // 0 = Sun, 6 = Sat
  if (dayMode === 'workdays_mon_sat') return dow !== 0;
  return dow !== 0 && dow !== 6;
}

export function normalizeToNextSlaWorkingDay(dateStr: string, dayMode: FinanceSlaDayMode = 'workdays_mon_sat'): string {
  if (!parseIsoDateUtc(dateStr)) return dateStr;
  let cur = dateStr;
  let guard = 0;
  while (!isSlaWorkingDay(cur, dayMode) && guard < 14) {
    cur = addCalendarDaysIso(cur, 1);
    guard++;
  }
  return cur;
}

export function addSlaWorkdays(startDateStr: string, days: number, dayMode: FinanceSlaDayMode = 'workdays_mon_sat'): string {
  if (!parseIsoDateUtc(startDateStr) || days <= 0) return startDateStr;
  let cur = startDateStr;
  let remaining = Math.round(days);
  let guard = 0;
  while (remaining > 0 && guard < 365) {
    cur = addCalendarDaysIso(cur, 1);
    if (isSlaWorkingDay(cur, dayMode)) {
      remaining--;
    }
    guard++;
  }
  return cur;
}

export function countSlaWorkdaysBetween(
  startDateStr: string,
  endDateStr: string,
  dayMode: FinanceSlaDayMode = 'workdays_mon_sat'
): number {
  const startDt = parseIsoDateUtc(startDateStr);
  const endDt = parseIsoDateUtc(endDateStr);
  if (!startDt || !endDt || startDateStr === endDateStr) return 0;
  const forward = startDateStr < endDateStr;
  let cur = forward ? startDateStr : endDateStr;
  const target = forward ? endDateStr : startDateStr;
  let count = 0;
  let guard = 0;
  while (cur < target && guard < 1000) {
    cur = addCalendarDaysIso(cur, 1);
    if (isSlaWorkingDay(cur, dayMode)) {
      count++;
    }
    guard++;
  }
  return forward ? count : -count;
}

export function parseIndonesianDisplayDateTime(str?: string): { date: string; time: string } | null {
  if (!str) return null;
  const clean = str.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})(?:[,\sT]+(\d{2}:\d{2}))?/.exec(clean);
  if (isoMatch) {
    return { date: isoMatch[1], time: isoMatch[2] || '09:00' };
  }
  const idMatch = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:[,\s]+(\d{1,2}:\d{2}))?/.exec(clean);
  if (!idMatch) return null;
  const day = String(Number(idMatch[1])).padStart(2, '0');
  const monNum = INDONESIAN_MONTH_NUM[idMatch[2].toLowerCase()];
  const year = idMatch[3];
  if (!monNum) return null;
  const timeRaw = idMatch[4] || '09:00';
  const [hh, mm] = timeRaw.split(':');
  return {
    date: `${year}-${String(monNum).padStart(2, '0')}-${day}`,
    time: `${String(Number(hh || 9)).padStart(2, '0')}:${String(Number(mm || 0)).padStart(2, '0')}`
  };
}

export function getFinanceSlaDayModeLabel(dayMode: FinanceSlaDayMode): string {
  if (dayMode === 'workdays_mon_sat') return 'Hari Kerja (Senin–Sabtu)';
  if (dayMode === 'workdays_mon_fri') return 'Hari Kerja (Senin–Jumat)';
  return 'Hari Kalender';
}

export type FinanceSlaStatus =
  | 'waiting_approval'
  | 'on_track'
  | 'due_today'
  | 'overdue'
  | 'paused'
  | 'completed_ontime'
  | 'completed_late'
  | 'not_applicable';

export interface FinanceSlaEvaluation {
  status: FinanceSlaStatus;
  anchorDate: string;
  anchorTime: string;
  effectiveAnchorDate: string;
  anchorSourceLabel: string;
  cutoffApplied: boolean;
  targetDays: number;
  pausedWorkdays: number;
  baseDeadlineDate: string;
  deadlineDate: string;
  remainingWorkdays: number;
  overdueWorkdays: number;
  badgeLabel: string;
  detailLabel: string;
  dayModeLabel: string;
}

function calculateHoldPausedWorkdays(params: {
  exp: Expense;
  effectiveAnchorDate: string;
  evaluationEndDate: string;
  dayMode: FinanceSlaDayMode;
  pauseOnHold: boolean;
}): number {
  const { exp, effectiveAnchorDate, evaluationEndDate, dayMode, pauseOnHold } = params;
  if (!pauseOnHold) return 0;

  let rawIntervals: ExpenseHoldInterval[] = Array.isArray(exp.holdIntervals) ? [...exp.holdIntervals] : [];
  if (rawIntervals.length === 0 && exp.heldAt) {
    const startParsed = parseIndonesianDisplayDateTime(exp.heldAt);
    if (startParsed) {
      const endParsed = exp.holdResolvedAt ? parseIndonesianDisplayDateTime(exp.holdResolvedAt) : null;
      rawIntervals = [
        {
          startDate: startParsed.date,
          endDate: endParsed?.date || (exp.status === 'Hold Finance' ? undefined : exp.disbursedDate || undefined)
        }
      ];
    }
  }
  if (rawIntervals.length === 0) return 0;

  const clamped = rawIntervals
    .map((iv) => {
      const s = iv.startDate < effectiveAnchorDate ? effectiveAnchorDate : iv.startDate;
      const rawEnd = iv.endDate || evaluationEndDate;
      const e = rawEnd > evaluationEndDate ? evaluationEndDate : rawEnd;
      return s < e ? { startDate: s, endDate: e } : null;
    })
    .filter((iv): iv is { startDate: string; endDate: string } => Boolean(iv))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  if (clamped.length === 0) return 0;

  const merged: { startDate: string; endDate: string }[] = [clamped[0]];
  for (let i = 1; i < clamped.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = clamped[i];
    if (cur.startDate <= prev.endDate) {
      if (cur.endDate > prev.endDate) prev.endDate = cur.endDate;
    } else {
      merged.push(cur);
    }
  }

  return merged.reduce((sum, iv) => sum + Math.max(0, countSlaWorkdaysBetween(iv.startDate, iv.endDate, dayMode)), 0);
}

export function evaluateFinanceSla(
  exp: Expense,
  rawSettings?: Partial<FinanceSlaSettings> | null,
  todayDateStr: string = getLocalTodayDateStr()
): FinanceSlaEvaluation {
  const settings = normalizeFinanceSlaSettings(rawSettings);
  const dayModeLabel = getFinanceSlaDayModeLabel(settings.dayMode);

  if (exp.status === 'Dibatalkan' || exp.status === 'Ditolak') {
    return {
      status: 'not_applicable',
      anchorDate: exp.date || '',
      anchorTime: (exp.time || '09:00').slice(0, 5),
      effectiveAnchorDate: exp.date || '',
      anchorSourceLabel: '-',
      cutoffApplied: false,
      targetDays: settings.normalDays,
      pausedWorkdays: 0,
      baseDeadlineDate: '',
      deadlineDate: '',
      remainingWorkdays: 0,
      overdueWorkdays: 0,
      badgeLabel: '-',
      detailLabel: 'Dokumen tidak diproses Finance',
      dayModeLabel
    };
  }

  if (settings.anchorMode === 'full_approval' && exp.status === 'Menunggu Approval') {
    const pendingLayer = getActivePendingApprovalLayer(exp);
    const totalPending = (exp.approvalChain || []).filter((l) => l.status === 'Pending').length;
    return {
      status: 'waiting_approval',
      anchorDate: '',
      anchorTime: '',
      effectiveAnchorDate: '',
      anchorSourceLabel: 'Setelah Full Approval',
      cutoffApplied: false,
      targetDays: settings.normalDays,
      pausedWorkdays: 0,
      baseDeadlineDate: '',
      deadlineDate: '',
      remainingWorkdays: 0,
      overdueWorkdays: 0,
      badgeLabel: pendingLayer ? `Menunggu L${pendingLayer.layer}` : 'Menunggu Full Approval',
      detailLabel: `SLA Finance (H+${settings.normalDays}/H+${settings.afterCutoffDays}, ${dayModeLabel}) mulai dihitung setelah ${totalPending || 1} layer tersisa Full Approved`,
      dayModeLabel
    };
  }

  let anchorDate = exp.date || todayDateStr;
  let anchorTime = (exp.time || '09:00').slice(0, 5);
  let anchorSourceLabel = 'Pengajuan Dibuat';

  if (settings.anchorMode === 'full_approval') {
    anchorSourceLabel = 'Full Approval';
    if (exp.fullApprovedDate && parseIsoDateUtc(exp.fullApprovedDate)) {
      anchorDate = exp.fullApprovedDate;
      anchorTime = (exp.fullApprovedTime || '09:00').slice(0, 5);
    } else {
      const approvedSteps = (exp.approvalChain || []).filter((s) => s.status === 'Approved' && s.timestamp);
      const lastApproved = approvedSteps[approvedSteps.length - 1];
      const parsedLast = lastApproved?.timestamp ? parseIndonesianDisplayDateTime(lastApproved.timestamp) : null;
      if (parsedLast) {
        anchorDate = parsedLast.date;
        anchorTime = parsedLast.time;
      }
    }
  }

  if (!parseIsoDateUtc(anchorDate)) {
    anchorDate = todayDateStr;
  }

  const shiftedFromOffDay = !isSlaWorkingDay(anchorDate, settings.dayMode);
  const effectiveAnchorDate = shiftedFromOffDay ? normalizeToNextSlaWorkingDay(anchorDate, settings.dayMode) : anchorDate;
  const cutoffApplied = !shiftedFromOffDay && anchorTime > settings.cutoffTime;
  const targetDays = cutoffApplied ? settings.afterCutoffDays : settings.normalDays;
  const baseDeadlineDate = addSlaWorkdays(effectiveAnchorDate, targetDays, settings.dayMode);

  const evalEndDate = exp.status === 'Dicairkan' && exp.disbursedDate ? exp.disbursedDate : todayDateStr;
  const pausedWorkdays = calculateHoldPausedWorkdays({
    exp,
    effectiveAnchorDate,
    evaluationEndDate: evalEndDate,
    dayMode: settings.dayMode,
    pauseOnHold: settings.pauseOnHold
  });
  const deadlineDate =
    pausedWorkdays > 0 ? addSlaWorkdays(baseDeadlineDate, pausedWorkdays, settings.dayMode) : baseDeadlineDate;

  if (exp.status === 'Dicairkan') {
    const doneDate = exp.disbursedDate && parseIsoDateUtc(exp.disbursedDate) ? exp.disbursedDate : todayDateStr;
    const diff = countSlaWorkdaysBetween(deadlineDate, doneDate, settings.dayMode);
    if (diff > 0) {
      return {
        status: 'completed_late',
        anchorDate,
        anchorTime,
        effectiveAnchorDate,
        anchorSourceLabel,
        cutoffApplied,
        targetDays,
        pausedWorkdays,
        baseDeadlineDate,
        deadlineDate,
        remainingWorkdays: 0,
        overdueWorkdays: diff,
        badgeLabel: `Cair (+${diff}h lewat SLA)`,
        detailLabel: `Cair ${formatDateID(doneDate)} (target ${formatDateID(deadlineDate)}, H+${targetDays}${pausedWorkdays > 0 ? ` + ${pausedWorkdays}h jeda Hold` : ''})`,
        dayModeLabel
      };
    }
    return {
      status: 'completed_ontime',
      anchorDate,
      anchorTime,
      effectiveAnchorDate,
      anchorSourceLabel,
      cutoffApplied,
      targetDays,
      pausedWorkdays,
      baseDeadlineDate,
      deadlineDate,
      remainingWorkdays: 0,
      overdueWorkdays: 0,
      badgeLabel: 'Cair Tepat SLA',
      detailLabel: `Cair ${formatDateID(doneDate)} sesuai batas ${formatDateID(deadlineDate)} (H+${targetDays}${pausedWorkdays > 0 ? ` + ${pausedWorkdays}h jeda Hold` : ''})`,
      dayModeLabel
    };
  }

  if (exp.status === 'Hold Finance' && settings.pauseOnHold) {
    return {
      status: 'paused',
      anchorDate,
      anchorTime,
      effectiveAnchorDate,
      anchorSourceLabel,
      cutoffApplied,
      targetDays,
      pausedWorkdays,
      baseDeadlineDate,
      deadlineDate,
      remainingWorkdays: Math.max(0, countSlaWorkdaysBetween(todayDateStr, deadlineDate, settings.dayMode)),
      overdueWorkdays: 0,
      badgeLabel: pausedWorkdays > 0 ? `SLA Dijeda (${pausedWorkdays}h Hold)` : 'SLA Dijeda (Hold)',
      detailLabel: `Hitungan SLA dijeda selama Hold Finance${pausedWorkdays > 0 ? ` (${pausedWorkdays} hari kerja terhitung jeda)` : ''}`,
      dayModeLabel
    };
  }

  const remaining = countSlaWorkdaysBetween(todayDateStr, deadlineDate, settings.dayMode);
  if (remaining < 0) {
    const overdueWorkdays = Math.abs(remaining);
    return {
      status: 'overdue',
      anchorDate,
      anchorTime,
      effectiveAnchorDate,
      anchorSourceLabel,
      cutoffApplied,
      targetDays,
      pausedWorkdays,
      baseDeadlineDate,
      deadlineDate,
      remainingWorkdays: 0,
      overdueWorkdays,
      badgeLabel: `Lewat SLA +${overdueWorkdays}h`,
      detailLabel: `Melewati target ${formatDateID(deadlineDate)} (H+${targetDays}${cutoffApplied ? ` > ${settings.cutoffTime}` : ` ≤ ${settings.cutoffTime}`}${pausedWorkdays > 0 ? `, jeda Hold ${pausedWorkdays}h` : ''})`,
      dayModeLabel
    };
  }

  if (remaining === 0) {
    return {
      status: 'due_today',
      anchorDate,
      anchorTime,
      effectiveAnchorDate,
      anchorSourceLabel,
      cutoffApplied,
      targetDays,
      pausedWorkdays,
      baseDeadlineDate,
      deadlineDate,
      remainingWorkdays: 0,
      overdueWorkdays: 0,
      badgeLabel: `Jatuh Tempo Hari Ini (H+${targetDays})`,
      detailLabel: `Batas akhir proses Finance hari ini ${formatDateID(deadlineDate)} (${anchorSourceLabel} ${formatDateID(anchorDate)} ${anchorTime})`,
      dayModeLabel
    };
  }

  return {
    status: 'on_track',
    anchorDate,
    anchorTime,
    effectiveAnchorDate,
    anchorSourceLabel,
    cutoffApplied,
    targetDays,
    pausedWorkdays,
    baseDeadlineDate,
    deadlineDate,
    remainingWorkdays: remaining,
    overdueWorkdays: 0,
    badgeLabel: `SLA ${formatDateID(deadlineDate)} (H+${targetDays})`,
    detailLabel: `Sisa ${remaining} hari kerja menuju ${formatDateID(deadlineDate)} (${anchorSourceLabel} ${formatDateID(anchorDate)} ${anchorTime}${pausedWorkdays > 0 ? `, +${pausedWorkdays}h jeda Hold` : ''})`,
    dayModeLabel
  };
}

export function canUserDisburse(user: UserAccount | undefined): boolean {
  if (!user) return false;
  return Array.isArray(user.allowedNavMenus) && user.allowedNavMenus.includes('disbursement');
}

export function isStaffAccountingUser(user: UserAccount | undefined): boolean {
  if (!user) return false;
  const isAccPos = (user.position || '').trim().toLowerCase() === 'staff accounting';
  const hasExplicitVerifyRight = Array.isArray(user.allowedPolicyMenus) && user.allowedPolicyMenus.includes('can_verify_lpj');
  const isDefaultAisyah = user.id === 'USR-ACCOUNTING' && !user._verifyMigrated;
  return isAccPos && (hasExplicitVerifyRight || isDefaultAisyah);
}

export function isFinanceAndAccountingDept(dept?: string): boolean {
  const d = (dept || '').trim().toLowerCase();
  return d.includes('finance') || d.includes('accounting');
}

export function isExpenseVisibleToUser(
  exp: Expense | undefined,
  activeUser: UserAccount | undefined,
  allUsers: UserAccount[] = [],
  visibility: Partial<DivisionVisibilitySettings> = DEFAULT_DIVISION_VISIBILITY
): boolean {
  if (!exp || !activeUser) return false;
  const settings: DivisionVisibilitySettings = {
    ...DEFAULT_DIVISION_VISIBILITY,
    ...visibility
  };

  if (!settings.isolateNonFinanceDivisions) return true;
  if (isFinanceAndAccountingDept(activeUser.department)) return true;
  if (settings.exemptSuperAdmin && isSuperAdmin(activeUser)) return true;

  if (isOriginalRequester(activeUser, exp)) return true;
  if (exp.beneficiaryName && exp.beneficiaryName.trim().toLowerCase() === (activeUser.name || '').trim().toLowerCase()) {
    return true;
  }
  if (isSameDivision(activeUser.department, exp.division)) return true;

  if (settings.allowAssignedApproverCrossDivision) {
    const activeLayer = getActivePendingApprovalLayer(exp);
    const hasReachedOrActiveLayer =
      Array.isArray(exp.approvalChain) &&
      exp.approvalChain.some((l) => {
        const matchesUser =
          (l.assignedUserId && l.assignedUserId === activeUser.id) ||
          canUserApproveLayer(activeUser, exp, l.role, l, allUsers);
        if (!matchesUser) return false;
        if (l.status === 'Approved' || l.status === 'Rejected') return true;
        return Boolean(activeLayer && activeLayer.layer === l.layer);
      });
    if (hasReachedOrActiveLayer) return true;
  }

  return false;
}

export function isOriginalRequester(user: UserAccount | undefined, exp: Expense | undefined): boolean {
  if (!user || !exp) return false;
  return (user.name || '').trim().toLowerCase() === (exp.requester || '').trim().toLowerCase();
}

// Delegasi LPJ Pengadaan Barang masih mempertahankan aturan lama (divisi/jabatan Finance atau role finance_admin)
// agar perilaku tidak berubah sampai izin khusus LPJ Pengadaan diputuskan nanti.
export function canUserSubmitProcurementLpj(user: UserAccount | undefined): boolean {
  if (!user) return false;
  const pos = (user.position || '').trim().toLowerCase();
  const dept = (user.department || '').trim().toLowerCase();
  const isFinanceTeam = dept.includes('finance') || pos.includes('finance');
  const isEligibleFinanceRole =
    pos.includes('admin') ||
    pos.includes('tl') ||
    pos.includes('team leader') ||
    pos.includes('spv') ||
    pos.includes('supervisor') ||
    (pos.includes('manager') && !pos.includes('general manager'));
  if (user.role === 'finance_admin') return true;
  if (isFinanceTeam && isEligibleFinanceRole) return true;
  return Array.isArray(user.allowedNavMenus) && user.allowedNavMenus.includes('disbursement') && isFinanceTeam;
}

export function canUserSubmitLpjForExpense(user: UserAccount | undefined, exp: Expense | undefined): boolean {
  if (!user || !exp || exp.isReimburse) return false;
  if (isProcurementGoodsUnit(exp.type)) {
    return canUserSubmitProcurementLpj(user);
  }
  return isOriginalRequester(user, exp);
}

export function getApproverTier(u: Pick<UserAccount, 'position'> | undefined | null): number {
  const p = ((u && u.position) || '').toLowerCase();
  if (p.includes('direktur utama')) return 4;
  if (p.includes('direktur')) return 3;
  if (p.includes('general manager') || p === 'gm') return 2;
  if (p.includes('manager') || p.includes('supervisor') || p.includes('spv')) return 1;
  return 0;
}

export function getApproverSeniority(u: Pick<UserAccount, 'position'> | undefined | null): number {
  const tier = getApproverTier(u);
  if (tier !== 1) return tier >= 2 ? 3 : 0;
  const p = ((u && u.position) || '').toLowerCase();
  return p.includes('manager') ? 2 : 1;
}

export function isSameDivision(a?: string, b?: string): boolean {
  return (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase() && !!(a || '').trim();
}

export function makeSubDivisionKey(division: string, subDivision?: string): string {
  const d = (division || '').trim();
  const s = (subDivision || '').trim();
  return s ? `${d}::${s}` : d;
}

export function getDivisionStructure(
  division: string,
  divisionStructure: Record<string, DivisionStructureConfig> = {},
  users: UserAccount[] = [],
  subDivision: string = '',
  subDivisionStructures: Record<string, DivisionStructureConfig> = {}
) {
  const divCfg = divisionStructure[division] || {};
  const subCfg = subDivision ? subDivisionStructures[makeSubDivisionKey(division, subDivision)] || {} : {};
  const s: DivisionStructureConfig = { ...divCfg, ...subCfg };
  const inScope = (u: UserAccount) => {
    if (!isSameDivision(u.department, division)) return false;
    if (subDivision && (u.subDivision || '').trim()) {
      return isSameDivision(u.subDivision, subDivision);
    }
    return true;
  };
  const hasT1 = (sen: number) => users.some((u) => inScope(u) && getApproverTier(u) === 1 && getApproverSeniority(u) === sen);
  const hasDivMgr = users.some((u) => isSameDivision(u.department, division) && getApproverTier(u) === 1 && getApproverSeniority(u) === 2);
  const hasGmUser = users.some((u) => isSameDivision(u.department, division) && getApproverTier(u) === 2);

  const spv: 'auto' | 'no' = s.spv === 'no' ? 'no' : s.spv === 'auto' ? 'auto' : hasT1(1) ? 'auto' : 'no';
  const manager: 'auto' | 'no' = s.manager === 'no' ? 'no' : s.manager === 'auto' ? 'auto' : hasDivMgr ? 'auto' : 'no';
  const gm: string = s.gm || (hasGmUser ? 'auto' : 'none');
  const noGmNoSpv = gm === 'none' && spv === 'no';
  const noGmSingleTier = gm === 'none' && (spv === 'no' || manager === 'no');

  return {
    spv,
    manager,
    gm,
    spvExplicitNo: s.spv === 'no',
    managerExplicitNo: s.manager === 'no',
    gmExplicitNone: s.gm === 'none',
    noGmNoSpv,
    noGmSingleTier,
    substitute: s.substitute || 'auto',
    managerUserId: s.managerUserId || '',
    spvUserId: s.spvUserId || '',
    onNoDistinct: (['skip', 'always', 'director'].includes(s.onNoDistinct || '')
      ? s.onNoDistinct
      : noGmSingleTier
        ? 'always'
        : 'director') as 'always' | 'director' | 'skip'
  };
}

function isRoleEnabled(u: UserAccount, setup: ReturnType<typeof getDivisionStructure>): boolean {
  const t = getApproverTier(u);
  if (t === 1) {
    const sen = getApproverSeniority(u);
    if (sen === 1 && setup.spvExplicitNo) return false;
    if (sen === 2 && setup.managerExplicitNo) return false;
  }
  if (t === 2 && setup.gmExplicitNone) return false;
  return true;
}

function getEnabledTier1Label(setup: ReturnType<typeof getDivisionStructure>): string {
  if (setup.spv === 'no' && setup.manager !== 'no') return 'Manager';
  if (setup.manager === 'no' && setup.spv !== 'no') return 'Supervisor';
  return 'Supervisor / Manager';
}

function resolveGmSlot(params: {
  division: string;
  subjectUser: UserAccount | undefined;
  line: UserAccount[];
  steps: ApprovalStep[];
  users: UserAccount[];
  divisionStructure: Record<string, DivisionStructureConfig>;
}): { action: 'add' | 'covered' | 'generic' | 'escalate'; user?: UserAccount; isSubstitute?: boolean; note?: string } {
  const { division, subjectUser, line, steps, users, divisionStructure } = params;
  const setup = getDivisionStructure(division, divisionStructure, users);
  const inSteps = (u: UserAccount) => steps.some((st) => st.assignedUserId === u.id);
  const subjectSen = getApproverSeniority(subjectUser);

  if (setup.gm !== 'auto' && setup.gm !== 'none') {
    const g = users.find((u) => u.id === setup.gm && getApproverTier(u) === 2);
    if (g) return { action: 'add', user: g, note: `GM Divisi ${division || '-'} (ditunjuk)` };
  }

  if (!setup.gmExplicitNone) {
    const gmLine = (line || []).find((u) => getApproverTier(u) === 2);
    if (gmLine) return { action: 'add', user: gmLine, note: `GM (${gmLine.name}) — atasan langsung` };
  }
  if (setup.gm !== 'none') {
    const gmDept = users.find((u) => getApproverTier(u) === 2 && isSameDivision(u.department, division));
    if (gmDept) return { action: 'add', user: gmDept, note: `GM Divisi ${division}` };
  }

  if (setup.gm !== 'none' && setup.substitute === 'auto') {
    const anyGM = users.filter((u) => getApproverTier(u) === 2);
    if (anyGM.length === 1) return { action: 'add', user: anyGM[0], note: `GM (${anyGM[0].name}) — lintas divisi` };
    if (anyGM.length > 1) return { action: 'generic' };
  }

  let sub: UserAccount | null = null;
  if (setup.substitute !== 'auto') {
    const cand = users.find((u) => u.id === setup.substitute);
    if (cand && getApproverTier(cand) === 1 && isRoleEnabled(cand, setup) && cand.id !== subjectUser?.id && getApproverSeniority(cand) > subjectSen) {
      sub = cand;
    }
  }
  if (!sub) {
    const pool: UserAccount[] = [];
    (line || []).forEach((u) => {
      if (!pool.includes(u)) pool.push(u);
    });
    users.forEach((u) => {
      if (isSameDivision(u.department, division) && !pool.includes(u)) pool.push(u);
    });
    const cands = pool
      .filter((u) => getApproverTier(u) === 1 && isRoleEnabled(u, setup) && u.id !== subjectUser?.id && getApproverSeniority(u) > subjectSen)
      .sort((a, b) => getApproverSeniority(b) - getApproverSeniority(a));
    sub = cands.find((u) => !inSteps(u)) || null;
    if (!sub && cands.length) {
      if (setup.onNoDistinct !== 'skip') return { action: 'escalate' };
      return { action: 'covered' };
    }
  }
  if (sub) {
    if (inSteps(sub)) return setup.onNoDistinct !== 'skip' ? { action: 'escalate' } : { action: 'covered' };
    return { action: 'add', user: sub, isSubstitute: true, note: `Pengganti GM — divisi ${division || '-'} tidak memiliki GM (${sub.name})` };
  }

  if (setup.gm !== 'none') {
    const anyGM = users.filter((u) => getApproverTier(u) === 2);
    if (anyGM.length === 1) return { action: 'add', user: anyGM[0], note: `GM (${anyGM[0].name}) — lintas divisi` };
    if (anyGM.length > 1) return { action: 'generic' };
  }
  return { action: 'escalate' };
}

function pickSubDivTier1Candidates(
  users: UserAccount[],
  division: string,
  subDivision: string,
  seniority: number,
  setup: ReturnType<typeof getDivisionStructure>,
  excludeIds: Set<string>
): UserAccount[] {
  const base = users.filter(
    (u) =>
      isSameDivision(u.department, division) &&
      getApproverTier(u) === 1 &&
      getApproverSeniority(u) === seniority &&
      isRoleEnabled(u, setup) &&
      !excludeIds.has(u.id)
  );
  if (subDivision) {
    const subMatches = base.filter((u) => isSameDivision(u.subDivision, subDivision));
    if (subMatches.length > 0) return subMatches;
    const generalDiv = base.filter((u) => !(u.subDivision || '').trim());
    if (generalDiv.length > 0) return generalDiv;
  }
  return base;
}

export function buildTieredApprovalChain(params: {
  line: UserAccount[];
  subjectUser: UserAccount | undefined;
  subjectRank: number;
  division: string;
  subDivision?: string;
  needsGM: boolean;
  needsDirector: boolean;
  needsMainDirector: boolean;
  l1Max: number;
  l2Max: number;
  l3Max: number;
  users: UserAccount[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures?: Record<string, DivisionStructureConfig>;
}): ApprovalStep[] {
  const {
    subjectUser,
    subjectRank,
    division,
    subDivision = '',
    needsGM,
    needsDirector,
    needsMainDirector,
    l1Max,
    l2Max,
    l3Max,
    users,
    divisionStructure,
    subDivisionStructures = {}
  } = params;
  const setup = getDivisionStructure(division, divisionStructure, users, subDivision, subDivisionStructures);
  const line = (params.line || []).filter((u) => isRoleEnabled(u, setup));
  const steps: ApprovalStep[] = [];
  const maxTier = () => steps.reduce((m, st) => Math.max(m, st.tier || 0), 0);
  const subLabel = subDivision ? `${division} · ${subDivision}` : division || '-';

  const addUser = (u: UserAccount | undefined, note: string) => {
    if (!u || steps.some((st) => st.assignedUserId === u.id)) return false;
    steps.push({
      layer: steps.length + 1,
      role: u.position,
      tier: getApproverTier(u) || 1,
      assignedUserId: u.id,
      assignedUserName: u.name,
      status: 'Pending',
      note
    });
    return true;
  };

  const addGeneric = (role: string, tier: number, note: string) => {
    steps.push({
      layer: steps.length + 1,
      role,
      tier,
      assignedUserId: '',
      assignedUserName: '',
      status: 'Pending',
      note
    });
  };

  const explicitSubSpv =
    setup.spvUserId && setup.spv !== 'no'
      ? users.find((u) => u.id === setup.spvUserId && getApproverTier(u) === 1 && u.id !== subjectUser?.id)
      : undefined;
  const explicitSubMgr =
    setup.managerUserId && setup.manager !== 'no'
      ? users.find((u) => u.id === setup.managerUserId && getApproverTier(u) === 1 && u.id !== subjectUser?.id)
      : undefined;

  const lineFirst = line.find((u) => getApproverTier(u) >= 1);
  if (subjectRank < 1) {
    if (lineFirst) {
      addUser(lineFirst, `Atasan Langsung (${lineFirst.name} — ${lineFirst.position})`);
    } else if (setup.spv !== 'no') {
      if (explicitSubSpv) {
        addUser(explicitSubSpv, `Supervisor ${subLabel} (${explicitSubSpv.name})`);
      } else {
        const excl = new Set<string>(subjectUser?.id ? [subjectUser.id] : []);
        const divSpvs = pickSubDivTier1Candidates(users, division, subDivision, 1, setup, excl);
        if (divSpvs.length === 1) addUser(divSpvs[0], `Supervisor ${subLabel} (${divSpvs[0].name})`);
        else addGeneric('Supervisor', 1, `Layer 1: Supervisor ${subLabel}`);
      }
    } else if (setup.manager !== 'no') {
      if (explicitSubMgr) {
        addUser(explicitSubMgr, `Manager ${subLabel} (${explicitSubMgr.name})`);
      } else {
        const excl = new Set<string>(subjectUser?.id ? [subjectUser.id] : []);
        const divMgrs = pickSubDivTier1Candidates(users, division, subDivision, 2, setup, excl);
        if (divMgrs.length === 1) addUser(divMgrs[0], `Manager ${subLabel} (${divMgrs[0].name})`);
        else addGeneric('Manager', 1, `Layer 1: Manager ${subLabel}`);
      }
    } else {
      const l1Label = getEnabledTier1Label(setup);
      addGeneric(l1Label, 1, `Layer 1: ${l1Label}`);
    }

    const firstStep = steps[0];
    const firstStepUser = firstStep?.assignedUserId ? users.find((u) => u.id === firstStep.assignedUserId) : undefined;
    const firstIsSpv =
      firstStep &&
      firstStep.tier === 1 &&
      (firstStepUser ? getApproverSeniority(firstStepUser) === 1 : !firstStep.role.toLowerCase().includes('manager'));

    if (firstIsSpv) {
      const lineMgr = line.find(
        (u) => getApproverTier(u) === 1 && getApproverSeniority(u) === 2 && u.id !== subjectUser?.id && u.id !== firstStepUser?.id
      );
      if (lineMgr) {
        addUser(
          lineMgr,
          setup.gm === 'none'
            ? `Layer 2: Manager (${lineMgr.name}) — pengganti GM (divisi tanpa GM)`
            : `Atasan Langsung (${lineMgr.name} — ${lineMgr.position})`
        );
      } else if (setup.manager !== 'no') {
        if (explicitSubMgr && explicitSubMgr.id !== firstStepUser?.id) {
          addUser(
            explicitSubMgr,
            `Layer 2: Manager ${subLabel} (${explicitSubMgr.name})${setup.gm === 'none' ? ' — divisi tanpa GM' : ''}`
          );
        } else {
          const subMgr =
            setup.gm === 'none' && setup.substitute !== 'auto'
              ? users.find(
                  (u) =>
                    u.id === setup.substitute &&
                    getApproverTier(u) === 1 &&
                    isRoleEnabled(u, setup) &&
                    u.id !== subjectUser?.id &&
                    u.id !== firstStepUser?.id
                )
              : undefined;
          if (subMgr) {
            addUser(subMgr, `Layer 2: ${subMgr.position} (${subMgr.name}) — divisi ${subLabel} tanpa GM`);
          } else {
            const excl = new Set<string>([subjectUser?.id || '', firstStepUser?.id || ''].filter(Boolean));
            const divMgrs = pickSubDivTier1Candidates(users, division, subDivision, 2, setup, excl);
            const suffix = setup.gm === 'none' ? ' — divisi tanpa GM' : '';
            if (divMgrs.length === 1) {
              addUser(divMgrs[0], `Layer 2: Manager ${subLabel} (${divMgrs[0].name})${suffix}`);
            } else {
              addGeneric('Manager', 1, `Layer 2: Manager ${subLabel}${setup.gm === 'none' ? ' (divisi tanpa GM)' : ''}`);
            }
          }
        }
      }
    }
  } else if (subjectRank === 1 && getApproverSeniority(subjectUser) === 1) {
    const lineMgr = line.find((u) => getApproverTier(u) === 1 && getApproverSeniority(u) === 2 && u.id !== subjectUser?.id);
    if (lineMgr) {
      addUser(lineMgr, `Atasan Langsung (${lineMgr.name} — ${lineMgr.position})`);
    } else if (setup.manager !== 'no') {
      if (explicitSubMgr) {
        addUser(explicitSubMgr, `Manager ${subLabel} (${explicitSubMgr.name})`);
      } else {
        const excl = new Set<string>(subjectUser?.id ? [subjectUser.id] : []);
        const divMgrs = pickSubDivTier1Candidates(users, division, subDivision, 2, setup, excl);
        if (divMgrs.length === 1) addUser(divMgrs[0], `Manager ${subLabel} (${divMgrs[0].name})`);
        else addGeneric('Manager', 1, `Layer 1: Manager ${subLabel}`);
      }
    }
  }

  let escalateToDirector = false;
  const hasTwoDistinctT1 = steps.filter((st) => (st.tier || 0) === 1).length >= 2;
  const alwaysDir = setup.onNoDistinct === 'always';

  if (setup.gm !== 'none') {
    if ((needsGM || alwaysDir) && subjectRank < 2 && maxTier() < 2) {
      let r = resolveGmSlot({ division, subjectUser, line, steps, users, divisionStructure });
      const genericL1 = steps.find((st) => st.tier === 1 && !st.assignedUserId);
      if (r.action === 'add' && r.isSubstitute && genericL1 && getEnabledTier1Label(setup) !== 'Supervisor / Manager') {
        r = { action: setup.onNoDistinct !== 'skip' ? 'escalate' : 'covered' };
      }
      const gmVacant = r.action === 'covered' || r.action === 'escalate' || (r.action === 'add' && r.isSubstitute);
      if (alwaysDir && gmVacant) escalateToDirector = true;
      if (!needsGM) {
        // check GM vacancy only
      } else if (r.action === 'add' && r.user) {
        addUser(r.user, r.note || '');
      } else if (r.action === 'generic') {
        addGeneric('General Manager', 2, `Layer General Manager (Wajib Rp 0 s/d ${formatIDR(l2Max)})`);
      } else if (r.action === 'covered') {
        const cov = steps.find((st) => st.tier === 1 && st.assignedUserId);
        if (cov) cov.note = (cov.note || '') + ' • sekaligus mewakili layer GM (divisi tanpa GM)';
      } else if (r.action === 'escalate') {
        escalateToDirector = true;
      }
    }
  } else if (subjectRank < 3 && maxTier() < 3) {
    if (hasTwoDistinctT1) {
      if (needsDirector || alwaysDir || (l1Max < l2Max && needsGM && setup.onNoDistinct !== 'skip')) {
        escalateToDirector = true;
      }
    } else if (setup.onNoDistinct !== 'skip') {
      escalateToDirector = true;
    }
  }

  if ((needsDirector || escalateToDirector) && subjectRank < 3 && maxTier() < 3) {
    const dir = line.find((u) => getApproverTier(u) === 3);
    if (dir) addUser(dir, `Atasan Langsung (${dir.name} — ${dir.position})`);
    else {
      addGeneric(
        'Direktur',
        3,
        escalateToDirector && !needsDirector
          ? 'Layer Direktur (wajib karena divisi tidak memiliki GM)'
          : `Layer 3: Direktur (> ${formatIDR(l2Max)} / Urgent / Pajak Ditanggung PT)`
      );
    }
  }

  if (needsMainDirector && maxTier() < 4) {
    const dirut = line.find((u) => getApproverTier(u) === 4);
    if (dirut) addUser(dirut, `Atasan Langsung (${dirut.name} — ${dirut.position})`);
    else addGeneric('Direktur Utama', 4, `Layer 4: Direktur Utama (> ${formatIDR(l3Max)})`);
  }

  if (steps.length === 0) addGeneric('Direktur Utama', 4, 'Otorisasi Direktur Utama');
  return steps;
}

export function buildApprovalChainForRequest(params: {
  unitType: string;
  netAmount: number;
  isUrgent: boolean;
  pphRate: number;
  isOverLimit: boolean;
  division: string;
  subDivision?: string;
  isTaxBorneByCompany: boolean;
  requesterName: string;
  beneficiaryId?: string;
  highestPerdinGradeIdx?: number;
  users: UserAccount[];
  activeUser?: UserAccount;
  approvalMatrix: ApprovalMatrixLayer[];
  divisionApprovalRules: DivisionApprovalRule[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures?: Record<string, DivisionStructureConfig>;
}): ApprovalStep[] {
  const {
    unitType,
    netAmount,
    isUrgent,
    isOverLimit,
    division,
    subDivision: explicitSubDivision,
    isTaxBorneByCompany,
    requesterName,
    beneficiaryId = '',
    highestPerdinGradeIdx = -1,
    users,
    activeUser,
    approvalMatrix,
    divisionApprovalRules,
    divisionStructure,
    subDivisionStructures = {}
  } = params;

  const benUser = beneficiaryId ? users.find((u) => u.id === beneficiaryId) : undefined;

  if (unitType === 'Pengajuan Snack Meeting') {
    const benPosLow = (benUser?.position || '').toLowerCase();
    if (benPosLow.includes('general manager') || benPosLow === 'gm') {
      return [{ layer: 1, role: 'Direktur', status: 'Pending', note: `Approval Direktur (Snack Meeting untuk GM ${benUser?.name || ''})` }];
    }
    return [{ layer: 1, role: 'General Manager', status: 'Pending', note: 'Approval 1 Layer General Manager (Snack Meeting)' }];
  }

  const reqNameInput = (requesterName || '').trim().toLowerCase();
  const requesterObj = users.find((u) => (u.name || '').trim().toLowerCase() === reqNameInput) || activeUser;
  const subjectUser = benUser || requesterObj;
  const subjectPosLow = (subjectUser?.position || '').toLowerCase();
  const subDivision =
    (explicitSubDivision !== undefined ? explicitSubDivision : subjectUser?.subDivision || '').trim();

  const directLineUsers: UserAccount[] = [];
  const visitedIds = new Set<string>();
  if (subjectUser?.id) visitedIds.add(subjectUser.id);
  let currCursor = subjectUser;
  while (currCursor && currCursor.directSupervisorId && !visitedIds.has(currCursor.directSupervisorId)) {
    visitedIds.add(currCursor.directSupervisorId);
    const supUser = users.find((u) => u.id === currCursor!.directSupervisorId);
    if (!supUser) break;
    directLineUsers.push(supUser);
    currCursor = supUser;
  }

  let subjectRank = 0;
  if (subjectPosLow.includes('direktur utama')) subjectRank = 4;
  else if (subjectPosLow.includes('direktur')) subjectRank = 3;
  else if (subjectPosLow.includes('general manager') || subjectPosLow === 'gm') subjectRank = 2;
  else if (subjectPosLow.includes('manager') || subjectPosLow.includes('supervisor') || subjectPosLow.includes('spv')) subjectRank = 1;

  if (unitType === 'Pengajuan Perjalanan Dinas') {
    if (highestPerdinGradeIdx === 2) subjectRank = Math.max(subjectRank, 1);
    if (highestPerdinGradeIdx >= 3) subjectRank = Math.max(subjectRank, 2);
  }

  const normalizedMatrix = ensureFourLayerApprovalMatrix(approvalMatrix);
  const l1Max = Number(normalizedMatrix[0]?.maxAmount) || 25000000;
  const l2Max = Number(normalizedMatrix[1]?.maxAmount) || 25000000;
  const l3Max = Number(normalizedMatrix[2]?.maxAmount) || 100000000;
  const l2Min = Number(normalizedMatrix[1]?.minAmount ?? 0);

  const needsGM = l2Min === 0 || netAmount > l1Max || isUrgent || isOverLimit || isTaxBorneByCompany || subjectRank >= 1;
  const needsDirector = netAmount > l2Max || isUrgent || isOverLimit || isTaxBorneByCompany || subjectRank >= 2;
  const needsMainDirector = netAmount > l3Max || subjectRank >= 3;

  const customSubDivRule = subDivision
    ? (divisionApprovalRules || []).find(
        (r) =>
          r.division === division &&
          isSameDivision(r.subDivision, subDivision) &&
          Array.isArray(r.layers) &&
          r.layers.length > 0
      )
    : undefined;
  const customDivRule =
    customSubDivRule ||
    (divisionApprovalRules || []).find(
      (r) => r.division === division && !(r.subDivision || '').trim() && Array.isArray(r.layers) && r.layers.length > 0
    );

  if (customDivRule) {
    const setup = getDivisionStructure(division, divisionStructure, users, subDivision, subDivisionStructures);
    const chain: ApprovalStep[] = [];
    let forceDirector = false;
    customDivRule.layers.forEach((ly) => {
      const rLow = (ly.role || '').toLowerCase();
      const isMainDirLayer = rLow.includes('direktur utama');
      const isDirLayer = rLow.includes('direktur') && !isMainDirLayer;
      const isGmLayer = rLow.includes('general manager') || rLow === 'gm';
      const isSpvMgrLayer = (rLow.includes('supervisor') || rLow.includes('spv') || rLow.includes('manager')) && !isGmLayer;

      const isSpvSubmitter = subjectRank === 1 && getApproverSeniority(subjectUser) === 1;
      const lyAssignedPre = ly.assignedUserId ? users.find((u) => u.id === ly.assignedUserId) : undefined;

      if (subjectRank >= 1 && isSpvMgrLayer) {
        if (isSpvSubmitter) {
          const explicitNonMgr =
            lyAssignedPre && (lyAssignedPre.id === subjectUser?.id || getApproverSeniority(lyAssignedPre) < 2);
          const spvOnlyLayer = !lyAssignedPre && !rLow.includes('manager');
          if (explicitNonMgr || spvOnlyLayer) return;
        } else {
          return;
        }
      }
      if (subjectRank >= 2 && isGmLayer) return;
      if (subjectRank >= 3 && isDirLayer) return;

      const isFirstLayer = chain.length === 0;
      const isSecondMgrInNoGmDiv =
        setup.gm === 'none' &&
        rLow.includes('manager') &&
        !isGmLayer &&
        chain.length === 1 &&
        chain[0].tier === 1;
      const isGmSubstituteForNoGm =
        isGmLayer && setup.gm === 'none' && chain.length === 1 && chain[0].tier === 1;
      const isMandatoryGmInZeroTo25m = isGmLayer && l2Min === 0;
      const t1Count = chain.filter((c) => c.tier === 1).length;
      const isMandatoryDirNoGm =
        isDirLayer &&
        setup.gm === 'none' &&
        setup.onNoDistinct !== 'skip' &&
        (t1Count <= 1 ||
          setup.onNoDistinct === 'always' ||
          (setup.onNoDistinct === 'director' && (needsDirector || (l1Max < l2Max && needsGM))));
      const lyMinRaw = Number(ly.minAmount) || 0;
      const lyMin =
        !customDivRule._migratedTierLimits && isMainDirLayer && lyMinRaw > 0 && lyMinRaw < l3Max
          ? l3Max
          : lyMinRaw;
      const isTriggeredByAmount = lyMin === 0 ? true : netAmount > lyMin;
      const isTriggeredBySpecial =
        (isDirLayer && (isUrgent || isOverLimit || isTaxBorneByCompany || forceDirector || isMandatoryDirNoGm)) ||
        (isMainDirLayer && needsMainDirector);
      if (!(isFirstLayer || isSecondMgrInNoGmDiv || isGmSubstituteForNoGm || isMandatoryGmInZeroTo25m || isTriggeredByAmount || isTriggeredBySpecial)) return;

      let assignedUser = lyAssignedPre;
      let noteOverride = '';

      if (!assignedUser && isSpvMgrLayer) {
        const wantsMgr = isSpvSubmitter || (rLow.includes('manager') && !rLow.includes('supervisor') && !rLow.includes('spv'));
        const wantsSpv = !isSpvSubmitter && (rLow.includes('supervisor') || rLow.includes('spv')) && !rLow.includes('manager');
        assignedUser = directLineUsers.find((u) => {
          if (getApproverTier(u) !== 1) return false;
          if (wantsMgr) return getApproverSeniority(u) === 2;
          if (wantsSpv) return getApproverSeniority(u) === 1;
          return true;
        });
        if (!assignedUser && wantsMgr && setup.managerUserId) {
          assignedUser = users.find((u) => u.id === setup.managerUserId && u.id !== subjectUser?.id);
        } else if (!assignedUser && wantsSpv && setup.spvUserId) {
          assignedUser = users.find((u) => u.id === setup.spvUserId && u.id !== subjectUser?.id);
        }
        if (!assignedUser) {
          const excl = new Set<string>([
            ...(subjectUser?.id ? [subjectUser.id] : []),
            ...chain.map((c) => c.assignedUserId || '').filter(Boolean)
          ]);
          const subCands = pickSubDivTier1Candidates(
            users,
            division,
            subDivision,
            wantsMgr ? 2 : 1,
            setup,
            excl
          );
          if (subCands.length === 1) assignedUser = subCands[0];
        }
      }

      if (isGmLayer && !assignedUser) {
        const r = resolveGmSlot({ division, subjectUser, line: directLineUsers, steps: chain, users, divisionStructure });
        if (r.action === 'add' && r.user) {
          assignedUser = r.user;
          noteOverride = r.note || '';
        } else if (r.action === 'covered') return;
        else if (r.action === 'escalate') {
          forceDirector = true;
          return;
        }
      }
      if (assignedUser && chain.some((c) => c.assignedUserId === assignedUser!.id)) return;

      const actualTier = assignedUser
        ? getApproverTier(assignedUser) || 1
        : isMainDirLayer
          ? 4
          : isDirLayer
            ? 3
            : isGmLayer
              ? 2
              : 1;

      const effectiveRole =
        isSpvSubmitter && isSpvMgrLayer && rLow.includes('manager') && (rLow.includes('supervisor') || rLow.includes('spv'))
          ? assignedUser
            ? assignedUser.position
            : 'Manager'
          : assignedUser
            ? isGmLayer
              ? assignedUser.position
              : ly.role || assignedUser.position
            : ly.role;

      const scopeLabel = subDivision ? `${division} · ${subDivision}` : division;
      chain.push({
        layer: chain.length + 1,
        role: effectiveRole,
        tier: actualTier,
        assignedUserId: assignedUser ? assignedUser.id : '',
        assignedUserName: assignedUser ? assignedUser.name : '',
        status: 'Pending',
        note:
          noteOverride ||
          (assignedUser
            ? `Aturan ${scopeLabel} → ${assignedUser.name} (${effectiveRole})`
            : `Aturan ${scopeLabel} → ${effectiveRole}`)
      });
    });
    if (chain.length > 0) {
      if (needsDirector && subjectRank < 3 && !chain.some((c) => (c.tier || 0) >= 3)) {
        const dir = directLineUsers.find((u) => getApproverTier(u) === 3);
        chain.push({
          layer: chain.length + 1,
          role: dir ? dir.position : 'Direktur',
          tier: 3,
          assignedUserId: dir ? dir.id : '',
          assignedUserName: dir ? dir.name : '',
          status: 'Pending',
          note: dir
            ? `Atasan Langsung (${dir.name} — ${dir.position})`
            : `Layer 3: Direktur (> ${formatIDR(l2Max)} / Urgent / Pajak Ditanggung PT)`
        });
      }
      if (needsMainDirector && !chain.some((c) => (c.tier || 0) >= 4)) {
        const dirut = directLineUsers.find((u) => getApproverTier(u) === 4);
        chain.push({
          layer: chain.length + 1,
          role: dirut ? dirut.position : 'Direktur Utama',
          tier: 4,
          assignedUserId: dirut ? dirut.id : '',
          assignedUserName: dirut ? dirut.name : '',
          status: 'Pending',
          note: dirut
            ? `Atasan Langsung (${dirut.name} — ${dirut.position})`
            : `Layer 4: Direktur Utama (> ${formatIDR(l3Max)})`
        });
      }
      return chain;
    }
  }

  return buildTieredApprovalChain({
    line: directLineUsers,
    subjectUser,
    subjectRank,
    division,
    subDivision,
    needsGM,
    needsDirector,
    needsMainDirector,
    l1Max,
    l2Max,
    l3Max,
    users,
    divisionStructure,
    subDivisionStructures
  });
}

export function generateNextFormNumber(
  unitType: string,
  division: string = '',
  regional: string = '',
  existingExpenses: Expense[] = [],
  now: Date = new Date(),
  unitCodeOverride?: string
): string {
  const codeMap: Record<string, string> = {
    'Pengajuan Dana': 'DNA',
    'Pengajuan Pengadaan Barang': 'PGD',
    'Pembayaran Supplier': 'SUP',
    'Pengajuan Perjalanan Dinas': 'PDN',
    'Pengajuan Snack Meeting': 'SNK'
  };
  const unitCode = unitCodeOverride || codeMap[unitType] || 'EXP';

  const makeShortCode = (str: string | undefined, fallback: string) => {
    if (!str) return fallback;
    const clean = str.replace(/[^a-zA-Z0-9\s]/g, '').trim();
    if (!clean) return fallback;
    const words = clean.split(/\s+/);
    if (words.length >= 2) {
      return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
    }
    return clean.replace(/\s+/g, '').slice(0, 3).toUpperCase();
  };

  const divCode = makeShortCode(division || DEFAULT_DEPARTMENTS[0], 'OPR');
  const regCode = makeShortCode(regional || DEFAULT_REGIONALS[0], 'PST');

  const year = now.getFullYear();
  const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const monthRoman = romanMonths[now.getMonth()] || 'XII';
  let seqNum =
    existingExpenses.filter((e) =>
      unitCodeOverride ? (e.formNumber || '').includes(`/${unitCode}/`) : e.type === unitType
    ).length + 1;
  const buildNo = (n: number) => `RRK/${unitCode}/${divCode}/${regCode}/${year}/${monthRoman}/${String(n).padStart(3, '0')}`;
  while (existingExpenses.some((e) => e.formNumber === buildNo(seqNum))) seqNum++;
  return buildNo(seqNum);
}

export interface AutoReimburseBuildResult {
  reimburseExpense: Expense;
  disbursedAmount: number;
  realizedAmount: number;
  deficit: number;
}

export function buildAutoReimburseFromLpjDeficit(params: {
  originalExpense: Expense;
  verifiedRealizedAmount: number;
  accountingUser: Pick<UserAccount, 'id' | 'name' | 'position'>;
  existingExpenses: Expense[];
  now?: Date;
  overrideDisbursedBase?: number;
}): AutoReimburseBuildResult | null {
  const { originalExpense, verifiedRealizedAmount, accountingUser, existingExpenses, now = new Date(), overrideDisbursedBase } = params;
  if (!originalExpense || originalExpense.isReimburse || originalExpense.autoReimburseExpenseId) {
    return null;
  }
  if (!isUnitLpjRequired(originalExpense.type) && !hasLpjActivity(originalExpense)) {
    return null;
  }

  const disbursedAmount =
    overrideDisbursedBase !== undefined
      ? Math.max(0, Math.round(Number(overrideDisbursedBase) || 0))
      : getDisbursedNetAmount(originalExpense);
  const realizedAmount = Math.max(0, Math.round(Number(verifiedRealizedAmount) || 0));
  const deficit = Math.max(0, realizedAmount - disbursedAmount);
  if (deficit <= 0) {
    return null;
  }

  const todayStr = getLocalTodayDateStr(now);
  const timeStr = now.toTimeString().slice(0, 5);
  const timestampStr = `${formatDateID(todayStr)}, ${timeStr}`;
  const reimburseType =
    originalExpense.type === 'Pengajuan Perjalanan Dinas' ? 'Pengajuan Perjalanan Dinas' : 'Pengajuan Dana';
  const formNumber = generateNextFormNumber(
    reimburseType,
    originalExpense.division,
    originalExpense.regional || '',
    existingExpenses,
    now,
    'RMB'
  );
  const id = `EXP-RMB-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  const lpjExtIsPdf = (originalExpense.lpjFile || '').toLowerCase().endsWith('.pdf');

  const reimburseExpense: Expense = {
    id,
    formNumber,
    type: reimburseType,
    date: todayStr,
    time: timeStr,
    requester: originalExpense.requester,
    beneficiaryId: originalExpense.beneficiaryId || '',
    beneficiaryName: originalExpense.beneficiaryName || '',
    beneficiaryPosition: originalExpense.beneficiaryPosition || '',
    division: originalExpense.division,
    regional: originalExpense.regional || '',
    title: `Reimburse Defisit LPJ (${originalExpense.formNumber}) — ${originalExpense.title}`,
    isUrgent: false,
    isTaxBorneByCompany: false,
    status: 'Siap Dicairkan',
    disburseMethod: originalExpense.disburseMethod || 'Transfer',
    bank: originalExpense.bank || '',
    accountNumber: originalExpense.accountNumber || '',
    accountName: originalExpense.accountName || originalExpense.requester,
    cashLocation: originalExpense.cashLocation || '',
    cashReceiver: originalExpense.cashReceiver || originalExpense.requester,
    hasPpn: false,
    pphRate: 0,
    pphLabel: 'Tanpa Potongan PPh',
    attachment: originalExpense.lpjFile || originalExpense.attachment || '',
    attachmentDataUrl: originalExpense.lpjDataUrl || originalExpense.attachmentDataUrl || '',
    attachmentType: lpjExtIsPdf ? 'application/pdf' : originalExpense.attachmentType || '',
    attachmentPages:
      originalExpense.lpjPages && originalExpense.lpjPages.length > 0
        ? originalExpense.lpjPages
        : originalExpense.attachmentPages || [],
    items: [
      {
        desc: `Reimburse Kekurangan Dana LPJ ${originalExpense.formNumber} (Realisasi ${formatIDR(realizedAmount)} - Dana Diberikan ${formatIDR(disbursedAmount)})`,
        qty: 1,
        price: deficit,
        isTaxablePph: false,
        disbursed: false
      }
    ],
    approvalChain: [
      {
        layer: 1,
        role: 'Verifikasi Accounting (Defisit LPJ)',
        tier: 1,
        assignedUserId: accountingUser.id,
        assignedUserName: accountingUser.name,
        status: 'Approved',
        approver: `${accountingUser.name} (${accountingUser.position || 'Staff Accounting'})`,
        timestamp: timestampStr,
        note: `Otomatis diterbitkan ke Finance atas defisit LPJ ${originalExpense.formNumber}`
      }
    ],
    disbursementLogs: [],
    lpjStatus: 'Disetujui Accounting',
    lpjMessages: [],
    lpjRealizedAmount: realizedAmount,
    lpjVerifiedRealizedAmount: realizedAmount,
    lpjDeficitAmount: deficit,
    isReimburse: true,
    reimburseSourceExpenseId: originalExpense.id,
    reimburseSourceFormNumber: originalExpense.formNumber,
    fullApprovedDate: todayStr,
    fullApprovedTime: timeStr
  };

  return {
    reimburseExpense,
    disbursedAmount,
    realizedAmount,
    deficit
  };
}

export function buildWhatsAppReminderUrl(exp: Expense): string {
  const t = calculateExpenseTotals(exp);
  const nextStep = (exp.approvalChain || []).find((s) => s.status === 'Pending');
  const layerInfo = nextStep
    ? `Menunggu Otorisasi Layer ${nextStep.layer} (${nextStep.role}${nextStep.assignedUserName ? ` — ${nextStep.assignedUserName}` : ''})`
    : `Status: ${exp.status}`;
  const divLabel = exp.subDivision ? `${exp.division} (${exp.subDivision})` : exp.division;
  const text = `*RAJA RASA EXPENSE — NOTIFIKASI PENGAJUAN*%0ANo. Form: *${exp.formNumber}*%0AUnit: ${exp.type}%0APemohon: ${exp.requester} (${divLabel})%0AKeperluan: ${exp.title}%0ANominal Bersih: *${formatIDR(t.net)}*%0A${layerInfo}%0AMohon dicek pada Portal E-Form PT Raja Rasa Kuliner.`;
  return `https://wa.me/?text=${text}`;
}

export interface LpjSettlementResult {
  disbursedAmount: number;
  realizedAmount: number;
  deficit: number;
  refundAmount: number;
  isRefundApplicableUnit: boolean;
  requiresRefundProof: boolean;
  settlementType: 'deficit' | 'refund' | 'exact';
}

export function calculateLpjSettlement(params: {
  unitType: string;
  disbursedAmount: number;
  realizedAmount: number;
}): LpjSettlementResult {
  const disbursedAmount = Math.max(0, Math.round(Number(params.disbursedAmount) || 0));
  const realizedAmount = Math.max(0, Math.round(Number(params.realizedAmount) || 0));
  const isRefundApplicableUnit =
    params.unitType === 'Pengajuan Dana' || params.unitType === 'Pengajuan Perjalanan Dinas';
  const deficit = Math.max(0, realizedAmount - disbursedAmount);
  const refundAmount = isRefundApplicableUnit ? Math.max(0, disbursedAmount - realizedAmount) : 0;
  const settlementType: 'deficit' | 'refund' | 'exact' =
    deficit > 0 ? 'deficit' : refundAmount > 0 ? 'refund' : 'exact';
  return {
    disbursedAmount,
    realizedAmount,
    deficit,
    refundAmount,
    isRefundApplicableUnit,
    requiresRefundProof: refundAmount > 0,
    settlementType
  };
}

export function hasLpjRefundProof(
  exp: Pick<Expense, 'lpjRefundProofFile' | 'lpjRefundProofDataUrl'>
): boolean {
  return Boolean(exp.lpjRefundProofFile || exp.lpjRefundProofDataUrl);
}

export function needsLpjRefundSubmission(
  exp: Pick<
    Expense,
    'type' | 'items' | 'isReimburse' | 'lpjStatus' | 'lpjRefundAmount' | 'lpjRefundProofFile' | 'lpjRefundProofDataUrl'
  >
): boolean {
  if (!requiresLpjSubmission(exp)) return false;
  if (hasLpjRefundProof(exp)) return false;
  const hasSurplus = (Number(exp.lpjRefundAmount) || 0) > 0;
  return (
    hasSurplus &&
    (exp.lpjStatus === 'Menunggu Pengembalian Sisa' || exp.lpjStatus === 'Disetujui Accounting')
  );
}

export function getEffectiveLpjStatus(
  exp: Pick<
    Expense,
    'type' | 'items' | 'isReimburse' | 'lpjStatus' | 'lpjRefundAmount' | 'lpjRefundProofFile' | 'lpjRefundProofDataUrl'
  >
): LpjStatus {
  if (needsLpjRefundSubmission(exp)) return 'Menunggu Pengembalian Sisa';
  return exp.lpjStatus || 'Belum Dikirim';
}

export function applyLpjVerificationDecision(params: {
  expense: Expense;
  requestedStatus: LpjStatus;
  verifiedRealizedAmount?: number;
  note: string;
  accountingUser: Pick<UserAccount, 'id' | 'name' | 'position'>;
  existingExpenses: Expense[];
  timestampStr: string;
  now?: Date;
}): {
  updatedExpense: Expense;
  effectiveStatus: LpjStatus;
  autoReimburseResult: AutoReimburseBuildResult | null;
  requiresRefundAction: boolean;
  blocked?: boolean;
} {
  const {
    expense,
    requestedStatus,
    verifiedRealizedAmount,
    note,
    accountingUser,
    existingExpenses,
    timestampStr,
    now = new Date()
  } = params;

  if (!isUnitLpjRequired(expense.type) && !hasLpjActivity(expense)) {
    return {
      updatedExpense: expense,
      effectiveStatus: expense.lpjStatus || 'Belum Dikirim',
      autoReimburseResult: null,
      requiresRefundAction: false,
      blocked: true
    };
  }

  const baseAmount = getLpjBaseAmount(expense);
  const verifiedRealized =
    verifiedRealizedAmount !== undefined
      ? Math.max(0, Math.round(verifiedRealizedAmount))
      : expense.lpjRealizedAmount ?? baseAmount;

  const settlement = calculateLpjSettlement({
    unitType: expense.type,
    disbursedAmount: baseAmount,
    realizedAmount: verifiedRealized
  });

  const proofAttached = hasLpjRefundProof(expense);
  const requiresRefundAction =
    requestedStatus === 'Disetujui Accounting' &&
    settlement.refundAmount > 0 &&
    !proofAttached;

  const effectiveStatus: LpjStatus = requiresRefundAction
    ? 'Menunggu Pengembalian Sisa'
    : requestedStatus;

  const autoReimburseResult =
    effectiveStatus === 'Disetujui Accounting'
      ? buildAutoReimburseFromLpjDeficit({
          originalExpense: expense,
          verifiedRealizedAmount: verifiedRealized,
          accountingUser,
          existingExpenses,
          now,
          overrideDisbursedBase: baseAmount
        })
      : null;

  const trimmedNote = note.trim();
  const messageText = autoReimburseResult
    ? `${trimmedNote ? `${trimmedNote} · ` : ''}LPJ disetujui dengan defisit ${formatIDR(autoReimburseResult.deficit)}. Pengajuan Reimburse ${autoReimburseResult.reimburseExpense.formNumber} otomatis diterbitkan ke Finance (Siap Dicairkan).`
    : requiresRefundAction
      ? `${trimmedNote ? `${trimmedNote} · ` : ''}LPJ diverifikasi ${formatIDR(verifiedRealized)}. Terdapat sisa dana ${formatIDR(settlement.refundAmount)} — pemohon wajib mengembalikan sisa dana dan mengunggah bukti transfer pengembalian.`
      : settlement.refundAmount > 0 && effectiveStatus === 'Disetujui Accounting'
        ? `${trimmedNote ? `${trimmedNote} · ` : ''}LPJ & bukti pengembalian sisa dana ${formatIDR(settlement.refundAmount)} valid dan disetujui.`
        : trimmedNote ||
          (effectiveStatus === 'Disetujui Accounting'
            ? 'Dokumen & bukti nota LPJ valid dan disetujui.'
            : 'Mohon perbaiki lampiran nota LPJ.');

  const updatedExpense: Expense = {
    ...expense,
    lpjStatus: effectiveStatus,
    lpjVerifiedRealizedAmount: verifiedRealized,
    lpjDeficitAmount: autoReimburseResult ? autoReimburseResult.deficit : settlement.deficit,
    lpjRefundAmount: settlement.refundAmount,
    ...(autoReimburseResult
      ? {
          autoReimburseExpenseId: autoReimburseResult.reimburseExpense.id,
          autoReimburseFormNumber: autoReimburseResult.reimburseExpense.formNumber
        }
      : {}),
    lpjMessages: [
      ...(expense.lpjMessages || []),
      {
        sender: `${accountingUser.name} (Staff Accounting)`,
        text: messageText,
        time: timestampStr
      }
    ]
  };

  return {
    updatedExpense,
    effectiveStatus,
    autoReimburseResult,
    requiresRefundAction
  };
}

export function applyLpjRefundSubmission(params: {
  expense: Expense;
  proofFile: { fileName: string; dataUrl: string; pages: string[] };
  refundRef?: string;
  note?: string;
  submitterName: string;
  submittedAt: string;
}): Expense {
  const { expense, proofFile, refundRef = '', note = '', submitterName, submittedAt } = params;
  const refundAmount = Math.max(0, Number(expense.lpjRefundAmount) || 0);
  const cleanRef = refundRef.trim();
  const cleanNote = note.trim();
  const roleLabel = isProcurementGoodsUnit(expense.type) ? 'Tim Finance' : 'Pemohon';
  return {
    ...expense,
    lpjStatus: 'Menunggu Verifikasi Accounting',
    lpjRefundProofFile: proofFile.fileName,
    lpjRefundProofDataUrl: proofFile.dataUrl,
    lpjRefundProofPages: proofFile.pages,
    lpjRefundRef: cleanRef || expense.lpjRefundRef,
    lpjMessages: [
      ...(expense.lpjMessages || []),
      {
        sender: `${submitterName} (${roleLabel})`,
        text: `Mengirim bukti transfer pengembalian sisa dana ${formatIDR(refundAmount)}${cleanRef ? ` (Ref: ${cleanRef})` : ''} — ${proofFile.fileName}${cleanNote ? ` · ${cleanNote}` : ''}`,
        time: submittedAt
      }
    ]
  };
}

export function canUserEditExpense(user: UserAccount | undefined, exp: Expense | undefined): boolean {
  if (!user || !exp || exp.isReimburse) return false;
  if (
    exp.status !== 'Menunggu Approval' &&
    exp.status !== 'Siap Dicairkan' &&
    exp.status !== 'Hold Finance' &&
    exp.status !== 'Ditolak'
  ) {
    return false;
  }
  return isOriginalRequester(user, exp) || isSuperAdmin(user);
}

export function resetApprovalStepsToPending(chain: ApprovalStep[] = []): ApprovalStep[] {
  return (chain || []).map((step) => ({
    layer: step.layer,
    role: step.role,
    tier: step.tier,
    assignedUserId: step.assignedUserId || '',
    assignedUserName: step.assignedUserName || '',
    status: 'Pending',
    approver: '',
    timestamp: '',
    note: step.note || ''
  }));
}

export function applyExpenseEditAndResetApproval(params: {
  original: Expense;
  updates: Partial<Expense>;
  editor: Pick<UserAccount, 'id' | 'name' | 'position'>;
  users: UserAccount[];
  activeUser?: UserAccount;
  approvalMatrix: ApprovalMatrixLayer[];
  divisionApprovalRules: DivisionApprovalRule[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures?: Record<string, DivisionStructureConfig>;
  isOverLimit?: boolean;
  highestPerdinGradeIdx?: number;
  now?: Date;
}): Expense {
  const {
    original,
    updates,
    editor,
    users,
    activeUser,
    approvalMatrix,
    divisionApprovalRules,
    divisionStructure,
    subDivisionStructures = {},
    isOverLimit = false,
    highestPerdinGradeIdx = -1,
    now = new Date()
  } = params;

  const merged: Expense = {
    ...original,
    ...updates,
    id: original.id,
    formNumber: original.formNumber,
    items: (updates.items ?? original.items).map((it) => ({ ...it, disbursed: false })),
    disbursementLogs: []
  };

  const totals = calculateExpenseTotals(merged);
  const freshChain =
    updates.approvalChain && updates.approvalChain.length > 0
      ? resetApprovalStepsToPending(updates.approvalChain)
      : buildApprovalChainForRequest({
          unitType: merged.type,
          netAmount: totals.net,
          isUrgent: Boolean(merged.isUrgent),
          pphRate: Number(merged.pphRate) || 0,
          isOverLimit,
          division: merged.division,
          subDivision: merged.subDivision || '',
          isTaxBorneByCompany: Boolean(merged.isTaxBorneByCompany),
          requesterName: merged.requester,
          beneficiaryId: merged.beneficiaryId || '',
          highestPerdinGradeIdx,
          users,
          activeUser,
          approvalMatrix,
          divisionApprovalRules,
          divisionStructure,
          subDivisionStructures
        });

  const nowStr = `${formatDateID(getLocalTodayDateStr(now))}, ${now.toTimeString().slice(0, 5)}`;

  return {
    ...merged,
    status: 'Menunggu Approval',
    approvalChain: resetApprovalStepsToPending(freshChain),
    editCount: (original.editCount || 0) + 1,
    lastEditedAt: nowStr,
    lastEditedBy: editor.name,
    fullApprovedDate: undefined,
    fullApprovedTime: undefined,
    holdIntervals: [],
    holdReason: undefined,
    heldBy: undefined,
    heldAt: undefined,
    holdResolvedAt: undefined,
    holdResponseNote: undefined
  };
}

export function buildDuplicateExpenseDraft(
  source: Expense,
  now: Date = new Date()
): Partial<Expense> {
  return {
    type: source.type,
    date: getLocalTodayDateStr(now),
    time: now.toTimeString().slice(0, 5),
    beneficiaryId: source.beneficiaryId || '',
    beneficiaryName: source.beneficiaryName || '',
    beneficiaryPosition: source.beneficiaryPosition || '',
    division: source.division,
    subDivision: source.subDivision || '',
    regional: source.regional || '',
    title: source.title,
    isUrgent: Boolean(source.isUrgent),
    isTaxBorneByCompany: Boolean(source.isTaxBorneByCompany),
    disburseMethod: source.disburseMethod || 'Transfer',
    bank: source.bank || '',
    accountNumber: source.accountNumber || '',
    accountName: source.accountName || '',
    cashLocation: source.cashLocation || '',
    cashReceiver: source.cashReceiver || '',
    hasPpn: Boolean(source.hasPpn),
    pphRate: Number(source.pphRate) || 0,
    pphLabel: source.pphLabel || 'Tanpa Potongan PPh',
    supplierName: source.supplierName || '',
    supplierPoNumber: source.supplierPoNumber || '',
    supplierPaymentType: source.supplierPaymentType || '',
    supplierPaymentMode: source.supplierPaymentMode || 'full',
    supplierPaymentPercentage: source.supplierPaymentPercentage ?? 100,
    supplierCbdEstimatedDeliveryDate: source.supplierCbdEstimatedDeliveryDate || '',
    supplierCbdDeliveryNote: source.supplierCbdDeliveryNote || '',
    supplierAdditionalFees: (source.supplierAdditionalFees || []).map((f) => ({ ...f })),
    supplierDeductions: (source.supplierDeductions || []).map((d) => ({ ...d })),
    items: (source.items || []).map((it) => ({
      desc: it.desc,
      qty: Math.max(1, Number(it.qty) || 1),
      price: Math.max(0, Number(it.price) || 0),
      isTaxablePph: it.isTaxablePph,
      noNominalFinance: Boolean(it.noNominalFinance),
      financeBookingCategory: it.financeBookingCategory,
      disbursed: false
    })),
    snackParticipants: (source.snackParticipants || []).map((p) => ({ ...p }))
  };
}

export interface ScopedNotificationItem {
  key: string;
  category: string;
  tone: string;
  exp: Expense;
  desc: string;
}

export function buildScopedNotifications(
  expenses: Expense[],
  activeUser: UserAccount,
  allUsers: UserAccount[],
  divisionVisibility: Partial<DivisionVisibilitySettings> = DEFAULT_DIVISION_VISIBILITY
): ScopedNotificationItem[] {
  const activeItems = expenses.filter(
    (e) =>
      e.status !== 'Dibatalkan' &&
      e.status !== 'Ditolak' &&
      isExpenseVisibleToUser(e, activeUser, allUsers, divisionVisibility)
  );
  const items: ScopedNotificationItem[] = [];

  const canDisburse = canUserDisburse(activeUser);
  const isAccounting = isStaffAccountingUser(activeUser);
  const userDept = (activeUser.department || '').trim().toLowerCase();

  const matchesDivisionOrOwner = (exp: Expense) => {
    const expDept = (exp.division || '').trim().toLowerCase();
    const sameDept = Boolean(userDept && expDept && userDept === expDept);
    const isOwn = isOriginalRequester(activeUser, exp);
    const isBeneficiary =
      Boolean(exp.beneficiaryName) &&
      exp.beneficiaryName!.trim().toLowerCase() === (activeUser.name || '').trim().toLowerCase();
    return sameDept || isOwn || isBeneficiary;
  };

  activeItems
    .filter((e) => e.status === 'Menunggu Approval')
    .forEach((exp) => {
      const pLayer = (exp.approvalChain || []).find((l) => l.status === 'Pending');
      const isMine = Boolean(pLayer && canUserApproveLayer(activeUser, exp, pLayer.role, pLayer, allUsers));
      const sameDiv = matchesDivisionOrOwner(exp);

      if (!isMine && !sameDiv) return;

      const category = isMine ? 'Approval Anda' : 'Menunggu Approval';
      items.push({
        key: `${exp.id}|${category}|L${pLayer ? pLayer.layer : 1}|${exp.division}`,
        category,
        tone: isMine ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400',
        exp,
        desc: `Layer ${pLayer ? pLayer.layer : 1} (${pLayer ? pLayer.role : 'Approver'}) · ${formatIDR(calculateExpenseTotals(exp).net)}`
      });
    });

  activeItems
    .filter((e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial')
    .forEach((exp) => {
      if (!canDisburse && !matchesDivisionOrOwner(exp)) return;
      const category = exp.isReimburse ? 'Reimburse LPJ (Siap Cair)' : 'Siap Dicairkan';
      items.push({
        key: `${exp.id}|${category}|${exp.status}|${(exp.disbursementLogs || []).length}|${exp.division}`,
        category,
        tone: exp.isReimburse ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400',
        exp,
        desc: `${exp.isReimburse ? 'Reimburse Defisit LPJ · ' : ''}${exp.disburseMethod} · ${formatIDR(calculateExpenseTotals(exp).net)}`
      });
    });

  activeItems
    .filter((e) => e.status === 'Hold Finance')
    .forEach((exp) => {
      if (!canDisburse && !matchesDivisionOrOwner(exp)) return;
      items.push({
        key: `${exp.id}|Hold Finance|${exp.heldAt || ''}|${exp.division}`,
        category: 'Hold Finance',
        tone: 'text-orange-600 dark:text-orange-400',
        exp,
        desc: `${exp.holdReason || 'Ditahan oleh Finance'}${exp.holdResponseNote ? ' · Respon pemohon tersedia' : ''}`
      });
    });

  activeItems
    .filter((e) => requiresLpjSubmission(e) && (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial') && getEffectiveLpjStatus(e) !== 'Disetujui Accounting')
    .forEach((exp) => {
      const lpjSt = getEffectiveLpjStatus(exp);
      const isWaitingAcc = lpjSt === 'Menunggu Verifikasi Accounting';
      const isWaitingRefund = lpjSt === 'Menunggu Pengembalian Sisa';
      const isProc = isProcurementGoodsUnit(exp.type);
      const isLpjOwner = canUserSubmitLpjForExpense(activeUser, exp);
      if (isWaitingAcc) {
        if (!isAccounting && !isLpjOwner && !matchesDivisionOrOwner(exp)) return;
      } else if (isWaitingRefund) {
        if (!isAccounting && !isLpjOwner && !matchesDivisionOrOwner(exp)) return;
      } else if (isProc) {
        if (!isLpjOwner) return;
      } else if (!matchesDivisionOrOwner(exp)) {
        return;
      }
      items.push({
        key: `${exp.id}|LPJ Menggantung|${lpjSt}|${exp.division}`,
        category:
          isWaitingRefund
            ? `Wajib Pengembalian Sisa LPJ (${formatIDR(exp.lpjRefundAmount || 0)})`
            : isWaitingAcc && isAccounting
              ? 'LPJ Masuk Verifikasi Accounting'
              : isProc && isLpjOwner
                ? 'LPJ Pengadaan (Tim Finance)'
                : 'LPJ Menggantung',
        tone: isWaitingRefund ? 'text-amber-600 dark:text-amber-400' : 'text-purple-600 dark:text-purple-400',
        exp,
        desc: isWaitingRefund
          ? `Belum ada bukti TF pengembalian ${formatIDR(exp.lpjRefundAmount || 0)} · ${exp.requester}`
          : isProc
            ? `Status LPJ: ${lpjSt} · Pelapor: Tim Finance`
            : `Status LPJ: ${lpjSt} · ${exp.requester}`
      });
    });

  return items;
}

export interface DesktopPushEvent {
  dedupeKey: string;
  kind: 'new_submission' | 'approval_queue' | 'lpj_accounting' | 'lpj_ready' | 'finance_hold';
  title: string;
  body: string;
  expenseId: string;
  formNumber: string;
}

export function detectDesktopNotificationEvents(params: {
  prevExpenses: Expense[];
  nextExpenses: Expense[];
  activeUser: UserAccount;
  allUsers: UserAccount[];
  divisionVisibility?: Partial<DivisionVisibilitySettings>;
}): DesktopPushEvent[] {
  const { prevExpenses, nextExpenses, activeUser, allUsers, divisionVisibility = DEFAULT_DIVISION_VISIBILITY } = params;
  const prevMap = new Map(prevExpenses.map((e) => [e.id, e]));
  const events: DesktopPushEvent[] = [];
  const isAccounting = isStaffAccountingUser(activeUser);
  const canDisburse = canUserDisburse(activeUser);
  const isFinanceTeam = isFinanceAndAccountingDept(activeUser.department);

  nextExpenses.forEach((nextExp) => {
    if (nextExp.status === 'Dibatalkan' || nextExp.status === 'Ditolak') return;
    if (!isExpenseVisibleToUser(nextExp, activeUser, allUsers, divisionVisibility)) return;

    const prevExp = prevMap.get(nextExp.id);
    const netStr = formatIDR(calculateExpenseTotals(nextExp).net);
    const isOwn = isOriginalRequester(activeUser, nextExp);

    const nextPendingLayer =
      nextExp.status === 'Menunggu Approval' ? (nextExp.approvalChain || []).find((l) => l.status === 'Pending') : undefined;
    const prevPendingLayer =
      prevExp && prevExp.status === 'Menunggu Approval'
        ? (prevExp.approvalChain || []).find((l) => l.status === 'Pending')
        : undefined;

    const canApproveNext = Boolean(
      nextPendingLayer && canUserApproveLayer(activeUser, nextExp, nextPendingLayer.role, nextPendingLayer, allUsers)
    );
    const couldApprovePrev = Boolean(
      prevPendingLayer && canUserApproveLayer(activeUser, prevExp, prevPendingLayer.role, prevPendingLayer, allUsers)
    );

    if (canApproveNext && (!couldApprovePrev || prevPendingLayer?.layer !== nextPendingLayer?.layer || (prevExp?.editCount || 0) !== (nextExp.editCount || 0))) {
      events.push({
        dedupeKey: `push|approval|${nextExp.id}|L${nextPendingLayer?.layer}|E${nextExp.editCount || 0}`,
        kind: 'approval_queue',
        title: `Perlu Approval Anda (Layer ${nextPendingLayer?.layer}) · ${nextExp.formNumber}`,
        body: `${nextExp.requester} (${nextExp.division}${nextExp.subDivision ? ` - ${nextExp.subDivision}` : ''}) · ${nextExp.title} (${netStr})`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    } else if (!prevExp && nextExp.status === 'Menunggu Approval' && !isOwn && (isFinanceTeam || isSameDivision(activeUser.department, nextExp.division))) {
      events.push({
        dedupeKey: `push|new|${nextExp.id}`,
        kind: 'new_submission',
        title: `Pengajuan Baru Masuk · ${nextExp.formNumber}`,
        body: `${nextExp.requester} (${nextExp.division}) mengajukan "${nextExp.title}" (${netStr})`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }

    const nextLpjSt = getEffectiveLpjStatus(nextExp);
    const prevLpjSt = prevExp ? getEffectiveLpjStatus(prevExp) : '';

    if (
      requiresLpjSubmission(nextExp) &&
      (nextExp.status === 'Dicairkan' || nextExp.status === 'Dicairkan Parsial') &&
      nextLpjSt === 'Menunggu Verifikasi Accounting' &&
      prevLpjSt !== 'Menunggu Verifikasi Accounting' &&
      isAccounting
    ) {
      const submitterLabel = isProcurementGoodsUnit(nextExp.type) ? 'Tim Finance (Pengadaan)' : nextExp.requester;
      const refundNote = hasLpjRefundProof(nextExp) && (nextExp.lpjRefundAmount || 0) > 0
        ? ` · Bukti TF refund ${formatIDR(nextExp.lpjRefundAmount || 0)}`
        : '';
      events.push({
        dedupeKey: `push|lpj-acc|${nextExp.id}|${nextExp.lpjRefundProofFile || ''}|${nextExp.lpjSubmittedDate || nextExp.lpjFile || '1'}`,
        kind: 'lpj_accounting',
        title: `LPJ Baru Masuk Verifikasi Accounting · ${nextExp.formNumber}`,
        body: `${submitterLabel} mengirim LPJ "${nextExp.title}" · Realisasi ${formatIDR(nextExp.lpjRealizedAmount ?? calculateExpenseTotals(nextExp).net)}${refundNote}`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }

    if (
      requiresLpjSubmission(nextExp) &&
      nextLpjSt === 'Menunggu Pengembalian Sisa' &&
      prevLpjSt !== 'Menunggu Pengembalian Sisa' &&
      canUserSubmitLpjForExpense(activeUser, nextExp)
    ) {
      events.push({
        dedupeKey: `push|lpj-refund-req|${nextExp.id}|${nextExp.lpjRefundAmount || 0}`,
        kind: 'lpj_ready',
        title: `Wajib Kembalikan Sisa LPJ · ${nextExp.formNumber}`,
        body: `Accounting memverifikasi sisa dana ${formatIDR(nextExp.lpjRefundAmount || 0)}. Harap transfer kembali dan unggah bukti TF.`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }

    const canSubmitNextLpj = canUserSubmitLpjForExpense(activeUser, nextExp);
    if (
      requiresLpjSubmission(nextExp) &&
      (nextExp.status === 'Dicairkan' || nextExp.status === 'Dicairkan Parsial') &&
      prevExp &&
      prevExp.status !== 'Dicairkan' &&
      prevExp.status !== 'Dicairkan Parsial' &&
      (canSubmitNextLpj || (isAccounting && !canDisburse))
    ) {
      events.push({
        dedupeKey: `push|lpj-ready|${nextExp.id}|${nextExp.status}`,
        kind: 'lpj_ready',
        title: isProcurementGoodsUnit(nextExp.type)
          ? `Pengadaan Cair · Siap LPJ Finance (Parsial/Bundle) · ${nextExp.formNumber}`
          : `Dana Cair · Siap Dilaporkan LPJ · ${nextExp.formNumber}`,
        body: `${nextExp.title} (${netStr}) telah dicairkan. Segera siapkan/pantau dokumen LPJ.`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }

    if (
      nextExp.status === 'Hold Finance' &&
      prevExp?.status !== 'Hold Finance' &&
      (isOwn || (isFinanceTeam && !canDisburse))
    ) {
      events.push({
        dedupeKey: `push|hold-fin|${nextExp.id}|${nextExp.heldAt || '1'}`,
        kind: 'finance_hold',
        title: `Pengajuan Di-Hold Finance · ${nextExp.formNumber}`,
        body: `Alasan: ${nextExp.holdReason || 'Perlu kelengkapan dokumen'} · ${nextExp.title}`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }

    if (
      prevExp?.status === 'Hold Finance' &&
      (nextExp.status === 'Siap Dicairkan' || nextExp.status === 'Dicairkan Parsial') &&
      canDisburse
    ) {
      events.push({
        dedupeKey: `push|hold-rel|${nextExp.id}|${nextExp.holdResolvedAt || '1'}`,
        kind: 'finance_hold',
        title: `Hold Dilepas / Kelengkapan Dikirim · ${nextExp.formNumber}`,
        body: `${nextExp.requester} · ${nextExp.holdResponseNote || nextExp.title} (${netStr}) siap dicairkan.`,
        expenseId: nextExp.id,
        formNumber: nextExp.formNumber
      });
    }
  });

  return events;
}

export function getExportTargetExpenses(params: {
  filteredExpenses: Expense[];
  effectiveTab: string;
  filterLpjMode?: 'ALL' | 'GANTUNG' | 'BELUM_KIRIM' | 'MENUNGGU_VERIF' | 'MENUNGGU_REFUND' | 'REVISI' | 'SELESAI';
  activeUser?: UserAccount;
  allUsers?: UserAccount[];
}): Expense[] {
  const { filteredExpenses, effectiveTab, filterLpjMode = 'ALL', activeUser, allUsers = [] } = params;
  if (effectiveTab === 'approval') {
    if (activeUser) {
      return filteredExpenses.filter((e) => isExpensePendingApprovalForUser(e, activeUser, allUsers));
    }
    return filteredExpenses.filter((e) => e.status === 'Menunggu Approval');
  }
  if (effectiveTab === 'disbursement') {
    return filteredExpenses.filter(
      (e) => e.status === 'Siap Dicairkan' || e.status === 'Dicairkan Parsial' || e.status === 'Hold Finance'
    );
  }
  if (effectiveTab === 'lpj-monitor') {
    const disbursed = filteredExpenses.filter(
      (e) => requiresLpjSubmission(e) && (e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial')
    );
    if (filterLpjMode === 'GANTUNG') return disbursed.filter((e) => getEffectiveLpjStatus(e) !== 'Disetujui Accounting');
    if (filterLpjMode === 'BELUM_KIRIM') return disbursed.filter((e) => getEffectiveLpjStatus(e) === 'Belum Dikirim');
    if (filterLpjMode === 'MENUNGGU_VERIF') return disbursed.filter((e) => getEffectiveLpjStatus(e) === 'Menunggu Verifikasi Accounting');
    if (filterLpjMode === 'MENUNGGU_REFUND') return disbursed.filter((e) => getEffectiveLpjStatus(e) === 'Menunggu Pengembalian Sisa');
    if (filterLpjMode === 'REVISI') return disbursed.filter((e) => getEffectiveLpjStatus(e) === 'Perlu Revisi');
    if (filterLpjMode === 'SELESAI') return disbursed.filter((e) => getEffectiveLpjStatus(e) === 'Disetujui Accounting');
    return disbursed;
  }
  return filteredExpenses;
}

export interface ExportTabularData {
  headers: string[];
  rows: (string | number)[][];
  totalsRow: (string | number)[];
  maxItems: number;
  itemDetailHeaders: string[];
  itemDetailRows: (string | number)[][];
}

export function buildExportTabularMatrix(
  list: Expense[],
  slaSettings?: Partial<FinanceSlaSettings> | null
): ExportTabularData {
  const maxItems = Math.max(1, ...list.map((e) => (e.items || []).length));
  const headers = [
    'No',
    'No. Form',
    'Tanggal',
    'Jam (WIB)',
    'Unit Pengajuan',
    'Divisi / Departemen',
    'Sub-Divisi',
    'Regional',
    'Nama Pemohon',
    'Untuk Pejabat',
    'Judul / Keperluan',
    'Jumlah Item',
    'Item Ke',
    'Deskripsi Item',
    'COA Item',
    'Qty Item',
    'Harga Satuan (Rp)',
    'Subtotal Item (Rp)',
    'Keterangan Item',
    'Metode Pencairan',
    'Bank / Lokasi Kas',
    'No. Rekening',
    'Atas Nama / Penerima',
    'Subtotal DPP (Rp)',
    'PPN 11% (Rp)',
    'Potongan PPh (Rp)',
    'Nama Pemasok',
    'Jenis Pembayaran Supplier',
    'No. PO Supplier',
    'Persentase Bayar (%)',
    'Nilai Kontrak Penuh (Rp)',
    'Estimasi Kirim (CBD)',
    'Biaya Lainnya (Rp)',
    'Potongan Supplier (Rp)',
    'Total Bersih (Rp)',
    'Dana Dicairkan (Rp)',
    'Realisasi LPJ (Rp)',
    'Defisit Reimburse LPJ (Rp)',
    'Sisa LPJ Dikembalikan (Rp)',
    'Status Pengajuan',
    'Batas SLA Finance',
    'Status SLA Finance',
    'Status Approval Layer',
    'Status LPJ',
    'Lampiran Pengajuan',
    'Bukti Transfer / Pencairan',
    'Dokumen LPJ',
    'Bukti TF Pengembalian Sisa'
  ];

  const rows: (string | number)[][] = [];
  const itemDetailHeaders = [
    'No. Form',
    'Tanggal',
    'Jam (WIB)',
    'Unit Pengajuan',
    'Divisi',
    'Sub-Divisi',
    'Pemohon',
    'Item Ke',
    'Deskripsi Item',
    'Qty',
    'Harga Satuan (Rp)',
    'Subtotal (Rp)',
    'Keterangan Item',
    'Status Pengajuan'
  ];
  const itemDetailRows: (string | number)[][] = [];

  let grandItemSubtotal = 0;
  let grandDpp = 0;
  let grandPpn = 0;
  let grandPph = 0;
  let grandContractTotal = 0;
  let grandAdditionalFees = 0;
  let grandDeductions = 0;
  let grandNet = 0;
  let grandDisbursed = 0;
  let grandDeficit = 0;
  let grandRefund = 0;

  list.forEach((e, idx) => {
    const totals = calculateExpenseTotals(e);
    const disbursedAmt = e.status === 'Dicairkan' || e.status === 'Dicairkan Parsial' ? getDisbursedNetAmount(e) : 0;
    const realizedAmt = e.lpjVerifiedRealizedAmount ?? e.lpjRealizedAmount;
    const settlement =
      realizedAmt !== undefined
        ? calculateLpjSettlement({ unitType: e.type, disbursedAmount: disbursedAmt || totals.net, realizedAmount: realizedAmt })
        : null;
    const deficitVal = e.lpjDeficitAmount ?? settlement?.deficit ?? 0;
    const refundVal = e.lpjRefundAmount ?? settlement?.refundAmount ?? 0;

    grandDpp += totals.dpp;
    grandPpn += totals.ppn;
    grandPph += totals.pph;
    grandContractTotal += totals.contractTotal;
    grandAdditionalFees += totals.additionalFeesTotal;
    grandDeductions += totals.deductionsTotal;
    grandNet += totals.net;
    grandDisbursed += disbursedAmt;
    grandDeficit += deficitVal;
    grandRefund += refundVal;

    const layerSummary = (e.approvalChain || [])
      .map((l) => `L${l.layer} ${l.role}: ${l.status}${l.approver ? ` (${l.approver})` : ''}`)
      .join(' -> ');
    const bankOrLoc = e.disburseMethod === 'Transfer' ? e.bank || '-' : e.cashLocation || '-';
    const accNum = e.disburseMethod === 'Transfer' ? (e.accountNumber ? `'${e.accountNumber}` : '-') : '-';
    const accName = e.disburseMethod === 'Transfer' ? e.accountName || '-' : e.cashReceiver || '-';
    const attFileCount = Array.isArray(e.attachmentFiles) && e.attachmentFiles.length > 0 ? e.attachmentFiles.length : 0;
    const attInfo = e.attachment
      ? `${e.attachment}${attFileCount > 1 ? ` (${attFileCount} file)` : Array.isArray(e.attachmentPages) && e.attachmentPages.length ? ` (${e.attachmentPages.length} hal)` : ''}`
      : '-';
    const batchProofs = (e.disbursementLogs || [])
      .filter((l) => l.proofFile || l.ref)
      .map((l, bIdx) => `Batch ${bIdx + 1}: ${l.proofFile || l.ref}`);
    const tfInfo = e.transferProofFile
      ? `${e.transferProofFile}${e.disburseRef ? ` (${e.disburseRef})` : ''}`
      : batchProofs.length > 0
        ? batchProofs.join(' | ')
        : e.disburseRef
          ? e.disburseRef
          : e.disbursedDate
            ? `Cair ${formatDateID(e.disbursedDate)}`
            : '-';
    const lpjFileCount = Array.isArray(e.lpjFiles) && e.lpjFiles.length > 0 ? e.lpjFiles.length : 0;
    const lpjInfo = e.lpjFile
      ? `${e.lpjFile}${lpjFileCount > 1 ? ` (${lpjFileCount} file)` : Array.isArray(e.lpjPages) && e.lpjPages.length ? ` (${e.lpjPages.length} hal)` : ''}`
      : '-';
    const refundProofInfo = e.lpjRefundProofFile
      ? `${e.lpjRefundProofFile}${e.lpjRefundRef ? ` (Ref: ${e.lpjRefundRef})` : ''}`
      : '-';

    const items = e.items || [];
    items.forEach((it, itemIdx) => {
      const num = getExpenseItemNumbers(it);
      itemDetailRows.push([
        e.formNumber || '-',
        e.date || '-',
        e.time || '09:00',
        e.type || '-',
        e.division || '-',
        e.subDivision || '-',
        e.requester || '-',
        itemIdx + 1,
        it.desc || '-',
        num.qty,
        num.unitPrice,
        num.subtotal,
        it.noNominalFinance
          ? `Diproses Finance (Tanpa Nominal${it.financeBookingCategory ? ` - ${it.financeBookingCategory}` : ''})`
          : it.hasRejectReturn && !it.disbursed
            ? `Reject/Retur (${it.lastReturnReason || 'Beli Ulang'})`
            : it.disbursed
              ? 'Cair'
              : 'Belum',
        e.status || '-'
      ]);
    });

    const pctCell = isFixedSupplierUnit(e.type) ? `${totals.paymentPercentage}%` : '-';
    const cbdEtaCell =
      e.supplierPaymentType === 'Pembayaran Dimuka (CBD)' && e.supplierCbdEstimatedDeliveryDate
        ? `${formatDateID(e.supplierCbdEstimatedDeliveryDate)}${e.supplierCbdDeliveryNote ? ` (${e.supplierCbdDeliveryNote})` : ''}`
        : '-';

    const slaEval = evaluateFinanceSla(e, slaSettings);
    const slaDeadlineCell = slaEval.deadlineDate ? formatDateID(slaEval.deadlineDate) : '-';
    const slaStatusCell = slaEval.badgeLabel || '-';

    const rowEntries = items.length > 0 ? items : [null];
    rowEntries.forEach((it, itemIdx) => {
      const isFirstItemRow = itemIdx === 0;
      const num = it ? getExpenseItemNumbers(it) : null;
      if (num) {
        grandItemSubtotal += num.subtotal;
      }
      const itemNote = !it
        ? '-'
        : it.noNominalFinance
          ? `Diproses Finance (Tanpa Nominal${it.financeBookingCategory ? ` - ${it.financeBookingCategory}` : ''})`
          : it.hasRejectReturn && !it.disbursed
            ? `Reject/Retur (Beli Ulang: ${it.lastReturnReason || '-'})`
            : it.disbursed
              ? 'Sudah Cair'
              : 'Belum Diproses';

      rows.push([
        idx + 1,
        e.formNumber || '-',
        e.date || '-',
        e.time || '09:00',
        e.type || '-',
        e.division || '-',
        e.subDivision || '-',
        e.regional || '-',
        e.requester || '-',
        e.beneficiaryName || '-',
        e.title || '-',
        items.length,
        it ? itemIdx + 1 : '',
        it ? it.desc || '-' : '',
        it ? it.coa || '-' : '',
        num ? num.qty : '',
        num ? num.unitPrice : '',
        num ? num.subtotal : '',
        it ? itemNote : '',
        e.disburseMethod || '-',
        bankOrLoc,
        accNum,
        accName,
        isFirstItemRow ? totals.dpp : '',
        isFirstItemRow ? totals.ppn : '',
        isFirstItemRow ? totals.pph : '',
        e.supplierName || '-',
        e.supplierPaymentType || '-',
        e.supplierPoNumber || '-',
        pctCell,
        isFirstItemRow ? totals.contractTotal : '',
        cbdEtaCell,
        isFirstItemRow ? totals.additionalFeesTotal : '',
        isFirstItemRow ? totals.deductionsTotal : '',
        isFirstItemRow ? totals.net : '',
        isFirstItemRow ? disbursedAmt : '',
        isFirstItemRow && realizedAmt !== undefined ? realizedAmt : '',
        isFirstItemRow ? deficitVal : '',
        isFirstItemRow ? refundVal : '',
        e.status || '-',
        slaDeadlineCell,
        slaStatusCell,
        layerSummary || '-',
        !e.isReimburse && !requiresLpjSubmission(e) ? 'Tidak Perlu LPJ' : getEffectiveLpjStatus(e),
        attInfo,
        tfInfo,
        lpjInfo,
        refundProofInfo
      ]);
    });
  });

  const totalsRow: (string | number)[] = [
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'TOTAL KESELURUHAN',
    '',
    '',
    '',
    '',
    '',
    '',
    grandItemSubtotal,
    '',
    '',
    '',
    '',
    '',
    grandDpp,
    grandPpn,
    grandPph,
    '',
    '',
    '',
    '',
    grandContractTotal,
    '',
    grandAdditionalFees,
    grandDeductions,
    grandNet,
    grandDisbursed,
    '',
    grandDeficit,
    grandRefund,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    ''
  ];

  return { headers, rows, totalsRow, maxItems, itemDetailHeaders, itemDetailRows };
}

export function exportExpensesCSVContent(
  list: Expense[],
  nowStr: string = new Date().toLocaleString('id-ID'),
  filterSummary: string = '',
  slaSettings?: Partial<FinanceSlaSettings> | null
): string {
  const esc = (v: unknown) => {
    let t = String(v ?? '');
    if (/^[=+@\t\r]/.test(t) || /^-[^\d\s]/.test(t)) t = "'" + t;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const sep = ';';
  const matrix = buildExportTabularMatrix(list, slaSettings);
  const lines: string[] = [
    'sep=;',
    [esc('PT RAJA RASA KULINER — REKAP LAPORAN PENGAJUAN & PENCAIRAN DANA')].join(sep),
    [esc(`Tanggal Unduh: ${nowStr}`), esc(`Total Dokumen: ${list.length}`), ...(filterSummary ? [esc(`Filter: ${filterSummary}`)] : [])].join(sep),
    '',
    matrix.headers.map(esc).join(sep)
  ];

  matrix.rows.forEach((row) => {
    lines.push(row.map(esc).join(sep));
  });

  lines.push('');
  lines.push(matrix.totalsRow.map(esc).join(sep));

  return '\uFEFF' + lines.join('\r\n');
}

export function createSeedExpenses(): Expense[] {
  const today = getLocalTodayDateStr();
  const d1 = new Date();
  d1.setDate(d1.getDate() - 1);
  const yesterday = getLocalTodayDateStr(d1);
  const d2 = new Date();
  d2.setDate(d2.getDate() - 3);
  const threeDaysAgo = getLocalTodayDateStr(d2);

  return [
    {
      id: 'EXP-SEED-001',
      formNumber: 'RRK/DNA/OR/JAB/2026/XII/001',
      type: 'Pengajuan Dana',
      date: today,
      time: '10:15',
      requester: 'Siti Rahmawati',
      division: 'Outlet / Restoran',
      regional: 'Jabodetabek',
      title: 'Pengisian Gas Elpiji & Kebersihan Outlet Bekasi',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Menunggu Approval',
      disburseMethod: 'Transfer',
      bank: 'BCA',
      accountNumber: '8820192831',
      accountName: 'Siti Rahmawati',
      hasPpn: false,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'Tabung Gas 12kg (Refill 15 Tabung)', coa: '6101 - Operasional Outlet & Gas', qty: 15, price: 215000, isTaxablePph: false, disbursed: false },
        { desc: 'Paket Sanitizer & Chemical Dapur', coa: '6101 - Operasional Outlet & Gas', qty: 4, price: 325000, isTaxablePph: false, disbursed: false }
      ],
      approvalChain: [
        { layer: 1, role: 'Supervisor / Manager', tier: 1, status: 'Pending', note: 'Layer 1: Supervisor / Manager' }
      ],
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: []
    },
    {
      id: 'EXP-SEED-002',
      formNumber: 'RRK/SUP/PS/PST/2026/XII/001',
      type: 'Pembayaran Supplier',
      date: today,
      time: '11:30',
      requester: 'Hendri Kurniawan',
      division: 'Pengadaan & Supplier',
      regional: 'Pusat / Head Office',
      title: 'Pelunasan Invoice Ayam Fillet & Tepung Bumbu Mingguan',
      isUrgent: true,
      isTaxBorneByCompany: false,
      status: 'Menunggu Approval',
      disburseMethod: 'Transfer',
      bank: 'Mandiri',
      accountNumber: '1330098127611',
      accountName: 'PT Sumber Unggas Makmur',
      hasPpn: true,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'INV-SUM/1208 - Ayam Dada Fillet 500 Kg', coa: '5101 - HPP Bahan Baku', qty: 500, price: 42000, isTaxablePph: false, disbursed: false },
        { desc: 'INV-SUM/1209 - Tepung Marinasi Dkriuk 200 Pack', coa: '5101 - HPP Bahan Baku', qty: 200, price: 28000, isTaxablePph: false, disbursed: false }
      ],
      approvalChain: [
        { layer: 1, role: 'Supervisor / Manager', tier: 1, status: 'Approved', approver: 'Abdurrahman (Manager)', timestamp: `${formatDateID(today)}, 11:45`, note: 'Sesuai PO Mingguan' },
        { layer: 2, role: 'General Manager', tier: 2, assignedUserId: 'USR-IBNU', assignedUserName: "Ibnu Mas'ud", status: 'Pending', note: 'Layer 2: General Manager' },
        { layer: 3, role: 'Direktur', tier: 3, assignedUserId: 'USR-ABUBAKAR', assignedUserName: 'Abu Bakar', status: 'Pending', note: 'Layer 3: Direktur (URGENT / > 25 Jt)' }
      ],
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: []
    },
    {
      id: 'EXP-SEED-003',
      formNumber: 'RRK/PGD/CKP/JBR/2026/XII/001',
      type: 'Pengajuan Pengadaan Barang',
      date: yesterday,
      time: '13:20',
      requester: 'Hendri Kurniawan',
      division: 'Central Kitchen / Produksi',
      regional: 'Jawa Barat',
      title: 'Pengadaan Kemasan Box Dkriuk & Mesin Sealer Central Kitchen',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Siap Dicairkan',
      disburseMethod: 'Transfer',
      bank: 'BCA',
      accountNumber: '5210094812',
      accountName: 'CV Kemasan Nusantara',
      hasPpn: true,
      pphRate: 0.02,
      pphLabel: 'Potongan PPh 23 — Jasa (2%)',
      items: [
        { desc: 'Box Kemasan Dkriuk Cetak Custom (10.000 pcs)', coa: '5102 - Kemasan & Packaging', qty: 10000, price: 1150, isTaxablePph: false, disbursed: false },
        { desc: 'Jasa Kalibrasi & Instalasi Sealer Line B', coa: '6301 - Pemeliharaan Aset', qty: 1, price: 2400000, isTaxablePph: true, disbursed: false }
      ],
      approvalChain: [
        { layer: 1, role: 'Supervisor / Manager', tier: 1, status: 'Approved', approver: 'Abdurrahman (Manager)', timestamp: `${formatDateID(yesterday)}, 14:05`, note: 'Disetujui sesuai stok minimal' },
        { layer: 2, role: 'General Manager', tier: 2, assignedUserId: 'USR-IBNU', assignedUserName: "Ibnu Mas'ud", status: 'Approved', approver: "Ibnu Mas'ud (General Manager)", timestamp: `${formatDateID(yesterday)}, 15:10`, note: 'Lanjut proses Finance' }
      ],
      fullApprovedDate: yesterday,
      fullApprovedTime: '15:10',
      disbursementLogs: [],
      lpjStatus: 'Belum Dikirim',
      lpjMessages: []
    },
    {
      id: 'EXP-SEED-004',
      formNumber: 'RRK/PDN/OP/JTM/2026/XII/001',
      type: 'Pengajuan Perjalanan Dinas',
      date: threeDaysAgo,
      time: '09:40',
      requester: 'Abdullah',
      division: 'Outlet / Restoran',
      regional: 'Jawa Timur',
      title: 'Audit Pembukaan Mitra Outlet Baru Surabaya',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Dicairkan',
      disburseMethod: 'Transfer',
      bank: 'BRI',
      accountNumber: '034101009812503',
      accountName: 'Abdullah',
      hasPpn: false,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'Uang Saku Perdin (Surabaya 2 Malam)', coa: '6202 - Perjalanan Dinas', qty: 1, price: 200000, isTaxablePph: false, disbursed: true },
        { desc: 'Uang Makan Perdin (Surabaya 3 Hari)', coa: '6202 - Perjalanan Dinas', qty: 1, price: 450000, isTaxablePph: false, disbursed: true },
        { desc: 'Tiket Kereta Eksekutif PP & Transport Lokal', coa: '6201 - Transportasi & Kurir', qty: 1, price: 1450000, isTaxablePph: false, disbursed: true }
      ],
      approvalChain: [
        { layer: 1, role: 'Supervisor / Manager', tier: 1, status: 'Approved', approver: 'Abdurrahman (Manager)', timestamp: `${formatDateID(threeDaysAgo)}, 11:00`, note: 'Sesuai jadwal pembukaan mitra' }
      ],
      fullApprovedDate: threeDaysAgo,
      fullApprovedTime: '11:00',
      disbursedDate: threeDaysAgo,
      disburseRef: 'TRF-BCA-261210-044',
      disbursementLogs: [],
      lpjStatus: 'Menunggu Verifikasi Accounting',
      lpjFile: 'LPJ_Audit_Surabaya_Abdullah.pdf',
      lpjSubmittedDate: `${formatDateID(yesterday)}, 16:40`,
      lpjMessages: [
        { sender: 'Abdullah (Pemohon)', text: 'Mengirim nota tiket kereta & bill hotel audit Surabaya.', time: `${formatDateID(yesterday)}, 16:40` }
      ]
    },
    {
      id: 'EXP-SEED-005',
      formNumber: 'RRK/SNK/FA/PST/2026/XII/001',
      type: 'Pengajuan Snack Meeting',
      date: threeDaysAgo,
      time: '15:10',
      requester: 'Rina Kartika, S.Ak',
      division: 'Finance & Accounting',
      regional: 'Pusat / Head Office',
      title: 'Snack Meeting Evaluasi Tutup Buku Akhir Tahun',
      isUrgent: false,
      isTaxBorneByCompany: false,
      status: 'Dicairkan',
      disburseMethod: 'Cash',
      cashLocation: 'Kas Besar Kantor Pusat',
      cashReceiver: 'Rina Kartika, S.Ak',
      hasPpn: false,
      pphRate: 0,
      pphLabel: 'Tanpa Potongan PPh',
      items: [
        { desc: 'Biaya Konsumsi Snack Meeting (Rapat Evaluasi Finance)', coa: '6203 - Konsumsi & Snack Rapat', qty: 1, price: 480000, isTaxablePph: false, disbursed: true }
      ],
      snackParticipants: [
        { name: 'Rina Kartika, S.Ak', division: 'Finance & Accounting', signature: 'Hadir' },
        { name: 'Aisyah Putri, S.Ak', division: 'Finance & Accounting', signature: 'Hadir' },
        { name: "Ibnu Mas'ud", division: 'Operasional Pusat', signature: 'Hadir' }
      ],
      approvalChain: [
        { layer: 1, role: 'General Manager', tier: 2, status: 'Approved', approver: "Ibnu Mas'ud (General Manager)", timestamp: `${formatDateID(threeDaysAgo)}, 15:45`, note: 'Disetujui' }
      ],
      fullApprovedDate: threeDaysAgo,
      fullApprovedTime: '15:45',
      disbursedDate: yesterday,
      disburseRef: 'BKK-PST-202612-012',
      disbursementLogs: [],
      lpjStatus: 'Disetujui Accounting',
      lpjFile: 'Nota_Snack_Meeting_Finance.jpg',
      lpjSubmittedDate: `${formatDateID(yesterday)}, 17:10`,
      lpjMessages: [
        { sender: 'Rina Kartika, S.Ak (Pemohon)', text: 'Nota pembelian snack bakery terlampir.', time: `${formatDateID(yesterday)}, 17:10` },
        { sender: 'Aisyah Putri, S.Ak (Staff Accounting)', text: 'Dokumen & bukti nota LPJ valid dan disetujui.', time: `${formatDateID(today)}, 09:05` }
      ]
    }
  ];
}

export function isEligibleForBatchDisburse(exp: Expense): boolean {
  return exp.status === 'Siap Dicairkan' || exp.status === 'Dicairkan Parsial' || exp.status === 'Hold Finance';
}

export function applyBatchDisbursementToExpenses(params: {
  expenses: Expense[];
  selectedIds: Set<string>;
  date: string;
  proof?: UploadedProofData;
  proofsById?: BatchDisburseProofMap;
}): { nextExpenses: Expense[]; updatedDocs: Expense[] } {
  const { expenses, selectedIds, date, proof, proofsById } = params;
  const updatedDocs: Expense[] = [];
  const nextExpenses = expenses.map((exp) => {
    if (!selectedIds.has(exp.id) || !isEligibleForBatchDisburse(exp)) return exp;

    const expProof = proofsById?.[exp.id] || proof;
    const isMulti = isMultiBatchUnit(exp.type);
    let nextItems = exp.items || [];
    let nextLogs = exp.disbursementLogs || [];

    if (isMulti && nextItems.some((it) => !it.disbursed)) {
      const useSimpleTotalNet = canUseSimpleDisbursement(exp);
      let remAmount = 0;
      const remDescs: string[] = [];
      nextItems = nextItems.map((it) => {
        if (it.disbursed) return it;
        const sub = (Number(it.qty) || 0) * (Number(it.price) || 0);
        remAmount += sub;
        remDescs.push(it.desc);
        return {
          ...it,
          disbursed: true,
          disbursedDate: date,
          realizedSubtotal: it.realizedSubtotal ?? sub
        };
      });
      nextLogs = [
        ...nextLogs,
        {
          date,
          itemsSummary: remDescs.join(', '),
          vendorAccount: exp.disburseMethod === 'Transfer' ? `${exp.bank || 'Bank'} ${exp.accountNumber || ''}`.trim() : exp.cashLocation || 'Kas Pusat',
          method: exp.disburseMethod,
          amount: useSimpleTotalNet ? calculateExpenseTotals(exp).net : remAmount,
          proofFile: expProof?.fileName || '',
          proofDataUrl: expProof?.dataUrl || '',
          proofPages: expProof?.pages || []
        }
      ];
    }

    const nextHoldIntervals =
      exp.status === 'Hold Finance'
        ? (exp.holdIntervals || []).map((iv) => (iv.endDate ? iv : { ...iv, endDate: date }))
        : exp.holdIntervals;

    const updated: Expense = {
      ...exp,
      status: 'Dicairkan',
      items: nextItems,
      disbursementLogs: nextLogs,
      disbursedDate: date,
      transferProofFile: expProof?.fileName || exp.transferProofFile,
      transferProofDataUrl: expProof?.dataUrl || exp.transferProofDataUrl,
      transferProofPages: expProof?.pages || exp.transferProofPages,
      holdResolvedAt: exp.status === 'Hold Finance' ? date : exp.holdResolvedAt,
      holdIntervals: nextHoldIntervals
    };
    updatedDocs.push(updated);
    return updated;
  });

  return { nextExpenses, updatedDocs };
}

export function applyFinanceHoldToExpenses(params: {
  expenses: Expense[];
  targetIds: Set<string>;
  reason: string;
  actorName: string;
  timestamp: string;
  dateStr?: string;
}): { nextExpenses: Expense[]; updatedDocs: Expense[] } {
  const { expenses, targetIds, reason, actorName, timestamp, dateStr } = params;
  const cleanReason = reason.trim() || 'Menunggu kelengkapan dokumen dari pemohon';
  const holdStartIso = dateStr || parseIndonesianDisplayDateTime(timestamp)?.date || getLocalTodayDateStr();
  const updatedDocs: Expense[] = [];
  const nextExpenses = expenses.map((exp) => {
    if (!targetIds.has(exp.id)) return exp;
    if (exp.status !== 'Siap Dicairkan' && exp.status !== 'Dicairkan Parsial') return exp;
    const prevIntervals = Array.isArray(exp.holdIntervals) ? exp.holdIntervals : [];
    const hasOpen = prevIntervals.some((iv) => !iv.endDate);
    const nextIntervals = hasOpen ? prevIntervals : [...prevIntervals, { startDate: holdStartIso }];
    const updated: Expense = {
      ...exp,
      status: 'Hold Finance',
      holdReason: cleanReason,
      heldBy: actorName,
      heldAt: timestamp,
      holdResolvedAt: undefined,
      holdIntervals: nextIntervals
    };
    updatedDocs.push(updated);
    return updated;
  });
  return { nextExpenses, updatedDocs };
}

export function applyReleaseFinanceHold(expense: Expense, resolvedAt: string, resolvedDateStr?: string): Expense {
  const hasPartialDisbursed = isMultiBatchUnit(expense.type) && (expense.items || []).some((it) => it.disbursed);
  const endIso = resolvedDateStr || parseIndonesianDisplayDateTime(resolvedAt)?.date || getLocalTodayDateStr();
  const prevIntervals = Array.isArray(expense.holdIntervals) ? expense.holdIntervals : [];
  const nextIntervals =
    prevIntervals.length > 0
      ? prevIntervals.map((iv) => (iv.endDate ? iv : { ...iv, endDate: endIso }))
      : expense.heldAt
        ? [
            {
              startDate: parseIndonesianDisplayDateTime(expense.heldAt)?.date || endIso,
              endDate: endIso
            }
          ]
        : undefined;
  return {
    ...expense,
    status: hasPartialDisbursed ? 'Dicairkan Parsial' : 'Siap Dicairkan',
    holdResolvedAt: resolvedAt,
    ...(nextIntervals ? { holdIntervals: nextIntervals } : {})
  };
}

export function applyRequesterHoldFollowUp(params: {
  expense: Expense;
  note: string;
  fileData?: { fileName: string; dataUrl: string; pages: string[] };
  resolvedAt: string;
  resolvedDateStr?: string;
}): Expense {
  const { expense, note, fileData, resolvedAt, resolvedDateStr } = params;
  const hasPartialDisbursed = isMultiBatchUnit(expense.type) && (expense.items || []).some((it) => it.disbursed);
  const endIso = resolvedDateStr || parseIndonesianDisplayDateTime(resolvedAt)?.date || getLocalTodayDateStr();
  const prevIntervals = Array.isArray(expense.holdIntervals) ? expense.holdIntervals : [];
  const nextIntervals =
    prevIntervals.length > 0
      ? prevIntervals.map((iv) => (iv.endDate ? iv : { ...iv, endDate: endIso }))
      : expense.heldAt
        ? [
            {
              startDate: parseIndonesianDisplayDateTime(expense.heldAt)?.date || endIso,
              endDate: endIso
            }
          ]
        : undefined;
  const existingPages = Array.isArray(expense.attachmentPages) ? expense.attachmentPages : [];
  const mergedPages = fileData?.pages?.length
    ? [...existingPages, ...fileData.pages]
    : existingPages;
  const nextAttachmentName = fileData
    ? expense.attachment
      ? `${expense.attachment}, ${fileData.fileName}`
      : fileData.fileName
    : expense.attachment;

  return {
    ...expense,
    status: hasPartialDisbursed ? 'Dicairkan Parsial' : 'Siap Dicairkan',
    holdResponseNote: note.trim() || 'Kelengkapan dokumen dikirimkan oleh pemohon',
    holdResolvedAt: resolvedAt,
    ...(nextIntervals ? { holdIntervals: nextIntervals } : {}),
    attachment: nextAttachmentName,
    attachmentDataUrl: fileData?.dataUrl || expense.attachmentDataUrl,
    attachmentPages: mergedPages.length ? mergedPages : expense.attachmentPages
  };
}

export function applyProcurementRejectReturn(params: {
  expense: Expense;
  itemIndex: number;
  qtyRejected: number;
  reason: string;
  resolution: 'Beli Ulang' | 'Retur Vendor';
  actorName: string;
  dateStr: string;
}): Expense {
  const { expense, itemIndex, qtyRejected, reason, resolution, actorName, dateStr } = params;
  const targetItem = expense.items?.[itemIndex];
  if (!isProcurementGoodsUnit(expense.type) || !targetItem) return expense;

  const cleanReason = reason.trim() || 'Barang ditolak / reject saat penerimaan';
  const safeQty = Math.max(1, Math.min(Number(targetItem.qty) || 1, Math.round(Number(qtyRejected) || 1)));
  const logEntry: ProcurementReturnLog = {
    id: `RET-${Date.now()}-${itemIndex}`,
    date: dateStr,
    itemIndex,
    itemDesc: targetItem.desc,
    qtyRejected: safeQty,
    reason: cleanReason,
    resolution,
    actor: actorName
  };

  const nextItems = (expense.items || []).map((it, idx) => {
    if (idx !== itemIndex) return it;
    return {
      ...it,
      disbursed: resolution === 'Beli Ulang' ? false : it.disbursed,
      hasRejectReturn: true,
      returnCount: (it.returnCount || 0) + 1,
      lastReturnReason: cleanReason,
      lastReturnDate: dateStr,
      vendorNote:
        resolution === 'Beli Ulang'
          ? `Reject/Retur (${safeQty}x) — Perlu Pembelian Ulang`
          : `Retur Vendor (${safeQty}x): ${cleanReason}`
    };
  });

  const nextStatus =
    resolution === 'Beli Ulang' && (expense.status === 'Dicairkan' || expense.status === 'Dicairkan Parsial')
      ? nextItems.some((it) => it.disbursed)
        ? 'Dicairkan Parsial'
        : 'Siap Dicairkan'
      : expense.status;

  return {
    ...expense,
    status: nextStatus,
    items: nextItems,
    procurementReturnLogs: [logEntry, ...(expense.procurementReturnLogs || [])],
    lpjMessages: [
      ...(expense.lpjMessages || []),
      {
        sender: `${actorName} (Tim Finance)`,
        text: `[${resolution}] Item "${targetItem.desc}" (${safeQty}x): ${cleanReason}.${
          resolution === 'Beli Ulang' ? ' Item dibuka kembali untuk proses Pembelian Ulang oleh Finance.' : ''
        }`,
        time: dateStr
      }
    ]
  };
}

export function applyProcurementLpjSubmission(params: {
  expense: Expense;
  mode: 'Parsial' | 'Bundle';
  batchLabel?: string;
  itemIndices: number[];
  realizedAmount: number;
  note: string;
  files: UploadedFileEntry[];
  submitterName: string;
  submittedAt: string;
}): Expense {
  const { expense, mode, batchLabel, itemIndices, realizedAmount, note, files, submitterName, submittedAt } = params;
  const existingBatches = expense.procurementLpjBatches || [];
  const nextBatchNum = existingBatches.length + 1;
  const effectiveIndices =
    mode === 'Bundle' && itemIndices.length === 0
      ? (expense.items || []).map((_, idx) => idx)
      : itemIndices;
  const selectedNames = effectiveIndices
    .map((idx) => expense.items?.[idx]?.desc)
    .filter((d): d is string => Boolean(d));
  const itemsSummary =
    selectedNames.length > 0
      ? selectedNames.join(', ')
      : mode === 'Bundle'
        ? 'Seluruh Item Pengadaan (Bundle)'
        : `Batch Pembelian #${nextBatchNum}`;

  const mergedPages = files.flatMap((f) => (f.pages && f.pages.length ? f.pages : f.dataUrl ? [f.dataUrl] : []));
  const joinedFileNames = files.map((f) => f.fileName).filter(Boolean).join(', ') || `LPJ_${mode}_Batch${nextBatchNum}.pdf`;
  const cleanRealized = Math.max(0, Math.round(Number(realizedAmount) || 0));

  const newBatch: ProcurementLpjBatch = {
    id: `PLPJ-${Date.now()}-${nextBatchNum}`,
    mode,
    batchLabel:
      (batchLabel || '').trim() ||
      (mode === 'Bundle' ? `LPJ Bundle #${nextBatchNum}` : `LPJ Parsial Batch #${nextBatchNum}`),
    itemIndices: effectiveIndices,
    itemsSummary,
    realizedAmount: cleanRealized,
    submittedAt,
    submittedBy: submitterName,
    note: note.trim(),
    files,
    lpjFile: joinedFileNames,
    lpjDataUrl: files[0]?.dataUrl || '',
    lpjPages: mergedPages,
    status: 'Menunggu Verifikasi Accounting'
  };

  const nextBatches = [...existingBatches, newBatch];
  const combinedFiles = [...(expense.lpjFiles || []), ...files];
  const combinedPages = [...(expense.lpjPages || []), ...mergedPages];
  const totalReportedRealized = nextBatches.reduce((sum, b) => sum + (Number(b.realizedAmount) || 0), 0);

  return {
    ...expense,
    lpjStatus: 'Menunggu Verifikasi Accounting',
    lpjFile: combinedFiles.length
      ? `${combinedFiles.length} File LPJ (${combinedFiles.map((f) => f.fileName).join(', ')})`
      : joinedFileNames,
    lpjDataUrl: combinedFiles[0]?.dataUrl || expense.lpjDataUrl,
    lpjPages: combinedPages.length ? combinedPages : expense.lpjPages,
    lpjFiles: combinedFiles.length ? combinedFiles : expense.lpjFiles,
    lpjSubmittedDate: submittedAt,
    lpjRealizedAmount: totalReportedRealized,
    procurementLpjBatches: nextBatches,
    lpjMessages: [
      ...(expense.lpjMessages || []),
      {
        sender: `${submitterName} (Tim Finance)`,
        text: `Mengirim ${newBatch.batchLabel} (${mode}) ke Accounting · Item: ${itemsSummary} · Realisasi ${formatIDR(cleanRealized)}${note.trim() ? ` · Catatan: ${note.trim()}` : ''}`,
        time: submittedAt
      }
    ]
  };
}

export function applyProcurementLpjBatchVerification(params: {
  expense: Expense;
  batchId: string;
  newStatus: LpjStatus;
  verifiedRealizedAmount?: number;
  note: string;
  verifierName: string;
  verifiedAt: string;
}): Expense {
  const { expense, batchId, newStatus, verifiedRealizedAmount, note, verifierName, verifiedAt } = params;
  const batches = expense.procurementLpjBatches || [];
  let matchedBatch: ProcurementLpjBatch | undefined;

  const nextBatches = batches.map((b) => {
    if (b.id !== batchId) return b;
    const verifiedAmt =
      verifiedRealizedAmount !== undefined ? Math.max(0, Math.round(verifiedRealizedAmount)) : b.realizedAmount;
    matchedBatch = {
      ...b,
      status: newStatus,
      verifiedRealizedAmount: verifiedAmt,
      verifiedAt,
      verifiedBy: verifierName,
      accountingNote: note.trim()
    };
    return matchedBatch;
  });

  if (!matchedBatch) return expense;

  const hasRevision = nextBatches.some((b) => b.status === 'Perlu Revisi');
  const hasWaiting = nextBatches.some((b) => b.status === 'Menunggu Verifikasi Accounting');
  const allApproved = nextBatches.length > 0 && nextBatches.every((b) => b.status === 'Disetujui Accounting');
  const allItemsDisbursed = (expense.items || []).length > 0 && (expense.items || []).every((it) => it.disbursed);
  const hasBundleBatch = nextBatches.some((b) => b.mode === 'Bundle');

  let overallStatus: LpjStatus = 'Menunggu Verifikasi Accounting';
  if (hasRevision) {
    overallStatus = 'Perlu Revisi';
  } else if (hasWaiting) {
    overallStatus = 'Menunggu Verifikasi Accounting';
  } else if (allApproved && (allItemsDisbursed || hasBundleBatch || expense.status === 'Dicairkan')) {
    overallStatus = 'Disetujui Accounting';
  } else if (allApproved) {
    overallStatus = 'Belum Dikirim';
  }

  const totalVerified = nextBatches
    .filter((b) => b.status === 'Disetujui Accounting')
    .reduce((sum, b) => sum + (b.verifiedRealizedAmount ?? b.realizedAmount ?? 0), 0);

  return {
    ...expense,
    lpjStatus: overallStatus,
    lpjVerifiedRealizedAmount: totalVerified > 0 ? totalVerified : expense.lpjVerifiedRealizedAmount,
    procurementLpjBatches: nextBatches,
    lpjMessages: [
      ...(expense.lpjMessages || []),
      {
        sender: `${verifierName} (Staff Accounting)`,
        text: `${matchedBatch.batchLabel} (${matchedBatch.mode}): ${newStatus} · Terverifikasi ${formatIDR(matchedBatch.verifiedRealizedAmount ?? matchedBatch.realizedAmount)}${note.trim() ? ` · ${note.trim()}` : ''}`,
        time: verifiedAt
      }
    ]
  };
}

export function applyApprovalDecisionToExpenses(params: {
  expenses: Expense[];
  expenseId: string;
  decision: 'Approved' | 'Rejected';
  note?: string;
  actor: UserAccount | undefined;
  allUsers: UserAccount[];
  nowDateIso: string;
  nowTimeStr: string;
}): {
  ok: boolean;
  error?: string;
  nextExpenses: Expense[];
  updatedExpense: Expense | null;
  appliedLayer?: number;
} {
  const { expenses, expenseId, decision, note = '', actor, allUsers, nowDateIso, nowTimeStr } = params;
  const target = expenses.find((e) => e.id === expenseId);
  if (!target) {
    return { ok: false, error: 'Dokumen pengajuan tidak ditemukan.', nextExpenses: expenses, updatedExpense: null };
  }
  if (target.status !== 'Menunggu Approval') {
    return { ok: false, error: 'Dokumen ini sudah diproses dan tidak lagi menunggu approval.', nextExpenses: expenses, updatedExpense: null };
  }
  const pendingLayer = getActivePendingApprovalLayer(target);
  if (!pendingLayer || !actor || !canUserApproveLayer(actor, target, pendingLayer.role, pendingLayer, allUsers)) {
    return { ok: false, error: 'Anda tidak memiliki wewenang untuk layer approval ini.', nextExpenses: expenses, updatedExpense: null };
  }

  const nowFormatted = `${formatDateID(nowDateIso)}, ${nowTimeStr}`;
  const cleanNote = note.trim() || (decision === 'Approved' ? 'Disetujui' : 'Ditolak');
  const nextChain = (target.approvalChain || []).map((l) =>
    l.layer === pendingLayer.layer
      ? {
          ...l,
          status: decision,
          approver: `${actor.name} (${actor.position})`,
          timestamp: nowFormatted,
          note: cleanNote
        }
      : l
  );
  const stillPending = nextChain.some((l) => l.status === 'Pending');
  const isFullApproved = decision === 'Approved' && !stillPending;
  const updatedExpense: Expense = {
    ...target,
    approvalChain: nextChain,
    status: decision === 'Rejected' ? 'Ditolak' : stillPending ? 'Menunggu Approval' : 'Siap Dicairkan',
    ...(isFullApproved ? { fullApprovedDate: nowDateIso, fullApprovedTime: nowTimeStr } : {})
  };
  const nextExpenses = expenses.map((e) => (e.id === expenseId ? updatedExpense : e));
  return {
    ok: true,
    nextExpenses,
    updatedExpense,
    appliedLayer: pendingLayer.layer
  };
}

export function applyBatchApprovalToExpenses(params: {
  expenses: Expense[];
  selectedIds: Set<string>;
  note?: string;
  actor: UserAccount | undefined;
  allUsers: UserAccount[];
  nowDateIso: string;
  nowTimeStr: string;
}): {
  nextExpenses: Expense[];
  updatedDocs: Expense[];
  processedCount: number;
} {
  const { expenses, selectedIds, note = '', actor, allUsers, nowDateIso, nowTimeStr } = params;
  if (!actor || !selectedIds.size) {
    return { nextExpenses: expenses, updatedDocs: [], processedCount: 0 };
  }
  const nowFormatted = `${formatDateID(nowDateIso)}, ${nowTimeStr}`;
  const cleanNote = note.trim() || 'Disetujui melalui Batch Approval';
  const updatedDocs: Expense[] = [];

  const nextExpenses = expenses.map((exp) => {
    if (!selectedIds.has(exp.id) || exp.status !== 'Menunggu Approval') return exp;
    const pLayer = getActivePendingApprovalLayer(exp);
    if (!pLayer || !canUserApproveLayer(actor, exp, pLayer.role, pLayer, allUsers)) return exp;

    const nextChain = (exp.approvalChain || []).map((l) =>
      l.layer === pLayer.layer
        ? {
            ...l,
            status: 'Approved' as const,
            approver: `${actor.name} (${actor.position})`,
            timestamp: nowFormatted,
            note: cleanNote
          }
        : l
    );
    const stillPending = nextChain.some((l) => l.status === 'Pending');
    const nextExp: Expense = {
      ...exp,
      approvalChain: nextChain,
      status: stillPending ? 'Menunggu Approval' : 'Siap Dicairkan',
      ...(!stillPending ? { fullApprovedDate: nowDateIso, fullApprovedTime: nowTimeStr } : {})
    };
    updatedDocs.push(nextExp);
    return nextExp;
  });

  return {
    nextExpenses,
    updatedDocs,
    processedCount: updatedDocs.length
  };
}

export type MasterEntityType = 'position' | 'department' | 'subDivision' | 'regional' | 'bank';

export function countMasterEntityUsage(params: {
  entityType: MasterEntityType;
  value: string;
  division?: string;
  users: UserAccount[];
  expenses: Expense[];
}): { usersCount: number; expensesCount: number; total: number } {
  const { entityType, value, division = '', users, expenses } = params;
  const norm = value.trim().toLowerCase();
  const normDiv = division.trim().toLowerCase();
  if (!norm) return { usersCount: 0, expensesCount: 0, total: 0 };

  let usersCount = 0;
  let expensesCount = 0;

  if (entityType === 'position') {
    usersCount = users.filter((u) => (u.position || '').trim().toLowerCase() === norm).length;
    expensesCount = expenses.filter((e) => (e.beneficiaryPosition || '').trim().toLowerCase() === norm).length;
  } else if (entityType === 'department') {
    usersCount = users.filter((u) => (u.department || '').trim().toLowerCase() === norm).length;
    expensesCount = expenses.filter((e) => (e.division || '').trim().toLowerCase() === norm).length;
  } else if (entityType === 'subDivision') {
    usersCount = users.filter(
      (u) => (u.department || '').trim().toLowerCase() === normDiv && (u.subDivision || '').trim().toLowerCase() === norm
    ).length;
    expensesCount = expenses.filter(
      (e) => (e.division || '').trim().toLowerCase() === normDiv && (e.subDivision || '').trim().toLowerCase() === norm
    ).length;
  } else if (entityType === 'regional') {
    expensesCount = expenses.filter((e) => (e.regional || '').trim().toLowerCase() === norm).length;
  } else if (entityType === 'bank') {
    expensesCount = expenses.filter((e) => (e.bank || '').trim().toLowerCase() === norm).length;
  }

  return { usersCount, expensesCount, total: usersCount + expensesCount };
}

export function renameMasterEntityInState(params: {
  entityType: MasterEntityType;
  oldName: string;
  newName: string;
  division?: string;
  positions: string[];
  departments: string[];
  subDivisions: Record<string, string[]>;
  regionals: string[];
  bankOptions: string[];
  users: UserAccount[];
  expenses: Expense[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures: Record<string, DivisionStructureConfig>;
  divisionApprovalRules: DivisionApprovalRule[];
}): {
  ok: boolean;
  error?: string;
  positions: string[];
  departments: string[];
  subDivisions: Record<string, string[]>;
  regionals: string[];
  bankOptions: string[];
  users: UserAccount[];
  expenses: Expense[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures: Record<string, DivisionStructureConfig>;
  divisionApprovalRules: DivisionApprovalRule[];
} {
  const { entityType, oldName, division = '' } = params;
  const cleanOld = oldName.trim();
  const cleanNew = params.newName.trim();
  const baseReturn = {
    positions: params.positions,
    departments: params.departments,
    subDivisions: params.subDivisions,
    regionals: params.regionals,
    bankOptions: params.bankOptions,
    users: params.users,
    expenses: params.expenses,
    divisionStructure: params.divisionStructure,
    subDivisionStructures: params.subDivisionStructures,
    divisionApprovalRules: params.divisionApprovalRules
  };

  if (!cleanNew) {
    return { ...baseReturn, ok: false, error: 'Nama baru tidak boleh kosong.' };
  }
  if (cleanOld === cleanNew) {
    return { ...baseReturn, ok: true };
  }

  const eq = (a?: string, b?: string) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

  if (entityType === 'position') {
    if (params.positions.some((p) => !eq(p, cleanOld) && eq(p, cleanNew))) {
      return { ...baseReturn, ok: false, error: `Jabatan "${cleanNew}" sudah ada.` };
    }
    const nextPositions = params.positions.map((p) => (eq(p, cleanOld) ? cleanNew : p));
    const nextUsers = params.users.map((u) => (eq(u.position, cleanOld) ? { ...u, position: cleanNew } : u));
    const nextExpenses = params.expenses.map((e) =>
      eq(e.beneficiaryPosition, cleanOld) ? { ...e, beneficiaryPosition: cleanNew } : e
    );
    const nextRules = params.divisionApprovalRules.map((r) => ({
      ...r,
      layers: r.layers.map((ly) => (eq(ly.role, cleanOld) ? { ...ly, role: cleanNew } : ly))
    }));
    return {
      ...baseReturn,
      ok: true,
      positions: nextPositions,
      users: nextUsers,
      expenses: nextExpenses,
      divisionApprovalRules: nextRules
    };
  }

  if (entityType === 'department') {
    if (params.departments.some((d) => !eq(d, cleanOld) && eq(d, cleanNew))) {
      return { ...baseReturn, ok: false, error: `Divisi "${cleanNew}" sudah ada.` };
    }
    const nextDepartments = params.departments.map((d) => (eq(d, cleanOld) ? cleanNew : d));
    const nextSubDivisions: Record<string, string[]> = { ...params.subDivisions };
    if (nextSubDivisions[cleanOld] !== undefined) {
      nextSubDivisions[cleanNew] = nextSubDivisions[cleanOld];
      delete nextSubDivisions[cleanOld];
    }
    const nextDivStructure: Record<string, DivisionStructureConfig> = { ...params.divisionStructure };
    if (nextDivStructure[cleanOld] !== undefined) {
      nextDivStructure[cleanNew] = nextDivStructure[cleanOld];
      delete nextDivStructure[cleanOld];
    }
    const nextSubDivStructures: Record<string, DivisionStructureConfig> = {};
    Object.entries(params.subDivisionStructures || {}).forEach(([k, v]) => {
      const [dPart, sPart] = k.split('::');
      if (eq(dPart, cleanOld) && sPart !== undefined) {
        nextSubDivStructures[makeSubDivisionKey(cleanNew, sPart)] = v;
      } else {
        nextSubDivStructures[k] = v;
      }
    });
    const nextUsers = params.users.map((u) => (eq(u.department, cleanOld) ? { ...u, department: cleanNew } : u));
    const nextExpenses = params.expenses.map((e) => (eq(e.division, cleanOld) ? { ...e, division: cleanNew } : e));
    const nextRules = params.divisionApprovalRules.map((r) =>
      eq(r.division, cleanOld) ? { ...r, division: cleanNew } : r
    );
    return {
      ...baseReturn,
      ok: true,
      departments: nextDepartments,
      subDivisions: nextSubDivisions,
      divisionStructure: nextDivStructure,
      subDivisionStructures: nextSubDivStructures,
      users: nextUsers,
      expenses: nextExpenses,
      divisionApprovalRules: nextRules
    };
  }

  if (entityType === 'subDivision') {
    const existingList = params.subDivisions[division] || [];
    if (existingList.some((s) => !eq(s, cleanOld) && eq(s, cleanNew))) {
      return { ...baseReturn, ok: false, error: `Sub-divisi "${cleanNew}" sudah ada pada ${division}.` };
    }
    const nextSubDivisions = {
      ...params.subDivisions,
      [division]: existingList.map((s) => (eq(s, cleanOld) ? cleanNew : s))
    };
    const oldKey = makeSubDivisionKey(division, cleanOld);
    const newKey = makeSubDivisionKey(division, cleanNew);
    const nextSubDivStructures = { ...params.subDivisionStructures };
    if (nextSubDivStructures[oldKey] !== undefined) {
      nextSubDivStructures[newKey] = nextSubDivStructures[oldKey];
      delete nextSubDivStructures[oldKey];
    }
    const nextUsers = params.users.map((u) =>
      eq(u.department, division) && eq(u.subDivision, cleanOld) ? { ...u, subDivision: cleanNew } : u
    );
    const nextExpenses = params.expenses.map((e) =>
      eq(e.division, division) && eq(e.subDivision, cleanOld) ? { ...e, subDivision: cleanNew } : e
    );
    const nextRules = params.divisionApprovalRules.map((r) =>
      eq(r.division, division) && eq(r.subDivision, cleanOld) ? { ...r, subDivision: cleanNew } : r
    );
    return {
      ...baseReturn,
      ok: true,
      subDivisions: nextSubDivisions,
      subDivisionStructures: nextSubDivStructures,
      users: nextUsers,
      expenses: nextExpenses,
      divisionApprovalRules: nextRules
    };
  }

  if (entityType === 'regional') {
    if (params.regionals.some((r) => !eq(r, cleanOld) && eq(r, cleanNew))) {
      return { ...baseReturn, ok: false, error: `Regional "${cleanNew}" sudah ada.` };
    }
    return {
      ...baseReturn,
      ok: true,
      regionals: params.regionals.map((r) => (eq(r, cleanOld) ? cleanNew : r)),
      expenses: params.expenses.map((e) => (eq(e.regional, cleanOld) ? { ...e, regional: cleanNew } : e))
    };
  }

  if (params.bankOptions.some((b) => !eq(b, cleanOld) && eq(b, cleanNew))) {
    return { ...baseReturn, ok: false, error: `Bank "${cleanNew}" sudah ada.` };
  }
  return {
    ...baseReturn,
    ok: true,
    bankOptions: params.bankOptions.map((b) => (eq(b, cleanOld) ? cleanNew : b)),
    expenses: params.expenses.map((e) => (eq(e.bank, cleanOld) ? { ...e, bank: cleanNew } : e))
  };
}
