import React from 'react';
import type { OpsMetrics } from '../types';

export const OpsMetricsBar: React.FC<{ metrics: OpsMetrics | null }> = ({ metrics }) => {
  if (!metrics) return null;

  const rescueWidth = Math.max(0, Math.min(100, metrics.rescued_pct));
  const budgetWidth = Math.max(0, Math.min(100, (metrics.cost_per_rescued_inr / 10) * 100));

  const stats: Array<{
    label: string;
    value: string;
    note: string;
    tone?: string;
    bar?: { pct: number; color: string };
  }> = [
    {
      label: 'Contacted',
      value: `${metrics.contacted}`,
      note: `${metrics.attempt2_share_pct}% on 2nd try`,
    },
    {
      label: 'Resolved',
      value: `${metrics.resolved}`,
      note: `${metrics.awaiting_reply} waiting · ${metrics.escalated_human} with desk`,
    },
    {
      label: 'Rescued',
      value: `${metrics.rescued_pct}%`,
      note: `${metrics.rescued} saved · ${metrics.rto_confirmed} RTO`,
      tone: metrics.rescued_pct >= 70 ? 'text-[#1B4D3E]' : 'text-[#9A6B2F]',
      bar: { pct: rescueWidth, color: metrics.rescued_pct >= 70 ? 'bg-[#2C6E57]' : 'bg-[#B87D3B]' },
    },
    {
      label: 'Freight saved',
      value: `₹${metrics.estimated_rto_saved_inr.toLocaleString('en-IN')}`,
      note: 'est. ₹175 per parcel',
    },
    {
      label: 'Median time',
      value: metrics.median_resolve_minutes !== null ? `${metrics.median_resolve_minutes}m` : '—',
      note: 'target under 2 hrs',
    },
    {
      label: 'Cost / rescue',
      value: `₹${metrics.cost_per_rescued_inr.toFixed(2)}`,
      note: 'of ₹10.00 budget',
      tone: metrics.cost_per_rescued_inr <= 10 ? 'text-[#1B4D3E]' : 'text-[#A63A2E]',
      bar: { pct: budgetWidth, color: metrics.cost_per_rescued_inr <= 10 ? 'bg-[#2C6E57]' : 'bg-[#A63A2E]' },
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border-b border-[#E5E0D6] bg-[#FCFBF8] divide-y md:divide-y-0 md:divide-x divide-[#ECE7DD]">
      {stats.map((s) => (
        <div key={s.label} className="px-4 py-3 flex flex-col justify-between">
          <div className="text-[11px] font-medium text-[#6C6B63] tracking-[0.01em]">{s.label}</div>
          <div
            className={`font-display num-tabular text-[22px] font-medium leading-tight tracking-[-0.02em] mt-0.5 ${
              s.tone || 'text-[#22241F]'
            }`}
          >
            {s.value}
          </div>
          {s.bar && (
            <div className="h-[3px] w-full rounded-full bg-[#E8E3D9] overflow-hidden mt-1.5 mb-1">
              <div className={`h-full rounded-full transition-all duration-300 ${s.bar.color}`} style={{ width: `${s.bar.pct}%` }} />
            </div>
          )}
          <div className={`text-[11px] text-[#838179] truncate ${s.bar ? '' : 'mt-1'}`}>{s.note}</div>
        </div>
      ))}
    </div>
  );
};
