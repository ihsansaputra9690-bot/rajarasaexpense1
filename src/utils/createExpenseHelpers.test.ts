import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMobileMetadataSummary,
  getCreateExpenseErrorTargets,
  getCreateExpenseMissingCounts,
  getSectionStatusLabel
} from './createExpenseHelpers';

test('formatMobileMetadataSummary formats all six fields into one clean line and skips empty values', () => {
  const full = formatMobileMetadataSummary({
    requester: 'Iksan Saputra',
    division: 'Finance & Accounting',
    subDivision: 'Account Payable',
    regional: 'Pusat',
    date: '2026-12-20',
    time: '16:29'
  });
  assert.equal(full, 'Iksan Saputra · Finance & Accounting · Account Payable · Pusat · 20 Des 2026 16.29');

  const noSub = formatMobileMetadataSummary({
    requester: 'Iksan Saputra',
    division: 'CREM',
    subDivision: '',
    regional: 'Jakarta',
    date: '2026-01-05',
    time: '09:05:33'
  });
  assert.equal(noSub, 'Iksan Saputra · CREM · Jakarta · 05 Jan 2026 09.05');
});

test('getCreateExpenseMissingCounts counts required fields accurately across metadata, info, items, and disbursement', () => {
  const countsEmpty = getCreateExpenseMissingCounts({
    requester: '',
    division: 'Finance & Accounting',
    regional: '',
    date: '2026-12-20',
    time: '16:29',
    title: '',
    unitType: 'Pembayaran Supplier',
    isSup: true,
    supplierName: '',
    isCbdPayment: true,
    supplierCbdEstimatedDeliveryDate: '',
    canUsePercentagePayment: false,
    supplierPaymentMode: 'full',
    supplierPaymentPercentage: 100,
    isSnack: false,
    snackTotal: 0,
    items: [{ desc: '', price: 0 }],
    isPerdin: false
  });

  assert.deepEqual(countsEmpty, {
    metadata: 2,
    info: 3,
    items: 1,
    disbursement: 0
  });
  assert.equal(getSectionStatusLabel(countsEmpty.info), '3 wajib belum diisi');
  assert.equal(getSectionStatusLabel(countsEmpty.disbursement), 'Lengkap');

  const countsComplete = getCreateExpenseMissingCounts({
    requester: 'Iksan Saputra',
    division: 'Finance & Accounting',
    regional: 'Pusat',
    date: '2026-12-20',
    time: '16:29',
    title: 'Pembelian bahan',
    unitType: 'Pengajuan Dana',
    isSup: false,
    supplierName: '',
    isCbdPayment: false,
    supplierCbdEstimatedDeliveryDate: '',
    canUsePercentagePayment: false,
    supplierPaymentMode: 'full',
    supplierPaymentPercentage: 100,
    isSnack: false,
    snackTotal: 0,
    items: [{ desc: 'Tepung', price: 50000 }],
    isPerdin: false
  });

  assert.deepEqual(countsComplete, {
    metadata: 0,
    info: 0,
    items: 0,
    disbursement: 0
  });
  assert.equal(getSectionStatusLabel(countsComplete.items), 'Lengkap');
});

test('getCreateExpenseErrorTargets opens metadata sheet and failing accordions cleanly', () => {
  const withMeta = getCreateExpenseErrorTargets({
    title: 'Judul pengajuan wajib diisi.',
    date: 'Tanggal wajib diisi.',
    items: 'Isi minimal 1 item.'
  });
  assert.equal(withMeta.openMetaSheet, true);
  assert.equal(withMeta.metaErrorCount, 1);
  assert.equal(withMeta.openSections.info, true);
  assert.equal(withMeta.openSections.items, true);
  assert.equal(withMeta.openSections.disbursement, false);
  assert.equal(withMeta.firstErrorKey, 'date');

  const itemsOnly = getCreateExpenseErrorTargets({
    items: 'Isi minimal 1 item.'
  });
  assert.equal(itemsOnly.openMetaSheet, false);
  assert.equal(itemsOnly.metaErrorCount, 0);
  assert.equal(itemsOnly.openSections.info, false);
  assert.equal(itemsOnly.openSections.items, true);
  assert.equal(itemsOnly.firstErrorKey, 'items');
});
