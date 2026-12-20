import React from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { DashboardActionGroup } from '../utils/dashboardLogic';
import { formatIDR } from '../utils/expenseLogic';
import { Badge, Button, Card } from './ui';

export interface DashboardActionCenterProps {
  groups: DashboardActionGroup[];
  scopeLabel: string;
  onOpenGroup: (group: DashboardActionGroup) => void;
}

export const DashboardActionCenter: React.FC<DashboardActionCenterProps> = ({
  groups,
  scopeLabel,
  onOpenGroup
}) => {
  const relevantGroups = groups.filter((g) => g.relevant);
  const actionableGroups = relevantGroups.filter((g) => g.count > 0);
  const zeroGroups = relevantGroups.filter((g) => g.count === 0);
  const totalCount = actionableGroups.reduce((sum, g) => sum + g.count, 0);

  return (
    <Card
      title="Perlu tindakan Anda"
      subtitle={
        actionableGroups.length > 0
          ? `${totalCount} dokumen menunggu tindak lanjut · ${scopeLabel}`
          : scopeLabel
      }
      noPadding
      headerClassName="px-4 py-3.5 sm:px-6 sm:py-4"
    >
      {actionableGroups.length === 0 ? (
        <div className="px-4 py-4 sm:px-6 flex items-center gap-2.5 text-sm text-ink-muted">
          <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />
          <span>Tidak ada yang perlu Anda tindak saat ini</span>
        </div>
      ) : (
        <div>
          <ul className="divide-y divide-line">
            {actionableGroups.map((group) => (
              <li
                key={group.id}
                className="px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{group.title}</span>
                    <Badge variant={group.variant} className="tabular-nums">
                      {typeof group.amount === 'number'
                        ? `${group.count} dokumen · ${formatIDR(group.amount)}`
                        : `${group.count} dokumen`}
                    </Badge>
                  </div>
                  {group.subtitle && (
                    <p className="text-xs text-ink-muted leading-snug">{group.subtitle}</p>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenGroup(group)}
                  rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-9 shrink-0 justify-center"
                >
                  {group.buttonLabel}
                </Button>
              </li>
            ))}
          </ul>

          {zeroGroups.length > 0 && (
            <div className="px-4 py-2.5 sm:px-6 bg-surface-muted border-t border-line text-xs text-ink-muted leading-relaxed tabular-nums">
              0 menunggu di: {zeroGroups.map((g) => g.shortLabel).join(' · ')}
            </div>
          )}
        </div>
      )}
    </Card>
  );
};
