import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  DEFAULT_DIVISION_VISIBILITY,
  DEFAULT_FINANCE_SLA_SETTINGS,
  type ApprovalMatrixLayer,
  type DivisionApprovalRule,
  type DivisionStructureConfig,
  type DivisionVisibilitySettings,
  type Expense,
  type FinanceSlaAnchorMode,
  type FinanceSlaDayMode,
  type FinanceSlaSettings,
  type UserAccount
} from '../types/expense';
import {
  alignDivisionRuleLayersToMatrix,
  buildApprovalChainForRequest,
  buildDefaultDivisionRuleLayers,
  buildTieredApprovalChain,
  ensureFourLayerApprovalMatrix,
  evaluateFinanceSla,
  formatDateID,
  formatIDR,
  getApproverSeniority,
  getApproverTier,
  getDefaultMinAmountForRuleRole,
  getDivisionRuleThresholdIssues,
  getDivisionStructure,
  getFinanceSlaDayModeLabel,
  isSameDivision,
  isSuperAdmin,
  makeSubDivisionKey,
  normalizeFinanceSlaSettings
} from '../utils/expenseLogic';
import {
  ApprovalChainChips,
  InlineDiscardDialog,
  RpInput,
  SettingsSaveBar,
  ToggleSwitch,
  type ChainChipItem
} from './UiPrimitives';
import {
  DataCard,
  MobileBottomSheet,
  ScrollableTabs,
  StickySaveBar
} from './MobilePrimitives';

type MatrixSubTab = 'matrix' | 'structure' | 'rules' | 'sla' | 'visibility';

function formatCompactRp(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n === 0) return 'Rp 0';
  if (n >= 1_000_000_000) {
  const val = n / 1_000_000_000;
  const str = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return `Rp ${str} M`;
  }
  if (n >= 1_000_000 && n % 100_000 === 0) {
  const val = n / 1_000_000;
  const str = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return `Rp ${str} jt`;
  }
  return formatIDR(n);
}

