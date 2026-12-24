import React from 'react';
import type { OpsMetrics } from '../types';

export const OpsMetricsBar: React.FC<{ metrics: OpsMetrics | null }> = ({ metrics }) => {
  if (!metrics) return null;

  const stats = [
    {
      label: 'Contacted',
      value: `${metrics.contacted}`,
      note: `${metrics.attempt2_share_pct}% on 2nd attempt`,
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
      tone: metrics.rescued_pct >= 70 ? 'text-[#1E5640]' : 'text-[#8A5A1A]',
    },
    {
      label: 'Freight saved',
      value: `₹${metrics.estimated_rto_saved_inr.toLocaleString('en-IN')}`,
      note: 'at ₹175 per order',
    },
    {
      label: 'Median time',
      value: metrics.median_resolve_minutes !== null ? `${metrics.median_resolve_minutes}m` : '—',
      note: 'goal under 2 hrs',
    },
    {
      label: 'Cost / rescue',
      value: `₹${metrics.cost_per_rescued_inr.toFixed(2)}`,
      note: 'budget ₹10.00 max',
      tone: metrics.cost_per_rescued_inr <= 10 ? 'text-[#1E5640]' : 'text-[#9E2A2B]',
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 border-b border-[#E4E2DC] bg-white divide-y md:divide-y-0 md:divide-x divide-[#ECEAE4]">
      {stats.map((s) => (
        <div key={s.label} className="px-4 py-2.5">
          <div className="text-[11px] text-[#666E68]">{s.label}</div>
          <div className={`text-[19px] font-semibold leading-tight tracking-[-0.01em] mt-0.5 ${s.tone || 'text-[#1C1F1D]'}`}>
            {s.value}
          </div>
          <div className="text-[11px] text-[#7D847E] truncate mt-0.5">{s.note}</div>
        </div>
      ))}
    </div>
  );
};
