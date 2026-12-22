import React from 'react';
import { CheckCircle2, Clock, IndianRupee, MessageSquare, ShieldAlert, TrendingUp } from 'lucide-react';
import type { OpsMetrics } from '../types';

export const OpsMetricsBar: React.FC<{ metrics: OpsMetrics | null }> = ({ metrics }) => {
  if (!metrics) return null;

  const cards = [
    {
      label: 'Contacted',
      value: `${metrics.contacted}`,
      sub: `${metrics.attempt2_share_pct}% Attempt 2`,
      icon: MessageSquare,
      accent: 'text-[#0F6B4B]',
    },
    {
      label: 'Resolved',
      value: `${metrics.resolved}`,
      sub: `${metrics.awaiting_reply} awaiting · ${metrics.escalated_human} desk`,
      icon: CheckCircle2,
      accent: 'text-[#1D4E89]',
    },
    {
      label: 'Rescued %',
      value: `${metrics.rescued_pct}%`,
      sub: `${metrics.rescued} rescued / ${metrics.rto_confirmed} RTO`,
      icon: TrendingUp,
      accent: metrics.rescued_pct >= 70 ? 'text-[#0F6B4B]' : 'text-[#9A5B13]',
    },
    {
      label: 'RTO Avoided',
      value: `₹${metrics.estimated_rto_saved_inr.toLocaleString('en-IN')}`,
      sub: 'avg ₹175 freight saved/order',
      icon: IndianRupee,
      accent: 'text-[#0F6B4B]',
    },
    {
      label: 'Median Resolve',
      value: metrics.median_resolve_minutes !== null ? `${metrics.median_resolve_minutes}m` : '—',
      sub: 'target < 120 min',
      icon: Clock,
      accent: 'text-[#17211C]',
    },
    {
      label: 'Cost / Rescue',
      value: `₹${metrics.cost_per_rescued_inr.toFixed(2)}`,
      sub: 'ceiling ₹10.00 (finance)',
      icon: ShieldAlert,
      accent: metrics.cost_per_rescued_inr <= 10 ? 'text-[#0F6B4B]' : 'text-[#B42318]',
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 px-4 py-3 border-b border-[#DFE4DE] bg-white">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className="rounded-lg border border-[#E6EBE5] bg-[#FAFBF9] px-3 py-2 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-[11px] font-medium text-[#5B6B62]">
              <span>{c.label}</span>
              <Icon className="w-3.5 h-3.5 opacity-70" />
            </div>
            <div className={`text-lg font-semibold tracking-tight mt-0.5 ${c.accent}`}>{c.value}</div>
            <div className="text-[10px] text-[#73827A] truncate">{c.sub}</div>
          </div>
        );
      })}
    </div>
  );
};