export interface MatrixPolicyViewProps {
  approvalMatrix: ApprovalMatrixLayer[];
  departments: string[];
  subDivisions: Record<string, string[]>;
  positions: string[];
  users: UserAccount[];
  divisionStructure: Record<string, DivisionStructureConfig>;
  subDivisionStructures: Record<string, DivisionStructureConfig>;
  divisionApprovalRules: DivisionApprovalRule[];
  divisionVisibility: DivisionVisibilitySettings;
  financeSlaSettings?: FinanceSlaSettings;
  activeUser?: UserAccount;
  idleTimeoutMinutes: number;
  onUpdateMatrixLimit: (idx: number, val: number, onRevert?: () => void) => void;
  onBatchUpdateMatrixLimits?: (nextMatrix: ApprovalMatrixLayer[], onComplete?: () => void) => void;
  onUpdateDivisionStructure: (dept: string, field: keyof DivisionStructureConfig, val: string) => void;
  onUpdateSubDivisionStructure: (subKey: string, field: keyof DivisionStructureConfig, val: string) => void;
  onSaveDivisionStructuresBatch?: (
  nextDivisionStructure: Record<string, DivisionStructureConfig>,
  nextSubDivisionStructures: Record<string, DivisionStructureConfig>,
  onComplete?: () => void
  ) => void;
  onAddDivisionRule: (division: string, subDivision?: string) => void;
  onRemoveDivisionRule: (rIdx: number) => void;
  onAddLayerToDivisionRule: (rIdx: number) => void;
  onRemoveLayerFromDivisionRule: (rIdx: number, lIdx: number) => void;
  onUpdateDivisionRuleLayer: (
  rIdx: number,
  lIdx: number,
  field: 'role' | 'assignedUserId' | 'minAmount',
  val: string | number,
  onRevert?: () => void
  ) => void;
  onSaveDivisionApprovalRulesBatch?: (nextRules: DivisionApprovalRule[], onComplete?: () => void) => void;
  onUpdateDivisionVisibility: (next: DivisionVisibilitySettings) => void;
  onUpdateFinanceSlaSettings?: (next: FinanceSlaSettings) => void;
  onChangeIdleTimeout: (mins: number) => void;
  onSaveVisibilityAndSecurity?: (
  nextVis: DivisionVisibilitySettings,
  nextIdleMins: number,
  onComplete?: () => void
  ) => void;
  onShowToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const MatrixPolicyView: React.FC<MatrixPolicyViewProps> = ({
  approvalMatrix,
  departments,
  subDivisions,
  positions,
  users,
  divisionStructure,
  subDivisionStructures,
  divisionApprovalRules,
  divisionVisibility,
  financeSlaSettings = DEFAULT_FINANCE_SLA_SETTINGS,
  activeUser,
  idleTimeoutMinutes,
  onUpdateMatrixLimit,
  onBatchUpdateMatrixLimits,
  onUpdateDivisionStructure,
  onUpdateSubDivisionStructure,
  onSaveDivisionStructuresBatch,
  onAddDivisionRule,
  onRemoveDivisionRule,
  onAddLayerToDivisionRule,
  onRemoveLayerFromDivisionRule,
  onUpdateDivisionRuleLayer,
  onSaveDivisionApprovalRulesBatch,
  onUpdateDivisionVisibility,
  onUpdateFinanceSlaSettings,
  onChangeIdleTimeout,
  onSaveVisibilityAndSecurity,
  onShowToast
}) => {
  const [matrixSubTab, setMatrixSubTab] = useState<MatrixSubTab>('matrix');
  const [pendingTabSwitch, setPendingTabSwitch] = useState<MatrixSubTab | null>(null);
  const [pendingDiscardOpen, setPendingDiscardOpen] = useState(false);
  const [mobileStructPickerOpen, setMobileStructPickerOpen] = useState(false);
  const [mobileRuleFilterOpen, setMobileRuleFilterOpen] = useState(false);

  /* -------- PAGE 5: MATRIKS LIMIT 4 LAYER (BATCH DRAFT) -------- */
  const normalizedMatrix = useMemo(() => ensureFourLayerApprovalMatrix(approvalMatrix), [approvalMatrix]);
  const [matrixDraftAmounts, setMatrixDraftAmounts] = useState<number[]>(() =>
  normalizedMatrix.map((m) => Number(m.maxAmount) || 0)
  );
  useEffect(() => {
  setMatrixDraftAmounts(normalizedMatrix.map((m) => Number(m.maxAmount) || 0));
  }, [normalizedMatrix]);

  const draftL1 = matrixDraftAmounts[0] ?? normalizedMatrix[0]?.maxAmount ?? 25_000_000;
  const draftL2 = matrixDraftAmounts[1] ?? normalizedMatrix[1]?.maxAmount ?? 25_000_000;
  const draftL3 = matrixDraftAmounts[2] ?? normalizedMatrix[2]?.maxAmount ?? 100_000_000;

  const matrixOrderInvalid = draftL1 > draftL2 || draftL2 > draftL3;
  const matrixDirtyIndices = useMemo(() => {
  const indices: number[] = [];
  for (let i = 0; i < 3; i++) {
  if ((matrixDraftAmounts[i] ?? 0) !== (Number(normalizedMatrix[i]?.maxAmount) || 0)) {
  indices.push(i);
      }
    }
  return indices;
  }, [matrixDraftAmounts, normalizedMatrix]);
  const isMatrixDirty = matrixDirtyIndices.length > 0;

  const resetMatrixDraft = () => {
  setMatrixDraftAmounts(normalizedMatrix.map((m) => Number(m.maxAmount) || 0));
  };

  const handleSaveMatrix = () => {
  if (matrixOrderInvalid) {
  onShowToast?.('Batas nominal harus berurutan (Layer 1 ≤ Layer 2 ≤ Layer 3).', 'error');
  return;
    }
  if (!isMatrixDirty) return;
  if (onBatchUpdateMatrixLimits) {
  const nextMatrix = normalizedMatrix.map((m, idx) =>
  idx < 3 ? { ...m, maxAmount: matrixDraftAmounts[idx] ?? m.maxAmount, _migrated25m: true } : m
      );
  onBatchUpdateMatrixLimits(ensureFourLayerApprovalMatrix(nextMatrix), () => {});
    } else {
  const firstDirty = matrixDirtyIndices[0];
  if (firstDirty !== undefined) {
  onUpdateMatrixLimit(firstDirty, matrixDraftAmounts[firstDirty]);
      }
    }
  };

  /* -------- PAGE 6: STRUKTUR DIVISI & SUB-DIVISI (BATCH DRAFT) -------- */
  const [selectedStructDept, setSelectedStructDept] = useState(departments[0] || '');
  const [showAllStructDepts, setShowAllStructDepts] = useState(false);
  const [divStructDraft, setDivStructDraft] = useState<Record<string, DivisionStructureConfig>>(() => ({ ...divisionStructure }));
  const [subStructDraft, setSubStructDraft] = useState<Record<string, DivisionStructureConfig>>(() => ({ ...subDivisionStructures }));

  useEffect(() => {
  setDivStructDraft({ ...divisionStructure });
  }, [divisionStructure]);

  useEffect(() => {
  setSubStructDraft({ ...subDivisionStructures });
  }, [subDivisionStructures]);

  const activeStructDept = departments.includes(selectedStructDept) ? selectedStructDept : departments[0] || '';
  const visibleStructDepts = showAllStructDepts
    ? departments
    : activeStructDept
      ? [activeStructDept]
      : [];
  const totalSubDivCount = Object.values(subDivisions).reduce((acc, list) => acc + (list?.length || 0), 0);

  const isStructDirty = useMemo(() => {
  return (
  JSON.stringify(divStructDraft) !== JSON.stringify(divisionStructure) ||
  JSON.stringify(subStructDraft) !== JSON.stringify(subDivisionStructures)
    );
  }, [divStructDraft, divisionStructure, subStructDraft, subDivisionStructures]);

  const resetStructDraft = () => {
  setDivStructDraft({ ...divisionStructure });
  setSubStructDraft({ ...subDivisionStructures });
  };

  const patchDivStruct = (dept: string, field: keyof DivisionStructureConfig, val: string) => {
  setDivStructDraft((prev) => ({
      ...prev,
      [dept]: { ...(prev[dept] || divisionStructure[dept] || {}), [field]: val }
    }));
  };

  const patchSubStruct = (subKey: string, field: keyof DivisionStructureConfig, val: string) => {
  setSubStructDraft((prev) => ({
      ...prev,
      [subKey]: { ...(prev[subKey] || subDivisionStructures[subKey] || {}), [field]: val }
    }));
  };

  const handleSaveStructures = () => {
  if (!isStructDirty) return;
  if (onSaveDivisionStructuresBatch) {
  onSaveDivisionStructuresBatch(divStructDraft, subStructDraft, () => {});
    } else {
      // Fallback single update
  for (const dept of Object.keys(divStructDraft)) {
  const prevCfg = divisionStructure[dept] || {};
  const nextCfg = divStructDraft[dept] || {};
  for (const k of ['spv', 'manager', 'gm', 'substitute', 'onNoDistinct'] as (keyof DivisionStructureConfig)[]) {
  if (nextCfg[k] !== prevCfg[k] && typeof nextCfg[k] === 'string') {
  onUpdateDivisionStructure(dept, k, nextCfg[k] as string);
  return;
          }
        }
      }
  for (const subKey of Object.keys(subStructDraft)) {
  const prevCfg = subDivisionStructures[subKey] || {};
  const nextCfg = subStructDraft[subKey] || {};
  for (const k of ['spv', 'manager', 'gm', 'spvUserId', 'managerUserId'] as (keyof DivisionStructureConfig)[]) {
  if (nextCfg[k] !== prevCfg[k] && typeof nextCfg[k] === 'string') {
  onUpdateSubDivisionStructure(subKey, k, nextCfg[k] as string);
  return;
          }
        }
      }
    }
  };

  const gmUsers = useMemo(() => users.filter((u) => getApproverTier(u) === 2), [users]);
  const tier1Users = useMemo(() => users.filter((u) => getApproverTier(u) === 1), [users]);
  const spvUsers = useMemo(() => tier1Users.filter((u) => getApproverSeniority(u) === 1), [tier1Users]);
  const mgrUsers = useMemo(() => tier1Users.filter((u) => getApproverSeniority(u) === 2), [tier1Users]);
  const approverCandidates = useMemo(
    () =>
  users.filter((u) => {
  const p = (u.position || '').toLowerCase();
  return !p.includes('staff') && !p.includes('operator');
      }),
    [users]
  );

  const previewDivisionChipItems = (dept: string, amount: number, subDiv: string = ''): ChainChipItem[] => {
  const l1Max = Number(normalizedMatrix[0]?.maxAmount) || 25_000_000;
  const l2Max = Number(normalizedMatrix[1]?.maxAmount) || 25_000_000;
  const l3Max = Number(normalizedMatrix[2]?.maxAmount) || 100_000_000;
  const l2Min = Number(normalizedMatrix[1]?.minAmount ?? 0);

  const sample =
  users.find(
        (u) =>
  isSameDivision(u.department, dept) &&
          (!subDiv || isSameDivision(u.subDivision, subDiv)) &&
  getApproverTier(u) === 0 &&
  u.directSupervisorId
      ) ||
      ({ id: '_preview', name: 'Staff', position: 'Staff', department: dept, subDivision: subDiv } as UserAccount);

  const line: UserAccount[] = [];
  const seen = new Set([sample.id]);
  let cur: UserAccount | undefined = sample;
  while (cur && cur.directSupervisorId && !seen.has(cur.directSupervisorId)) {
  seen.add(cur.directSupervisorId);
  const sup = users.find((u) => u.id === cur!.directSupervisorId);
  if (!sup) break;
  line.push(sup);
  cur = sup;
    }
  const chain = buildTieredApprovalChain({
  line,
  subjectUser: sample,
  subjectRank: 0,
  division: dept,
  subDivision: subDiv,
  needsGM: l2Min === 0 || amount > l1Max,
  needsDirector: amount > l2Max,
  needsMainDirector: amount > l3Max,
  l1Max,
  l2Max,
  l3Max,
  users,
  divisionStructure: divStructDraft,
  subDivisionStructures: subStructDraft
    });

  return chain.map((c) => {
  const roleShort =
  c.role === 'General Manager'
          ? 'GM'
          : c.role === 'Supervisor'
            ? 'SPV'
            : c.role;
  const missingMgr = !c.assignedUserName && (c.role || '').toLowerCase().includes('manager');
  if (missingMgr) {
  return {
  label: `${c.role} belum terdeteksi`,
  subLabel: 'Perlu dipilih',
  variant: 'warning'
        };
      }
  if (!c.assignedUserName) {
  return {
  label: c.role,
  variant: 'warning'
        };
      }
  return {
  label: c.assignedUserName,
  subLabel: roleShort,
  variant: c.role === 'General Manager' ? 'gm' : 'default'
      };
    });
  };

  const previewCheckpoints = useMemo(() => {
    const l2Max = Number(normalizedMatrix[1]?.maxAmount) || 25_000_000;
    const l3Max = Number(normalizedMatrix[2]?.maxAmount) || 100_000_000;
    const lowAmt = Math.min(5_000_000, Math.max(100_000, Math.floor(l2Max / 5)));
    const midAmt =
      l2Max === 25_000_000 && l3Max === 100_000_000
        ? 50_000_000
        : l2Max < l3Max
          ? Math.min(l3Max, Math.max(l2Max + 1_000_000, Math.round((l2Max + l3Max) / 2 / 5_000_000) * 5_000_000))
          : l2Max + 5_000_000;
    const highAmt = l3Max + 20_000_000;
    return Array.from(new Set([lowAmt, l2Max, midAmt, highAmt])).sort((a, b) => a - b);
  }, [normalizedMatrix]);

  const previewRuleChipItems = (rule: DivisionApprovalRule, amount: number): ChainChipItem[] => {
    const sampleUser: UserAccount = {
      id: '_preview_rule_staff',
      name: '_preview_rule_staff',
      email: '',
      pin: '',
      position: 'Staff',
      department: rule.division,
      subDivision: rule.subDivision || '',
      role: 'staff',
      allowedUnits: [],
      allowedNavMenus: [],
      allowedPolicyMenus: []
    };
    const chain = buildApprovalChainForRequest({
      unitType: 'Pengajuan Dana',
      netAmount: amount,
      isUrgent: false,
      pphRate: 0,
      isOverLimit: false,
      division: rule.division,
      subDivision: rule.subDivision || '',
      isTaxBorneByCompany: false,
      requesterName: sampleUser.name,
      users,
      activeUser: sampleUser,
      approvalMatrix: normalizedMatrix,
      divisionApprovalRules: [rule],
      divisionStructure: divStructDraft,
      subDivisionStructures: subStructDraft
    });
    return chain.map((c) => {
      const roleShort =
        c.role === 'General Manager'
          ? 'GM'
          : c.role === 'Supervisor'
            ? 'SPV'
            : c.role;
      if (!c.assignedUserName) {
        return { label: c.role, variant: 'warning' };
      }
      return {
        label: c.assignedUserName,
        subLabel: roleShort,
        variant: c.role === 'General Manager' ? 'gm' : 'default'
      };
    });
  };

  /* -------- PAGE 7: ATURAN APPROVAL KHUSUS (BATCH DRAFT + COLLAPSIBLE) -------- */
  const [rulesDraft, setRulesDraft] = useState<DivisionApprovalRule[]>(() =>
  divisionApprovalRules.map((r) => ({ ...r, layers: r.layers.map((ly) => ({ ...ly })) }))
  );
  useEffect(() => {
  setRulesDraft(divisionApprovalRules.map((r) => ({ ...r, layers: r.layers.map((ly) => ({ ...ly })) })));
  }, [divisionApprovalRules]);

  const [ruleFilterDept, setRuleFilterDept] = useState('ALL');
  const [expandedRuleKey, setExpandedRuleKey] = useState<string>(() => {
  const first = divisionApprovalRules[0];
  return first ? `${first.division}::${first.subDivision || ''}::0` : '';
  });
  const [openRuleMenuKey, setOpenRuleMenuKey] = useState<string | null>(null);
  const [addRuleModalOpen, setAddRuleModalOpen] = useState(false);
  const [newRuleDiv, setNewRuleDiv] = useState(departments[0] || '');
  const [newRuleSubDiv, setNewRuleSubDiv] = useState('');

  const isRulesDirty = useMemo(
    () => JSON.stringify(rulesDraft) !== JSON.stringify(divisionApprovalRules),
    [rulesDraft, divisionApprovalRules]
  );

  const rulesOrderInvalid = useMemo(() => {
  return rulesDraft.some((r) =>
  r.layers.some((ly, idx) => idx > 0 && Number(ly.minAmount || 0) < Number(r.layers[idx - 1]?.minAmount || 0))
    );
  }, [rulesDraft]);

  const filteredRuleEntries = useMemo(
    () =>
  rulesDraft
        .map((rule, rIdx) => ({ rule, rIdx, key: `${rule.division}::${rule.subDivision || ''}::${rIdx}` }))
        .filter(({ rule }) => ruleFilterDept === 'ALL' || isSameDivision(rule.division, ruleFilterDept)),
    [rulesDraft, ruleFilterDept]
  );

  useEffect(() => {
  if (filteredRuleEntries.length > 0 && !filteredRuleEntries.some((e) => e.key === expandedRuleKey)) {
  setExpandedRuleKey(filteredRuleEntries[0].key);
    }
  }, [filteredRuleEntries, expandedRuleKey]);

  const resetRulesDraft = () => {
  setRulesDraft(divisionApprovalRules.map((r) => ({ ...r, layers: r.layers.map((ly) => ({ ...ly })) })));
  };

  const handleCreateRuleInModal = () => {
  const div = newRuleDiv || departments[0] || '';
  if (!div) return;
  const cleanSub = newRuleSubDiv.trim();
  const dup = rulesDraft.some(
      (r) =>
  isSameDivision(r.division, div) &&
  isSameDivision(r.subDivision || '', cleanSub) &&
  Boolean((r.subDivision || '').trim()) === Boolean(cleanSub)
    );
  if (dup) {
  onShowToast?.(`Aturan khusus untuk ${div}${cleanSub ? ` · ${cleanSub}` : ''} sudah ada.`, 'warning');
  return;
    }
  if (!onSaveDivisionApprovalRulesBatch) {
  onAddDivisionRule(div, cleanSub || undefined);
  setAddRuleModalOpen(false);
  return;
    }
  const nextRule: DivisionApprovalRule = {
    division: div,
    ...(cleanSub ? { subDivision: cleanSub } : {}),
    layers: buildDefaultDivisionRuleLayers(normalizedMatrix),
    _migratedTierLimits: true
  };
  const nextIdx = rulesDraft.length;
  setRulesDraft((prev) => [...prev, nextRule]);
  setExpandedRuleKey(`${div}::${cleanSub}::${nextIdx}`);
  setRuleFilterDept('ALL');
  setAddRuleModalOpen(false);
  };

  const handleAlignRuleToMatrix = (rIdx: number) => {
    setRulesDraft((prev) =>
      prev.map((r, i) => (i === rIdx ? alignDivisionRuleLayersToMatrix(r, normalizedMatrix) : r))
    );
  };

  const handleAlignAllRulesToMatrix = () => {
    setRulesDraft((prev) => prev.map((r) => alignDivisionRuleLayersToMatrix(r, normalizedMatrix)));
  };

  const mismatchedRulesCount = useMemo(
    () => rulesDraft.filter((r) => getDivisionRuleThresholdIssues(r, normalizedMatrix).length > 0).length,
    [rulesDraft, normalizedMatrix]
  );

  const handleSaveRules = () => {
  if (rulesOrderInvalid) {
  onShowToast?.('Minimal nominal tiap layer pada aturan khusus tidak boleh lebih kecil dari layer sebelumnya.', 'error');
  return;
    }
  if (!isRulesDirty) return;
  if (onSaveDivisionApprovalRulesBatch) {
  const stamped = rulesDraft.map((r) => ({ ...r, _migratedTierLimits: true }));
  onSaveDivisionApprovalRulesBatch(stamped, () => {});
    } else {
      // Fallback noop notice
  onShowToast?.('Gunakan tombol aksi per aturan untuk menyimpan.', 'info');
    }
  };

  /* -------- PAGE 8: SOP SLA FINANCE -------- */
  const savedSla = useMemo(() => normalizeFinanceSlaSettings(financeSlaSettings), [financeSlaSettings]);
  const [slaDraft, setSlaDraft] = useState<FinanceSlaSettings>(savedSla);
  const [resetSlaConfirmOpen, setResetSlaConfirmOpen] = useState(false);

  useEffect(() => {
  setSlaDraft(savedSla);
  }, [savedSla]);

  const canEditSla = activeUser ? isSuperAdmin(activeUser) : true;
  const isSlaDirty =
  slaDraft.anchorMode !== savedSla.anchorMode ||
  slaDraft.cutoffTime !== savedSla.cutoffTime ||
  slaDraft.normalDays !== savedSla.normalDays ||
  slaDraft.afterCutoffDays !== savedSla.afterCutoffDays ||
  slaDraft.dayMode !== savedSla.dayMode ||
  slaDraft.pauseOnHold !== savedSla.pauseOnHold;

  /* -------- PAGE 9: VISIBILITAS & KEAMANAN (BATCH DRAFT) -------- */
  const savedVis = useMemo(
    () => ({
      ...DEFAULT_DIVISION_VISIBILITY,
      ...divisionVisibility
    }),
    [divisionVisibility]
  );
  const [visDraft, setVisDraft] = useState<DivisionVisibilitySettings>(savedVis);
  const [idleDraft, setIdleDraft] = useState<number>(idleTimeoutMinutes);

  useEffect(() => {
  setVisDraft(savedVis);
  }, [savedVis]);

  useEffect(() => {
  setIdleDraft(idleTimeoutMinutes);
  }, [idleTimeoutMinutes]);

  const isVisDirty =
  visDraft.isolateNonFinanceDivisions !== savedVis.isolateNonFinanceDivisions ||
  visDraft.allowAssignedApproverCrossDivision !== savedVis.allowAssignedApproverCrossDivision ||
  visDraft.exemptSuperAdmin !== savedVis.exemptSuperAdmin ||
  idleDraft !== idleTimeoutMinutes;

  const resetVisDraft = () => {
  setVisDraft(savedVis);
  setIdleDraft(idleTimeoutMinutes);
  };

  const handleSaveVisibilityAndSecurity = () => {
  if (!isVisDirty) return;
  if (onSaveVisibilityAndSecurity) {
  onSaveVisibilityAndSecurity(visDraft, idleDraft, () => {});
    } else {
  if (
  visDraft.isolateNonFinanceDivisions !== savedVis.isolateNonFinanceDivisions ||
  visDraft.allowAssignedApproverCrossDivision !== savedVis.allowAssignedApproverCrossDivision ||
  visDraft.exemptSuperAdmin !== savedVis.exemptSuperAdmin
      ) {
  onUpdateDivisionVisibility(visDraft);
      } else if (idleDraft !== idleTimeoutMinutes) {
  onChangeIdleTimeout(idleDraft);
      }
    }
  };

  /* -------- SUB-TAB SWITCHING GUARD -------- */
  const currentTabDirty =
    (matrixSubTab === 'matrix' && isMatrixDirty) ||
    (matrixSubTab === 'structure' && isStructDirty) ||
    (matrixSubTab === 'rules' && isRulesDirty) ||
    (matrixSubTab === 'sla' && isSlaDirty) ||
    (matrixSubTab === 'visibility' && isVisDirty);

  useEffect(() => {
    if (!currentTabDirty || typeof window === 'undefined') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [currentTabDirty]);

  const discardCurrentTabDraft = () => {
  if (matrixSubTab === 'matrix') resetMatrixDraft();
  else if (matrixSubTab === 'structure') resetStructDraft();
  else if (matrixSubTab === 'rules') resetRulesDraft();
  else if (matrixSubTab === 'sla') setSlaDraft(savedSla);
  else if (matrixSubTab === 'visibility') resetVisDraft();
  };

  const handleSwitchSubTab = (target: MatrixSubTab) => {
  if (target === matrixSubTab) return;
  if (currentTabDirty) {
  setPendingTabSwitch(target);
  return;
    }
  setMatrixSubTab(target);
  };

  const matrixTabs: { id: MatrixSubTab; label: string; countText?: string | number }[] = [
    { id: 'matrix', label: 'Matriks Limit 4 Layer', countText: normalizedMatrix.length },
    {
  id: 'structure',
  label: 'Struktur Divisi & Sub-Divisi',
  countText: totalSubDivCount > 0 ? `${departments.length}·${totalSubDivCount}` : departments.length
    },
    { id: 'rules', label: 'Aturan Approval Khusus', countText: rulesDraft.length },
    { id: 'sla', label: 'SOP SLA Finance', countText: `H+${savedSla.normalDays}/H+${savedSla.afterCutoffDays}` },
    { id: 'visibility', label: 'Visibilitas & Keamanan' }
  ];

  const slaScenarios = useMemo(() => {
  const mkSample = (id: string, date: string, time: string, extra?: Partial<Expense>): Expense => ({
  id,
  formNumber: id,
  type: 'Pengajuan Dana',
  date,
  time,
  requester: 'Simulasi',
  division: 'Outlet / Restoran',
  title: 'Simulasi SLA',
  isUrgent: false,
  isTaxBorneByCompany: false,
  status: 'Siap Dicairkan',
  disburseMethod: 'Transfer',
  hasPpn: false,
  pphRate: 0,
  pphLabel: '-',
  items: [{ desc: 'Item', coa: '6101', qty: 1, price: 1_000_000 }],
  approvalChain: [],
  fullApprovedDate: date,
  fullApprovedTime: time,
      ...extra
    });
  return [
      {
  title: 'Masuk sebelum cut-off',
  sub: `Senin 14 Des, 10:00 WIB`,
  ev: evaluateFinanceSla(mkSample('SIM-1', '2026-12-14', '10:00'), slaDraft, '2026-12-14')
      },
      {
  title: 'Masuk setelah cut-off',
  sub: `Senin 14 Des, 15:30 WIB`,
  ev: evaluateFinanceSla(mkSample('SIM-2', '2026-12-14', '15:30'), slaDraft, '2026-12-14')
      },
      {
  title: 'Jumat sore, lewat Minggu',
  sub: `Jumat 18 Des, 15:30 WIB`,
  ev: evaluateFinanceSla(mkSample('SIM-3', '2026-12-18', '15:30'), slaDraft, '2026-12-18')
      },
      {
  title: 'Terkena Hold Finance 2 hari kerja',
  sub: 'Jeda 15–17 Des',
  ev: evaluateFinanceSla(
  mkSample('SIM-4', '2026-12-14', '10:00', {
  holdIntervals: [{ startDate: '2026-12-15', endDate: '2026-12-17' }]
          }),
  slaDraft,
          '2026-12-17'
        )
      }
    ];
  }, [slaDraft]);

  const hiddenRuleCount = Math.max(
  0,
  filteredRuleEntries.filter((e) => e.key !== expandedRuleKey).length - (filteredRuleEntries.length > 2 ? 1 : 0)
  );

  return (
    <div className={`space-y-4 sm:space-y-5 ${currentTabDirty ? 'pb-28 sm:pb-0' : ''}`}>
      {/* Sub-Tab Bar (Mobile ScrollableTabs) */}
      <div className="sm:hidden -mx-1 px-1">
        <ScrollableTabs<MatrixSubTab>
          ariaLabel="Sub-menu Kebijakan & Matriks"
          activeId={matrixSubTab}
          onChange={handleSwitchSubTab}
          tabs={matrixTabs.map((t) => ({
            id: t.id,
            label: t.label,
            badge: t.countText
          }))}
        />
      </div>

      {/* Sub-Tab Bar (Desktop) */}
      <div
  role="tablist"
  aria-label="Sub-menu Kebijakan & Matriks"
  className="hidden sm:flex bg-surface rounded-[var(--radius-card)] border border-line px-4 items-center gap-1 overflow-x-auto"
      >
        {matrixTabs.map((t) => {
  const active = matrixSubTab === t.id;
  return (
            <button
  key={t.id}
  type="button"
  role="tab"
  aria-selected={active}
  onClick={() => handleSwitchSubTab(t.id)}
  className={`relative inline-flex items-center gap-1.5 px-3 py-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 cursor-pointer ${
 active
 ? 'border-brand text-brand-text'
 : 'border-transparent text-ink-muted hover:text-ink hover:border-line-strong'
 }`}
            >
              <span>{t.label}</span>
              {t.countText !== undefined && (
                <span className={`text-xs font-medium tabular-nums ${active ? 'text-brand-text' : 'text-ink-muted'}`}>
                  {t.countText}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= PAGE 5: MATRIKS LIMIT 4 LAYER ================= */}
      {matrixSubTab === 'matrix' && (
        <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div>
            <h3 className="text-base font-bold text-ink">Matriks limit &amp; 4 layer otorisasi</h3>
            <p className="text-xs text-ink-muted mt-0.5">
  Menentukan siapa yang wajib menyetujui, berdasarkan nominal pengajuan.
            </p>
          </div>

          {/* Info Banner (Summarized on mobile, exact original on desktop) */}
          <div className="sm:hidden px-3.5 py-2.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs font-medium text-warning-text flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Tanpa PPh, Urgent, atau Over-Limit SOP otomatis naik ke Layer 3 (Direktur).</span>
          </div>
          <div className="hidden sm:block px-4 py-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs font-medium text-warning-text">
  Pengajuan tanpa potongan PPh (ditanggung perusahaan), Urgent, atau Over-Limit SOP otomatis naik minimal sampai Layer 3 (Direktur).
          </div>

          {/* Live 3-Segment Threshold Bar */}
          <div className="rounded-[var(--radius-control)] overflow-hidden grid grid-cols-1 md:grid-cols-3 text-xs border border-info-border">
            <div className="px-4 py-3 bg-info-bg text-info-text">
              <div className="font-bold">2 layer</div>
              <div className="text-xs opacity-90 mt-0.5 tabular-nums">
                Rp 0 – {formatCompactRp(draftL1)} · SPV/Manager → GM
              </div>
            </div>
            <div className="px-4 py-3 bg-info/85 text-white">
              <div className="font-bold">3 layer</div>
              <div className="text-xs text-white/90 mt-0.5 tabular-nums">
                &gt; {formatCompactRp(draftL2)} – {formatCompactRp(draftL3)} · + Direktur
              </div>
            </div>
            <div className="px-4 py-3 bg-info text-white">
              <div className="font-bold">4 layer</div>
              <div className="text-xs text-white/90 mt-0.5 tabular-nums">
                &gt; {formatCompactRp(draftL3)} · + Direktur Utama
              </div>
            </div>
          </div>

          {matrixOrderInvalid && (
            <div className="px-4 py-2.5 rounded-[var(--radius-control)] bg-danger-bg border border-danger-border text-xs font-semibold text-danger-text flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Batas nominal Layer 1 ≤ Layer 2 ≤ Layer 3 harus berurutan menaik.</span>
            </div>
          )}

          {/* Mobile: 4 Layer Cards */}
          <div className="sm:hidden space-y-3">
            {normalizedMatrix.map((m, idx) => {
              const savedVal = Number(m.maxAmount) || 0;
              const val = matrixDraftAmounts[idx] ?? savedVal;
              const dirty = idx < 3 && val !== savedVal;
              const rowHasOrderError =
                (idx === 0 && draftL1 > draftL2) ||
                (idx === 1 && (draftL1 > draftL2 || draftL2 > draftL3)) ||
                (idx === 2 && draftL2 > draftL3);
              const orderErrorText =
                idx === 0 && draftL1 > draftL2
                  ? 'Batas Layer 1 tidak boleh lebih besar dari Layer 2.'
                  : idx === 1 && draftL1 > draftL2
                    ? 'Batas Layer 2 tidak boleh lebih kecil dari Layer 1.'
                    : idx === 1 && draftL2 > draftL3
                      ? 'Batas Layer 2 tidak boleh lebih besar dari Layer 3.'
                      : idx === 2 && draftL2 > draftL3
                        ? 'Batas Layer 3 tidak boleh lebih kecil dari Layer 2.'
                        : '';
              const displayRole =
                m.layer === 1 && m.role === 'Supervisor / Manager'
                  ? 'Supervisor (opsional) / Manager'
                  : m.role;
              const rangeNote =
                m.layer === 1
                  ? `Rp 0 – ${formatCompactRp(draftL1)} · SPV (bila ada) & Manager, lalu wajib lanjut ke General Manager`
                  : m.layer === 2
                    ? `Rp 0 – ${formatCompactRp(draftL2)} · General Manager (atau Direktur bila divisi tanpa SPV & GM)`
                    : m.layer === 3
                      ? `> ${formatCompactRp(draftL2)} – ${formatCompactRp(draftL3)} · dilanjutkan ke Direktur`
                      : `> ${formatCompactRp(draftL3)} · otorisasi final Direktur Utama`;

              return (
                <DataCard key={m.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-info-bg text-info-text text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {m.layer}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink-muted">Layer {m.layer}</div>
                        <div className="text-sm font-bold text-ink leading-snug">{displayRole}</div>
                      </div>
                    </div>
                    {dirty && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-bg border border-warning-border text-[11px] font-semibold text-warning-text shrink-0">
                        Diubah
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1.5">
                      Batas maksimal nominal
                    </label>
                    {idx < 3 ? (
                      <RpInput
                        value={val}
                        dirty={dirty}
                        error={rowHasOrderError}
                        mobileComfort
                        ariaLabel={`Batas maksimal nominal Layer ${m.layer}`}
                        className="w-full"
                        onChange={(nextVal) =>
                          setMatrixDraftAmounts((prev) => prev.map((v, i) => (i === idx ? nextVal : v)))
                        }
                      />
                    ) : (
                      <div className="min-h-[44px] px-3.5 rounded-[var(--radius-control)] border border-line bg-surface-muted text-sm font-semibold text-ink flex items-center">
                        Tanpa batas
                      </div>
                    )}
                    {orderErrorText && (
                      <p className="text-xs font-medium text-danger-text mt-1.5">{orderErrorText}</p>
                    )}
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed tabular-nums">
                    {rangeNote}
                  </p>
                </DataCard>
              );
            })}
          </div>

          {/* Desktop: 4 Layer Rows */}
          <div className="hidden sm:block divide-y divide-line">
            {normalizedMatrix.map((m, idx) => {
  const savedVal = Number(m.maxAmount) || 0;
  const val = matrixDraftAmounts[idx] ?? savedVal;
  const dirty = idx < 3 && val !== savedVal;
  const rowHasOrderError =
                (idx === 0 && draftL1 > draftL2) ||
                (idx === 1 && (draftL1 > draftL2 || draftL2 > draftL3)) ||
                (idx === 2 && draftL2 > draftL3);

  const displayRole =
  m.layer === 1 && m.role === 'Supervisor / Manager'
                  ? 'Supervisor (opsional) / Manager'
                  : m.role;

  const rangeNote =
  m.layer === 1
                  ? `Rp 0 – ${formatCompactRp(draftL1)} · SPV (bila ada) & Manager, lalu wajib lanjut ke General Manager`
                  : m.layer === 2
                    ? `Rp 0 – ${formatCompactRp(draftL2)} · General Manager (atau Direktur bila divisi tanpa SPV & GM)`
                    : m.layer === 3
                      ? `> ${formatCompactRp(draftL2)} – ${formatCompactRp(draftL3)} · dilanjutkan ke Direktur`
                      : `> ${formatCompactRp(draftL3)} · otorisasi final Direktur Utama`;

  return (
                <div
  key={m.id}
  className="py-4 first:pt-2 last:pb-2 grid grid-cols-1 lg:grid-cols-[296px_240px_minmax(0,1fr)] gap-4 items-center"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-info-bg text-info-text text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {m.layer}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink-muted">Layer {m.layer}</div>
                      <div className="text-sm font-bold text-ink truncate">{displayRole}</div>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-ink-muted mb-1">
  Batas maksimal nominal
                    </div>
                    {idx < 3 ? (
                      <RpInput
  value={val}
  dirty={dirty}
  error={rowHasOrderError}
  ariaLabel={`Batas maksimal nominal Layer ${m.layer}`}
  className="w-full"
  onChange={(nextVal) =>
  setMatrixDraftAmounts((prev) => prev.map((v, i) => (i === idx ? nextVal : v)))
                        }
                      />
                    ) : (
                      <div className="h-10 px-3.5 rounded-[var(--radius-control)] border border-line bg-surface-muted text-sm font-semibold text-ink flex items-center">
  Tanpa batas
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-ink-muted leading-relaxed tabular-nums">
                    {rangeNote}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sm:hidden pt-3 border-t border-line text-xs font-medium text-ink-muted">
            {isMatrixDirty
              ? `${matrixDirtyIndices.length} perubahan belum disimpan`
              : 'Belum ada perubahan'}
          </div>

          <div className="hidden sm:block">
            <SettingsSaveBar
  dirtyCount={matrixDirtyIndices.length}
  disabled={matrixOrderInvalid}
  onCancel={resetMatrixDraft}
  onSave={handleSaveMatrix}
            />
          </div>

          <StickySaveBar
            visible={isMatrixDirty}
            isDirty={isMatrixDirty}
            disabled={matrixOrderInvalid}
            dirtyLabel={`${matrixDirtyIndices.length} perubahan belum disimpan`}
            saveLabel="Simpan perubahan"
            cancelLabel="Batal"
            onCancel={() => setPendingDiscardOpen(true)}
            onSave={handleSaveMatrix}
          />
        </div>
      )}

      {/* ================= PAGE 6: STRUKTUR DIVISI & SUB-DIVISI ================= */}
      {matrixSubTab === 'structure' && (
        <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4 sm:space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink">Struktur divisi &amp; sub-divisi</h3>
              <p className="text-xs text-ink-muted mt-0.5">
  Atur pejabat SPV, Manager, GM, serta cabang sub-divisi per divisi.
              </p>
            </div>
            <button
  type="button"
  onClick={() => setShowAllStructDepts((v) => !v)}
  className={`min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-[var(--radius-control)] border text-xs font-semibold cursor-pointer transition-colors ${
 showAllStructDepts
 ? 'bg-info-bg border-info-border text-info-text'
 : 'border-line bg-surface text-ink hover:bg-surface-hover'
 }`}
            >
              {showAllStructDepts ? 'Fokus 1 divisi' : `Tampilkan semua (${departments.length})`}
            </button>
          </div>

          {/* Mobile Division Picker Button */}
          {!showAllStructDepts && departments.length > 0 && (
            <div className="sm:hidden">
              <div className="text-xs font-medium text-ink-muted mb-1.5">Pilih Divisi</div>
              <button
                type="button"
                onClick={() => setMobileStructPickerOpen(true)}
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] border border-line bg-surface text-sm font-semibold text-ink flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate">{activeStructDept}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted shrink-0">
                  {(subDivisions[activeStructDept] || []).length > 0 && (
                    <span className="tabular-nums">{(subDivisions[activeStructDept] || []).length} sub</span>
                  )}
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>
            </div>
          )}

          {/* Desktop Division Selector Strip */}
          {!showAllStructDepts && departments.length > 0 && (
            <div className="hidden sm:flex flex-wrap gap-2">
              {departments.map((d) => {
  const st = getDivisionStructure(d, divStructDraft, users);
  const subCount = (subDivisions[d] || []).length;
  const isSelected = d === activeStructDept;
  return (
                  <button
  key={d}
  type="button"
  onClick={() => setSelectedStructDept(d)}
  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border text-xs font-semibold transition-colors cursor-pointer ${
 isSelected
 ? 'bg-brand-soft border-brand text-brand-text'
 : 'bg-surface border-line text-ink hover:bg-surface-hover'
 }`}
                  >
                    <span>{d}</span>
                    {subCount > 0 && (
                      <span className={`text-xs font-medium tabular-nums ${isSelected ? 'text-brand-text/80' : 'text-ink-muted'}`}>
                        · {subCount} sub
                      </span>
                    )}
                    {st.gm === 'none' && (
                      <span className={`text-xs font-medium ${isSelected ? 'text-brand-text' : 'text-warning-text'}`}>
  Tanpa GM
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Active Division Detail Cards */}
          <div className="space-y-6">
            {visibleStructDepts.map((dept) => {
  const st = getDivisionStructure(dept, divStructDraft, users);
  const deptSubs = subDivisions[dept] || [];
  return (
                <div key={dept} className="space-y-5">
                  <div className="p-5 rounded-[var(--radius-card)] border border-line bg-surface-muted space-y-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-base font-bold text-ink">{dept}</h4>
                      {(
                        [
                          { key: 'spv', label: 'SPV', active: st.spv !== 'no', onToggle: () => patchDivStruct(dept, 'spv', st.spv !== 'no' ? 'no' : 'auto') },
                          { key: 'manager', label: 'Manager', active: st.manager !== 'no', onToggle: () => patchDivStruct(dept, 'manager', st.manager !== 'no' ? 'no' : 'auto') },
                          { key: 'gm', label: 'GM', active: st.gm !== 'none', onToggle: () => patchDivStruct(dept, 'gm', st.gm !== 'none' ? 'none' : 'auto') }
                        ] as const
                      ).map((chip) => (
                        <button
  key={chip.key}
  type="button"
  onClick={chip.onToggle}
  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
 chip.active
 ? 'bg-info-bg border-info-border text-info-text'
 : 'bg-surface border-line text-ink-muted opacity-70 line-through'
 }`}
                        >
                          {chip.active && <Check className="w-3 h-3" />}
                          <span>{chip.label}</span>
                        </button>
                      ))}
                      {st.gm === 'none' && (
                        <span className="text-xs font-semibold text-warning-text">
                          {st.onNoDistinct === 'always'
                            ? '· Direktur WAJIB'
                            : st.onNoDistinct === 'skip'
                              ? '· Tanpa GM'
                              : '· Direktur bila > 25 jt / Urgent'}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block text-xs font-medium text-ink-muted mb-1">GM divisi</label>
                        <select
  disabled={st.gm === 'none'}
  value={st.gm}
  onChange={(e) => patchDivStruct(dept, 'gm', e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold text-ink disabled:opacity-50"
                        >
                          <option value="auto">Otomatis (deteksi GM)</option>
                          {gmUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-ink-muted mb-1">Pengganti GM</label>
                        <select
  value={st.substitute}
  onChange={(e) => patchDivStruct(dept, 'substitute', e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold text-ink"
                        >
                          <option value="auto">Otomatis (SPV/Manager tertinggi)</option>
                          {tier1Users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.position})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-ink-muted mb-1">Aturan Direktur</label>
                        <select
  value={st.onNoDistinct}
  onChange={(e) => patchDivStruct(dept, 'onNoDistinct', e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold text-ink"
                        >
                          <option value="always">Direktur WAJIB untuk semua nominal</option>
                          <option value="director">Wajib jika &gt; {formatCompactRp(Number(normalizedMatrix[1]?.maxAmount) || 25_000_000)} (atau Urgent / Pajak PT)</option>
                          <option value="skip">Tidak wajib (pejabat tertinggi divisi)</option>
                        </select>
                      </div>
                    </div>

                    {/* Alur approval per nominal */}
                    <div className="p-4 rounded-[var(--radius-control)] bg-surface border border-line space-y-2.5">
                      <div className="text-xs font-medium text-ink-muted">
                        Alur approval per nominal
                      </div>
                      {previewCheckpoints.map((amt) => (
                        <div key={amt} className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="w-32 font-bold text-ink tabular-nums shrink-0">
                            {formatIDR(amt)}
                          </span>
                          <ApprovalChainChips items={previewDivisionChipItems(dept, amt)} compact />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Line approval per sub-divisi */}
                  {deptSubs.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-ink">Line approval per sub-divisi</span>
                        <span className="text-ink-muted">
                          {dept} · {deptSubs.length} sub-divisi
                        </span>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {deptSubs.map((sd) => {
  const subKey = makeSubDivisionKey(dept, sd);
  const subSt = getDivisionStructure(dept, divStructDraft, users, sd, subStructDraft);
  const hasGm = subSt.gm !== 'none';
  return (
                            <div
  key={subKey}
  className="p-4 rounded-[var(--radius-card)] border border-line bg-surface/60 space-y-3.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-ink">{sd}</span>
                                <span
  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
 hasGm
 ? 'bg-success-bg text-success-text'
 : 'bg-warning-bg text-warning-text'
 }`}
                                >
                                  {hasGm ? 'Dengan GM' : 'Tanpa GM'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {(
                                  [
                                    { key: 'spv', label: 'SPV', active: subSt.spv !== 'no', onToggle: () => patchSubStruct(subKey, 'spv', subSt.spv !== 'no' ? 'no' : 'auto') },
                                    { key: 'manager', label: 'Manager', active: subSt.manager !== 'no', onToggle: () => patchSubStruct(subKey, 'manager', subSt.manager !== 'no' ? 'no' : 'auto') },
                                    { key: 'gm', label: 'GM', active: subSt.gm !== 'none', onToggle: () => patchSubStruct(subKey, 'gm', subSt.gm !== 'none' ? 'none' : 'auto') }
                                  ] as const
                                ).map((chip) => (
                                  <button
  key={chip.key}
  type="button"
  onClick={chip.onToggle}
  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
 chip.active
 ? 'bg-info-bg border-info-border text-info-text'
 : 'bg-surface border-line text-ink-muted opacity-70 line-through'
 }`}
                                  >
                                    {chip.active && <Check className="w-3 h-3" />}
                                    <span>{chip.label}</span>
                                  </button>
                                ))}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                <div>
                                  <label className="block text-xs font-medium text-ink-muted mb-1">
  SPV sub-divisi
                                  </label>
                                  <select
  disabled={subSt.spv === 'no'}
  value={subSt.spvUserId}
  onChange={(e) => patchSubStruct(subKey, 'spvUserId', e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium disabled:opacity-50"
                                  >
                                    <option value="">Otomatis (deteksi SPV)</option>
                                    {spvUsers.map((u) => (
                                      <option key={u.id} value={u.id}>
                                        {u.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-ink-muted mb-1">
  Manager sub-divisi
                                  </label>
                                  <select
  disabled={subSt.manager === 'no'}
  value={subSt.managerUserId}
  onChange={(e) => patchSubStruct(subKey, 'managerUserId', e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-medium disabled:opacity-50"
                                  >
                                    <option value="">Otomatis (deteksi Manager)</option>
                                    {mgrUsers.map((u) => (
                                      <option key={u.id} value={u.id}>
                                        {u.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="p-3 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-1.5">
                                <div className="text-xs font-medium text-ink-muted">
  Alur approval · contoh Rp 5 jt
                                </div>
                                <ApprovalChainChips items={previewDivisionChipItems(dept, 5_000_000, sd)} compact />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sm:hidden pt-3 border-t border-line text-xs font-medium text-ink-muted">
            {isStructDirty ? 'Ada perubahan struktur belum disimpan' : 'Belum ada perubahan'}
          </div>

          <div className="hidden sm:block">
            <SettingsSaveBar
  isDirty={isStructDirty}
  onCancel={resetStructDraft}
  onSave={handleSaveStructures}
            />
          </div>

          <StickySaveBar
            visible={isStructDirty}
            isDirty={isStructDirty}
            dirtyLabel="Ada perubahan struktur belum disimpan"
            saveLabel="Simpan perubahan"
            cancelLabel="Batal"
            onCancel={() => setPendingDiscardOpen(true)}
            onSave={handleSaveStructures}
          />
        </div>
      )}

      {/* ================= PAGE 7: ATURAN APPROVAL KHUSUS ================= */}
      {matrixSubTab === 'rules' && (
        <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink">Layer khusus per divisi</h3>
              <p className="text-xs text-ink-muted mt-0.5">
  Atur urutan layer, jabatan, dan atasan spesifik per divisi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {rulesDraft.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setMobileRuleFilterOpen(true)}
                    className="sm:hidden flex-1 min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {ruleFilterDept === 'ALL' ? `Semua (${rulesDraft.length})` : ruleFilterDept}
                    </span>
                  </button>
                  <select
  aria-label="Filter daftar aturan khusus"
  value={ruleFilterDept}
  onChange={(e) => setRuleFilterDept(e.target.value)}
  className="hidden sm:block h-9 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-semibold text-ink"
                  >
                    <option value="ALL">Semua aturan ({rulesDraft.length})</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <button
  type="button"
  onClick={() => {
  setNewRuleDiv(departments[0] || '');
  setNewRuleSubDiv('');
  setAddRuleModalOpen(true);
                }}
  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 h-10 sm:h-9 px-3.5 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Aturan baru</span>
              </button>
            </div>
          </div>

          {rulesOrderInvalid && (
            <div className="px-4 py-2.5 rounded-[var(--radius-control)] bg-danger-bg border border-danger-border text-xs font-semibold text-danger-text flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Berlaku mulai nominal pada setiap layer tidak boleh lebih kecil dari layer sebelumnya.</span>
            </div>
          )}

          {mismatchedRulesCount > 0 && (
            <div className="px-4 py-3 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs text-warning-text flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {mismatchedRulesCount} aturan khusus memiliki batas nominal yang berbeda dari matriks aktif (Rp 0–{formatCompactRp(draftL2)}, &gt; {formatCompactRp(draftL2)}–{formatCompactRp(draftL3)}, &gt; {formatCompactRp(draftL3)}).
                </span>
              </div>
              <button
                type="button"
                onClick={handleAlignAllRulesToMatrix}
                className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-[var(--radius-control)] bg-surface border border-warning-border text-xs font-semibold text-warning-text hover:bg-surface-hover cursor-pointer shrink-0"
              >
                Samakan semua dengan matriks
              </button>
            </div>
          )}

          {filteredRuleEntries.length === 0 ? (
            <div className="py-10 px-4 rounded-[var(--radius-card)] border border-dashed border-line text-center text-xs text-ink-muted">
              {rulesDraft.length === 0
                ? 'Belum ada aturan khusus per divisi. Klik "+ Aturan baru" untuk membuat override layer divisi.'
                : 'Tidak ada aturan khusus untuk divisi yang dipilih.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRuleEntries.map(({ rule, rIdx, key }) => {
  const isExpanded = expandedRuleKey === key;
  const ruleIssues = getDivisionRuleThresholdIssues(rule, normalizedMatrix);

  return (
                  <div
  key={key}
  className="rounded-[var(--radius-card)] border border-line bg-surface/60"
                  >
                    <div
  onClick={() => setExpandedRuleKey(isExpanded ? '' : key)}
  className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                        )}
                        <span className="text-sm font-bold text-ink">
                          {rule.division}
                          {rule.subDivision ? ` · ${rule.subDivision}` : ''}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-info-bg text-info-text text-xs font-semibold tabular-nums">
                          {rule.layers.length} layer
                        </span>
                        {rule.subDivision && (
                          <span className="px-2 py-0.5 rounded-full bg-surface-hover text-ink-muted text-xs font-semibold">
                            Sub-divisi
                          </span>
                        )}
                        {ruleIssues.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-warning-bg border border-warning-border text-warning-text text-xs font-semibold">
                            Limit berbeda
                          </span>
                        )}
                      </div>

                      {!isExpanded ? (
                        <span className="text-xs text-ink-muted">Klik untuk membuka</span>
                      ) : (
                        <div
  className="relative flex items-center gap-2"
  onClick={(e) => e.stopPropagation()}
                        >
                          <button
  type="button"
  onClick={() => {
  setRulesDraft((prev) =>
  prev.map((r, i) => {
    if (i !== rIdx) return r;
    const hasDirUtama = r.layers.some((ly) =>
      (ly.role || '').toLowerCase().includes('direktur utama')
    );
    const hasDir = r.layers.some((ly) => {
      const low = (ly.role || '').toLowerCase();
      return low.includes('direktur') && !low.includes('direktur utama');
    });
    const nextRole = !hasDir ? 'Direktur Bagian' : !hasDirUtama ? 'Direktur Utama' : 'Direktur Bagian';
    const nextMin = getDefaultMinAmountForRuleRole(nextRole, normalizedMatrix);
    return {
      ...r,
      layers: [...r.layers, { role: nextRole, assignedUserId: '', minAmount: nextMin }]
    };
  })
  );
                            }}
  className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 sm:h-8 px-3 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah layer</span>
                          </button>
                          <div className="relative">
                            <button
  type="button"
  aria-label={`Menu aturan ${rule.division}`}
  onClick={() => setOpenRuleMenuKey((cur) => (cur === key ? null : key))}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded-[var(--radius-control)] border border-line bg-surface hover:bg-surface-hover text-ink-muted inline-flex items-center justify-center cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                            {openRuleMenuKey === key && (
                              <div className="absolute right-0 mt-1.5 w-44 rounded-[var(--radius-control)] border border-line bg-surface shadow-lg py-1 z-30">
                                <button
  type="button"
  onClick={() => {
  setOpenRuleMenuKey(null);
  if (!onSaveDivisionApprovalRulesBatch) {
  onRemoveDivisionRule(rIdx);
                                    } else {
  setRulesDraft((prev) => prev.filter((_, i) => i !== rIdx));
                                    }
                                  }}
  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-danger-text hover:bg-danger-bg cursor-pointer"
                                >
  Hapus aturan
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-4 space-y-3 border-t border-line pt-3">
                        {/* Mobile Layer Cards */}
                        <div className="sm:hidden space-y-3">
                          {rule.layers.map((ly, lIdx) => {
                            const minErr =
                              lIdx > 0 && Number(ly.minAmount || 0) < Number(rule.layers[lIdx - 1]?.minAmount || 0);
                            return (
                              <DataCard key={lIdx} className="space-y-3 p-3.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="w-7 h-7 rounded-full bg-info-bg text-info-text text-xs font-bold flex items-center justify-center tabular-nums">
                                      {lIdx + 1}
                                    </span>
                                    <span className="text-xs font-bold text-ink">Layer {lIdx + 1}</span>
                                  </div>
                                  {rule.layers.length > 1 && (
                                    <button
                                      type="button"
                                      aria-label={`Hapus layer ${lIdx + 1}`}
                                      onClick={() => {
                                        if (!onSaveDivisionApprovalRulesBatch) {
                                          onRemoveLayerFromDivisionRule(rIdx, lIdx);
                                        } else {
                                          setRulesDraft((prev) =>
                                            prev.map((r, i) =>
                                              i === rIdx
                                                ? { ...r, layers: r.layers.filter((_, li) => li !== lIdx) }
                                                : r
                                            )
                                          );
                                        }
                                      }}
                                      className="min-w-[44px] min-h-[44px] rounded-[var(--radius-control)] hover:bg-danger-bg text-ink-muted hover:text-danger-text inline-flex items-center justify-center cursor-pointer"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                                <div className="space-y-2.5">
                                  <div>
                                    <label className="block text-xs font-medium text-ink-muted mb-1">Jabatan</label>
                                    <select
                                      value={ly.role}
                                      onChange={(e) => {
                                        const nextRole = e.target.value;
                                        const suggestedMin = getDefaultMinAmountForRuleRole(nextRole, normalizedMatrix);
                                        setRulesDraft((prev) =>
                                          prev.map((r, i) =>
                                            i === rIdx
                                              ? {
                                                  ...r,
                                                  layers: r.layers.map((item, li) =>
                                                    li === lIdx
                                                      ? { ...item, role: nextRole, minAmount: suggestedMin }
                                                      : item
                                                  )
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base font-medium text-ink"
                                    >
                                      <option value="Supervisor / Manager">Supervisor / Manager</option>
                                      {positions.map((p) => (
                                        <option key={p} value={p}>
                                          {p}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-ink-muted mb-1">Pejabat</label>
                                    <select
                                      value={ly.assignedUserId}
                                      onChange={(e) => {
                                        const nextUid = e.target.value;
                                        setRulesDraft((prev) =>
                                          prev.map((r, i) =>
                                            i === rIdx
                                              ? {
                                                  ...r,
                                                  layers: r.layers.map((item, li) =>
                                                    li === lIdx ? { ...item, assignedUserId: nextUid } : item
                                                  )
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base font-medium text-ink"
                                    >
                                      <option value="">Semua Pejabat Jabatan Ini</option>
                                      {approverCandidates.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.name} ({u.position})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-ink-muted mb-1">
                                      Berlaku mulai nominal
                                    </label>
                                    <RpInput
                                      value={ly.minAmount}
                                      error={minErr}
                                      mobileComfort
                                      className="w-full"
                                      ariaLabel={`Minimal nominal layer ${lIdx + 1}`}
                                      onChange={(nextAmt) => {
                                        setRulesDraft((prev) =>
                                          prev.map((r, i) =>
                                            i === rIdx
                                              ? {
                                                  ...r,
                                                  layers: r.layers.map((item, li) =>
                                                    li === lIdx ? { ...item, minAmount: nextAmt } : item
                                                  )
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                    />
                                    {minErr && (
                                      <p className="text-xs font-medium text-danger-text mt-1">
                                        Tidak boleh lebih kecil dari Layer {lIdx}.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </DataCard>
                            );
                          })}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden sm:block overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                            <thead>
                              <tr className="text-xs font-medium text-ink-muted border-b border-line">
                                <th className="py-2 pr-3 w-14">Layer</th>
                                <th className="py-2 px-2">Jabatan</th>
                                <th className="py-2 px-2">Pejabat</th>
                                <th className="py-2 px-2 w-56">Berlaku mulai nominal</th>
                                <th className="py-2 pl-2 w-10 text-right"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                              {rule.layers.map((ly, lIdx) => {
  const minErr =
  lIdx > 0 && Number(ly.minAmount || 0) < Number(rule.layers[lIdx - 1]?.minAmount || 0);
  return (
                                  <tr key={lIdx}>
                                    <td className="py-2.5 pr-3 font-bold text-info-text tabular-nums">
                                      {lIdx + 1}
                                    </td>
                                    <td className="py-2.5 px-2">
                                      <select
  value={ly.role}
                                        onChange={(e) => {
                                          const nextRole = e.target.value;
                                          const suggestedMin = getDefaultMinAmountForRuleRole(nextRole, normalizedMatrix);
                                          setRulesDraft((prev) =>
                                            prev.map((r, i) =>
                                              i === rIdx
                                                ? {
                                                    ...r,
                                                    layers: r.layers.map((item, li) =>
                                                      li === lIdx
                                                        ? { ...item, role: nextRole, minAmount: suggestedMin }
                                                        : item
                                                    )
                                                  }
                                                : r
                                            )
                                          );
                                        }}
                                        className="w-full h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-medium text-ink"
                                      >
                                        <option value="Supervisor / Manager">Supervisor / Manager</option>
                                        {positions.map((p) => (
                                          <option key={p} value={p}>
                                            {p}
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td className="py-2.5 px-2">
                                      <select
  value={ly.assignedUserId}
  onChange={(e) => {
  const nextUid = e.target.value;
  setRulesDraft((prev) =>
  prev.map((r, i) =>
  i === rIdx
                                                ? {
                                                    ...r,
  layers: r.layers.map((item, li) =>
  li === lIdx ? { ...item, assignedUserId: nextUid } : item
                                                    )
                                                  }
                                                : r
                                            )
                                          );
                                        }}
  className="w-full h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-xs font-medium text-ink"
                                      >
                                        <option value="">Semua Pejabat Jabatan Ini</option>
                                        {approverCandidates.map((u) => (
                                          <option key={u.id} value={u.id}>
                                            {u.name} ({u.position})
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                    <td className="py-2.5 px-2">
                                      <RpInput
  value={ly.minAmount}
  error={minErr}
  className="w-full"
  ariaLabel={`Minimal nominal layer ${lIdx + 1}`}
  onChange={(nextAmt) => {
  setRulesDraft((prev) =>
  prev.map((r, i) =>
  i === rIdx
                                                ? {
                                                    ...r,
  layers: r.layers.map((item, li) =>
  li === lIdx ? { ...item, minAmount: nextAmt } : item
                                                    )
                                                  }
                                                : r
                                            )
                                          );
                                        }}
                                      />
                                    </td>
                                    <td className="py-2.5 pl-2 text-right">
                                      {rule.layers.length > 1 && (
                                        <button
  type="button"
  aria-label={`Hapus layer ${lIdx + 1}`}
  onClick={() => {
  if (!onSaveDivisionApprovalRulesBatch) {
  onRemoveLayerFromDivisionRule(rIdx, lIdx);
                                            } else {
  setRulesDraft((prev) =>
  prev.map((r, i) =>
  i === rIdx
                                                    ? { ...r, layers: r.layers.filter((_, li) => li !== lIdx) }
                                                    : r
                                                )
                                              );
                                            }
                                          }}
  className="w-7 h-7 rounded-lg hover:bg-danger-bg text-ink-muted opacity-70 hover:text-danger-text inline-flex items-center justify-center cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {ruleIssues.length > 0 && (
                          <div className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-warning-bg border border-warning-border text-xs text-warning-text flex flex-wrap items-start justify-between gap-2.5">
                            <ul className="space-y-0.5 list-disc pl-4">
                              {ruleIssues.map((msg, i) => (
                                <li key={i}>{msg}</li>
                              ))}
                            </ul>
                            <button
                              type="button"
                              onClick={() => handleAlignRuleToMatrix(rIdx)}
                              className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-[var(--radius-control)] bg-surface border border-warning-border text-xs font-semibold text-warning-text hover:bg-surface-hover cursor-pointer shrink-0"
                            >
                              Samakan dengan matriks
                            </button>
                          </div>
                        )}

                        <div className="p-3.5 rounded-[var(--radius-control)] bg-surface-muted border border-line space-y-2">
                          <div className="text-xs font-medium text-ink-muted">
                            Simulasi alur approval per nominal
                          </div>
                          {previewCheckpoints.map((amt) => (
                            <div key={amt} className="flex flex-wrap items-center gap-3 text-xs">
                              <span className="w-32 font-bold text-ink tabular-nums shrink-0">
                                {formatIDR(amt)}
                              </span>
                              <ApprovalChainChips items={previewRuleChipItems(rule, amt)} compact />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {hiddenRuleCount > 0 && (
                <p className="text-center text-xs text-ink-muted pt-1">
                  ...dan {hiddenRuleCount} aturan lainnya (klik baris di atas untuk membuka)
                </p>
              )}
            </div>
          )}

          <div className="sm:hidden pt-3 border-t border-line text-xs font-medium text-ink-muted">
            {isRulesDirty ? 'Ada perubahan aturan khusus belum disimpan' : 'Belum ada perubahan'}
          </div>

          <div className="hidden sm:block">
            <SettingsSaveBar
  isDirty={isRulesDirty}
  disabled={rulesOrderInvalid}
  onCancel={resetRulesDraft}
  onSave={handleSaveRules}
            />
          </div>

          <StickySaveBar
            visible={isRulesDirty}
            isDirty={isRulesDirty}
            disabled={rulesOrderInvalid}
            dirtyLabel="Ada perubahan aturan khusus belum disimpan"
            saveLabel="Simpan perubahan"
            cancelLabel="Batal"
            onCancel={() => setPendingDiscardOpen(true)}
            onSave={handleSaveRules}
          />
        </div>
      )}

      {/* ================= PAGE 8: SOP SLA FINANCE ================= */}
      {matrixSubTab === 'sla' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_440px] gap-4 sm:gap-5 items-start">
          {/* Left Settings Card */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4 sm:space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-ink">SOP SLA Finance</h3>
                <p className="text-xs text-ink-muted mt-0.5">
  Acuan hitung, cut-off, target hari proses, hari kerja, dan jeda Hold.
                </p>
              </div>
              {!canEditSla && (
                <span className="px-2.5 py-1 rounded-full bg-warning-bg border border-warning-border text-xs font-semibold text-warning-text">
  Mode baca saja · Khusus Super Admin
                </span>
              )}
            </div>

            {/* Section 1: Anchor Mode */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
  MULAI HITUNG SLA DARI
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {(
                  [
                    {
  id: 'full_approval',
  title: 'Setelah full approval',
  badge: 'Direkomendasikan',
  desc: 'Dihitung sejak layer approval terakhir menyetujui.'
                    },
                    {
  id: 'created',
  title: 'Sejak pengajuan dibuat',
  desc: 'Dihitung dari tanggal dan jam pengajuan dibuat.'
                    }
                  ] as { id: FinanceSlaAnchorMode; title: string; badge?: string; desc: string }[]
                ).map((opt) => {
  const selected = slaDraft.anchorMode === opt.id;
  return (
                    <label
  key={opt.id}
  className={`p-4 rounded-[var(--radius-control)] border transition-colors flex items-start gap-3 ${
 selected
 ? 'border-info ring-1 ring-info bg-info-bg/50'
 : 'border-line bg-surface hover:bg-surface-hover'
 } ${canEditSla ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'}`}
                    >
                      <input
  type="radio"
  name="finance-sla-anchor"
  disabled={!canEditSla}
  checked={selected}
  onChange={() => setSlaDraft((p) => ({ ...p, anchorMode: opt.id }))}
  className="mt-0.5 accent-info"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-ink">{opt.title}</span>
                          {opt.badge && (
                            <span className="px-2 py-0.5 rounded-full bg-success-bg text-success-text text-xs font-semibold">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Section 2: Aturan Waktu */}
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-muted pb-2">
  ATURAN WAKTU
              </div>
              <div className="divide-y divide-line text-xs">
                {/* Jam Cut-off */}
                <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-ink">Jam cut-off</div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Standar SOP: 14:00 WIB
                    </div>
                  </div>
                  <div className="inline-flex items-stretch min-h-[44px] sm:min-h-0 h-10 rounded-[var(--radius-control)] border border-line overflow-hidden bg-surface w-full sm:w-auto">
                    <input
  id="sla-cutoff-time"
  type="time"
  disabled={!canEditSla}
  value={slaDraft.cutoffTime}
  onChange={(e) => setSlaDraft((p) => ({ ...p, cutoffTime: e.target.value || '14:00' }))}
  className="flex-1 sm:flex-none sm:w-28 px-3 text-base sm:text-sm font-semibold text-ink bg-transparent outline-none tabular-nums disabled:opacity-60"
                    />
                    <span className="inline-flex items-center px-3 text-xs font-medium text-ink-muted bg-surface-muted border-l border-line">
  WIB
                    </span>
                  </div>
                </div>

                {/* Masuk sebelum / pada cut-off */}
                <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">Masuk sebelum / pada cut-off</span>
                      {slaDraft.normalDays !== DEFAULT_FINANCE_SLA_SETTINGS.normalDays && (
                        <span className="px-2 py-0.5 rounded-full bg-warning-bg text-warning-text text-xs font-semibold">
  Diubah
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Target selesai · Standar SOP: H+2
                    </div>
                  </div>
                  <div className="inline-flex items-stretch min-h-[44px] sm:min-h-0 h-10 rounded-[var(--radius-control)] border border-line overflow-hidden bg-surface w-full sm:w-auto">
                    <input
  id="sla-normal-days"
  type="number"
  inputMode="numeric"
  min={0}
  max={30}
  disabled={!canEditSla}
  value={slaDraft.normalDays}
  onChange={(e) =>
  setSlaDraft((p) => ({
                          ...p,
  normalDays: Math.min(30, Math.max(0, Math.round(Number(e.target.value) || 0)))
                        }))
                      }
  className="flex-1 sm:flex-none sm:w-16 px-3 text-base sm:text-sm font-semibold text-ink bg-transparent outline-none tabular-nums disabled:opacity-60"
                    />
                    <span className="inline-flex items-center px-3 text-xs font-medium text-ink-muted bg-surface-muted border-l border-line tabular-nums">
  hari kerja (H+{slaDraft.normalDays})
                    </span>
                  </div>
                </div>

                {/* Masuk setelah cut-off */}
                <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">Masuk setelah cut-off</span>
                      {slaDraft.afterCutoffDays !== DEFAULT_FINANCE_SLA_SETTINGS.afterCutoffDays && (
                        <span className="px-2 py-0.5 rounded-full bg-warning-bg text-warning-text text-xs font-semibold">
  Diubah
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Target selesai · Standar SOP: H+3
                    </div>
                  </div>
                  <div className="inline-flex items-stretch min-h-[44px] sm:min-h-0 h-10 rounded-[var(--radius-control)] border border-line overflow-hidden bg-surface w-full sm:w-auto">
                    <input
  id="sla-after-cutoff-days"
  type="number"
  inputMode="numeric"
  min={0}
  max={30}
  disabled={!canEditSla}
  value={slaDraft.afterCutoffDays}
  onChange={(e) =>
  setSlaDraft((p) => ({
                          ...p,
  afterCutoffDays: Math.min(30, Math.max(0, Math.round(Number(e.target.value) || 0)))
                        }))
                      }
  className="flex-1 sm:flex-none sm:w-16 px-3 text-base sm:text-sm font-semibold text-ink bg-transparent outline-none tabular-nums disabled:opacity-60"
                    />
                    <span className="inline-flex items-center px-3 text-xs font-medium text-ink-muted bg-surface-muted border-l border-line tabular-nums">
  hari kerja (H+{slaDraft.afterCutoffDays})
                    </span>
                  </div>
                </div>

                {/* Jenis hari perhitungan */}
                <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-ink">Jenis hari perhitungan</div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      {slaDraft.dayMode === 'workdays_mon_sat'
                        ? 'Minggu tidak dihitung'
                        : slaDraft.dayMode === 'workdays_mon_fri'
                          ? 'Sabtu & Minggu libur'
                          : 'Termasuk Sabtu & Minggu'}
                    </div>
                  </div>
                  <select
  id="sla-day-mode"
  disabled={!canEditSla}
  value={slaDraft.dayMode}
  onChange={(e) => setSlaDraft((p) => ({ ...p, dayMode: e.target.value as FinanceSlaDayMode }))}
  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold text-ink sm:min-w-[200px] disabled:opacity-60"
                  >
                    <option value="workdays_mon_sat">Hari kerja (Senin–Sabtu)</option>
                    <option value="workdays_mon_fri">Hari kerja (Senin–Jumat)</option>
                    <option value="calendar">Hari kalender (Semua hari)</option>
                  </select>
                </div>

                {/* Hold Pause Switch */}
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-bold text-ink">Hold Finance menjeda hitungan SLA</div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Saat Hold (mis. menunggu kelengkapan dokumen), SLA berhenti dan target bergeser sebanyak hari kerja jeda.
                    </div>
                  </div>
                  <ToggleSwitch
  ariaLabel="Hold Finance menjeda hitungan SLA"
  disabled={!canEditSla}
  checked={slaDraft.pauseOnHold}
  onChange={(next) => setSlaDraft((p) => ({ ...p, pauseOnHold: next }))}
                  />
                </div>
              </div>
            </div>

            {canEditSla && (
              <>
                <div className="sm:hidden pt-3 border-t border-line flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setResetSlaConfirmOpen(true)}
                    className="min-h-[44px] text-xs font-semibold text-ink hover:text-danger-text cursor-pointer"
                  >
                    Reset ke standar SOP
                  </button>
                  <span className="text-xs font-medium text-ink-muted">
                    {isSlaDirty ? 'Ada perubahan' : 'Belum ada perubahan'}
                  </span>
                </div>
                <div className="hidden sm:flex pt-4 border-t border-line flex-wrap items-center justify-between gap-3">
                  <button
  type="button"
  onClick={() => setResetSlaConfirmOpen(true)}
  className="text-xs font-semibold text-ink hover:text-danger-text cursor-pointer"
                  >
  Reset ke standar SOP
                  </button>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-ink-muted">
                      {isSlaDirty ? 'Ada perubahan belum disimpan' : 'Belum ada perubahan'}
                    </span>
                    <button
  type="button"
  disabled={!onUpdateFinanceSlaSettings || !isSlaDirty}
  onClick={() => onUpdateFinanceSlaSettings?.(normalizeFinanceSlaSettings(slaDraft))}
  className={`px-4 py-2 rounded-[var(--radius-control)] text-xs font-bold transition-colors ${
 isSlaDirty && onUpdateFinanceSlaSettings
 ? 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
 : 'bg-surface-hover text-ink-muted cursor-not-allowed'
 }`}
                    >
  Simpan pengaturan SLA
                    </button>
                  </div>
                </div>
                <StickySaveBar
                  visible={canEditSla && isSlaDirty}
                  isDirty={isSlaDirty}
                  disabled={!onUpdateFinanceSlaSettings}
                  dirtyLabel="Ada perubahan SLA belum disimpan"
                  saveLabel="Simpan pengaturan SLA"
                  cancelLabel="Batal"
                  onCancel={() => setPendingDiscardOpen(true)}
                  onSave={() => onUpdateFinanceSlaSettings?.(normalizeFinanceSlaSettings(slaDraft))}
                />
              </>
            )}
          </div>

          {/* Right Live Simulation Card */}
          <div className="lg:sticky lg:top-6 bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4">
            <div>
              <h4 className="text-base font-bold text-ink">Simulasi SLA</h4>
              <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                {getFinanceSlaDayModeLabel(slaDraft.dayMode)} · mengikuti nilai di kiri, bahkan sebelum disimpan.
              </p>
            </div>
            <div className="divide-y divide-line">
              {slaScenarios.map((sc) => (
                <div key={sc.title} className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink">{sc.title}</div>
                    <div className="text-xs text-ink-muted mt-0.5">{sc.sub}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-flex px-2.5 py-1 rounded-full bg-info-bg text-info-text text-xs font-bold tabular-nums">
                      {formatDateID(sc.ev.deadlineDate)}
                    </span>
                    <div className="text-xs text-ink-muted mt-1 tabular-nums">
  H+{sc.ev.targetDays}
                      {sc.ev.pausedWorkdays > 0 ? ` + ${sc.ev.pausedWorkdays} hari jeda` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= PAGE 9: VISIBILITAS & KEAMANAN ================= */}
      {matrixSubTab === 'visibility' && (
        <div className="max-w-[980px] space-y-4 sm:space-y-5">
          {/* Card 1: Visibilitas data divisi */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4 sm:space-y-5">
            <div>
              <h3 className="text-base font-bold text-ink">Visibilitas data divisi</h3>
              <p className="text-xs text-ink-muted mt-0.5">
  Isolasi dokumen antar-divisi di luar Finance &amp; Accounting.
              </p>
            </div>

            <div className="space-y-4">
              {/* Parent Toggle */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-line">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-ink">
  Batasi pengajuan antar-divisi
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">
  Staff, SPV, dan Manager di divisi selain Finance &amp; Accounting hanya bisa melihat dokumen divisinya sendiri.
                  </div>
                </div>
                <ToggleSwitch
  ariaLabel="Batasi pengajuan antar-divisi"
  checked={visDraft.isolateNonFinanceDivisions}
  onChange={(next) =>
  setVisDraft((p) => ({
                      ...p,
  isolateNonFinanceDivisions: next
                    }))
                  }
                />
              </div>

              {/* Indented Sub-Options */}
              <div
  className={`ml-1 pl-4 border-l-2 border-info-border space-y-4 transition-opacity ${
 !visDraft.isolateNonFinanceDivisions ? 'opacity-45' : ''
 }`}
              >
                <div className="text-xs font-medium text-ink-muted">
  Berlaku jika pembatasan di atas aktif
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-ink">
  Izinkan approver lintas divisi melihat pengajuan terkait
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Contoh: GM atau Direktur di layer approval pengajuan divisi lain tetap bisa membuka dan menyetujuinya.
                    </div>
                  </div>
                  <ToggleSwitch
  ariaLabel="Izinkan approver lintas divisi melihat pengajuan terkait"
  disabled={!visDraft.isolateNonFinanceDivisions}
  checked={visDraft.allowAssignedApproverCrossDivision}
  onChange={(next) =>
  setVisDraft((p) => ({
                        ...p,
  allowAssignedApproverCrossDivision: next
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-line">
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-ink">
  Izinkan Super Admin melihat pengajuan lintas divisi
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
  Jika dimatikan, Super Admin di luar Finance &amp; Accounting hanya melihat pengajuan divisinya sendiri.
                    </div>
                  </div>
                  <ToggleSwitch
  ariaLabel="Izinkan Super Admin melihat pengajuan lintas divisi"
  disabled={!visDraft.isolateNonFinanceDivisions}
  checked={visDraft.exemptSuperAdmin}
  onChange={(next) =>
  setVisDraft((p) => ({
                        ...p,
  exemptSuperAdmin: next
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Keamanan sesi */}
          <div className="bg-surface rounded-[var(--radius-card)] border border-line p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-ink">Keamanan sesi</h3>
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-line">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-ink">
  Logout otomatis saat tidak aktif
                </div>
                <div className="text-xs text-ink-muted mt-0.5">
  Berlaku untuk semua pengguna. Peringatan muncul 30 detik sebelum keluar otomatis.
                </div>
              </div>
              <select
  aria-label="Logout otomatis saat tidak aktif"
  value={idleDraft}
  onChange={(e) => setIdleDraft(Number(e.target.value))}
  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-10 px-3.5 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold text-ink sm:min-w-[165px]"
              >
                <option value={3}>3 menit</option>
                <option value={5}>5 menit</option>
                <option value={10}>10 menit (Standar)</option>
                <option value={15}>15 menit</option>
                <option value={30}>30 menit</option>
                <option value={0}>Nonaktif</option>
              </select>
            </div>
          </div>

          <div className="sm:hidden px-1 text-xs font-medium text-ink-muted">
            {isVisDirty ? 'Ada perubahan belum disimpan' : 'Belum ada perubahan'}
          </div>

          {/* Bottom Save Footer (Desktop) */}
          <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs font-medium text-ink-muted">
              {isVisDirty ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-bg border border-warning-border font-semibold text-warning-text">
                  <span className="w-1.5 h-1.5 rounded-full bg-warning-bg0" />
  Ada perubahan belum disimpan
                </span>
              ) : (
                'Belum ada perubahan'
              )}
            </div>
            <div className="flex items-center gap-2.5">
              {isVisDirty && (
                <button
  type="button"
  onClick={resetVisDraft}
  className="px-4 py-2 rounded-[var(--radius-control)] border border-line bg-surface text-xs sm:text-sm font-semibold text-ink hover:bg-surface-hover cursor-pointer"
                >
  Batal
                </button>
              )}
              <button
  type="button"
  disabled={!isVisDirty}
  onClick={handleSaveVisibilityAndSecurity}
  className={`px-4 py-2 rounded-[var(--radius-control)] text-xs sm:text-sm font-bold transition-colors ${
 isVisDirty
 ? 'bg-brand hover:bg-brand-hover text-white shadow-xs cursor-pointer'
 : 'bg-surface-hover text-ink-muted cursor-not-allowed'
 }`}
              >
  Simpan pengaturan
              </button>
            </div>
          </div>

          <StickySaveBar
            visible={isVisDirty}
            isDirty={isVisDirty}
            dirtyLabel="Ada perubahan belum disimpan"
            saveLabel="Simpan pengaturan"
            cancelLabel="Batal"
            onCancel={() => setPendingDiscardOpen(true)}
            onSave={handleSaveVisibilityAndSecurity}
          />
        </div>
      )}

      {/* Modal: + Aturan Baru (Page 7) */}
      <AnimatePresence>
        {addRuleModalOpen && (
          <motion.div
  role="dialog"
  aria-modal="true"
  initial={{ opacity: 0 }}
  animate={{ opacity: 1 }}
  exit={{ opacity: 0 }}
  onClick={(e) => {
  if (e.target === e.currentTarget) setAddRuleModalOpen(false);
            }}
  className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
  initial={{ opacity: 0, scale: 0.96, y: 8 }}
  animate={{ opacity: 1, scale: 1, y: 0 }}
  exit={{ opacity: 0, scale: 0.96, y: 6 }}
  className="w-full sm:max-w-md bg-surface rounded-t-[var(--radius-modal)] sm:rounded-[var(--radius-card)] border border-line shadow-lg p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <h4 className="text-base font-bold text-ink">Buat aturan khusus baru</h4>
                  <p className="text-xs text-ink-muted mt-0.5">
  Pilih divisi dan sub-divisi (opsional) untuk mengatur urutan layer sendiri.
                  </p>
                </div>
                <button
  type="button"
  onClick={() => setAddRuleModalOpen(false)}
  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-ink mb-1">Divisi *</label>
                  <select
  value={newRuleDiv}
  onChange={(e) => {
  setNewRuleDiv(e.target.value);
  setNewRuleSubDiv('');
                    }}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold"
                  >
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                {(subDivisions[newRuleDiv] || []).length > 0 && (
                  <div>
                    <label className="block font-semibold text-ink mb-1">Sub-divisi (Opsional)</label>
                    <select
  value={newRuleSubDiv}
  onChange={(e) => setNewRuleSubDiv(e.target.value)}
  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 px-3 rounded-[var(--radius-control)] border border-line bg-surface text-base sm:text-xs font-semibold"
                    >
                      <option value="">Berlaku untuk semua sub-divisi {newRuleDiv}</option>
                      {(subDivisions[newRuleDiv] || []).map((sd) => (
                        <option key={sd} value={sd}>
                          {sd}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="px-3.5 py-2.5 rounded-[var(--radius-control)] bg-surface-muted border border-line text-xs text-ink-muted">
                  Default awal: <span className="font-semibold text-ink">4 layer</span> (Supervisor / Manager → General Manager → Direktur Bagian → Direktur Utama) mengikuti batas matriks aktif. Anda dapat mengubah jabatan, pejabat, dan batas nominal setelah dibuat.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
  type="button"
  onClick={() => setAddRuleModalOpen(false)}
  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-[var(--radius-control)] border border-line text-xs font-semibold cursor-pointer"
                >
  Batal
                </button>
                <button
  type="button"
  onClick={handleCreateRuleInModal}
  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-[var(--radius-control)] bg-brand hover:bg-brand-hover text-white text-xs font-bold cursor-pointer"
                >
  Buat aturan
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dialog: Reset SLA ke standar SOP */}
      <InlineDiscardDialog
  open={resetSlaConfirmOpen}
  title="Reset SOP SLA ke Standar?"
  description="Nilai parameter akan dikembalikan ke standar SOP perusahaan (Setelah full approval, cut-off 14:00 WIB, H+2 / H+3, Senin–Sabtu, Hold menjeda). Anda tetap perlu menekan Simpan pengaturan SLA untuk menerapkannya."
  confirmLabel="Ya, Reset ke Standar"
  cancelLabel="Batal"
  onCancel={() => setResetSlaConfirmOpen(false)}
  onConfirm={() => {
  setResetSlaConfirmOpen(false);
  setSlaDraft({ ...DEFAULT_FINANCE_SLA_SETTINGS });
        }}
      />

      {/* Dialog: Unsaved changes guard when switching sub-tab */}
      <InlineDiscardDialog
  open={pendingTabSwitch !== null}
  title="Ada perubahan belum disimpan"
  description="Perubahan pada sub-halaman ini belum disimpan. Jika berpindah tab sekarang, perubahan yang belum disimpan akan dibatalkan."
  confirmLabel="Buang & Pindah Tab"
  cancelLabel="Tetap di Sini"
  onCancel={() => setPendingTabSwitch(null)}
  onConfirm={() => {
  const target = pendingTabSwitch;
  setPendingTabSwitch(null);
  discardCurrentTabDraft();
  if (target) setMatrixSubTab(target);
        }}
      />

      {/* Dialog: Discard confirmation from mobile StickySaveBar */}
      <InlineDiscardDialog
        open={pendingDiscardOpen}
        title="Batalkan perubahan?"
        description="Perubahan yang belum disimpan akan dikembalikan ke pengaturan tersimpan sebelumnya."
        confirmLabel="Ya, Batalkan Perubahan"
        cancelLabel="Tetap di Sini"
        onCancel={() => setPendingDiscardOpen(false)}
        onConfirm={() => {
          setPendingDiscardOpen(false);
          discardCurrentTabDraft();
        }}
      />

      {/* Mobile Bottom Sheet: Pilih Divisi (Struktur) */}
      <MobileBottomSheet
        open={mobileStructPickerOpen}
        onClose={() => setMobileStructPickerOpen(false)}
        title="Pilih Divisi"
        subtitle={`${departments.length} divisi`}
      >
        <div className="space-y-2">
          {departments.map((d) => {
            const st = getDivisionStructure(d, divStructDraft, users);
            const subCount = (subDivisions[d] || []).length;
            const selected = d === activeStructDept;
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setSelectedStructDept(d);
                  setMobileStructPickerOpen(false);
                }}
                className={`w-full min-h-[48px] px-3.5 rounded-[var(--radius-control)] border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-brand-soft border-brand text-brand-text'
                    : 'bg-surface border-line text-ink hover:bg-surface-hover'
                }`}
              >
                <span className="text-sm font-semibold truncate">{d}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0">
                  {subCount > 0 && <span className="tabular-nums opacity-80">{subCount} sub</span>}
                  {st.gm === 'none' && <span className="text-warning-text font-semibold">Tanpa GM</span>}
                </span>
              </button>
            );
          })}
        </div>
      </MobileBottomSheet>

      {/* Mobile Bottom Sheet: Filter Aturan Khusus */}
      <MobileBottomSheet
        open={mobileRuleFilterOpen}
        onClose={() => setMobileRuleFilterOpen(false)}
        title="Filter Aturan Khusus"
        subtitle={`${rulesDraft.length} aturan`}
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setRuleFilterDept('ALL');
              setMobileRuleFilterOpen(false);
            }}
            className={`w-full min-h-[48px] px-3.5 rounded-[var(--radius-control)] border text-left flex items-center justify-between gap-2 cursor-pointer ${
              ruleFilterDept === 'ALL'
                ? 'bg-brand-soft border-brand text-brand-text'
                : 'bg-surface border-line text-ink hover:bg-surface-hover'
            }`}
          >
            <span className="text-sm font-semibold">Semua divisi</span>
            <span className="text-xs font-bold tabular-nums">{rulesDraft.length}</span>
          </button>
          {departments.map((d) => {
            const count = rulesDraft.filter((r) => isSameDivision(r.division, d)).length;
            const selected = ruleFilterDept === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setRuleFilterDept(d);
                  setMobileRuleFilterOpen(false);
                }}
                className={`w-full min-h-[48px] px-3.5 rounded-[var(--radius-control)] border text-left flex items-center justify-between gap-2 cursor-pointer ${
                  selected
                    ? 'bg-brand-soft border-brand text-brand-text'
                    : 'bg-surface border-line text-ink hover:bg-surface-hover'
                }`}
              >
                <span className="text-sm font-semibold truncate">{d}</span>
                <span className="text-xs font-bold tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      </MobileBottomSheet>
    </div>
  );
};
