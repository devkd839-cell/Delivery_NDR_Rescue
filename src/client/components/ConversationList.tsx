import React, { useState } from 'react';
import { Search } from 'lucide-react';
import type { Conversation } from '../types';

const STATUS_META: Record<string, { label: string; dot: string; text: string }> = {
  active: { label: 'Open', dot: 'bg-[#3B6EA5]', text: 'text-[#315C8A]' },
  awaiting_confirmation: { label: 'Confirming', dot: 'bg-[#B7791F]', text: 'text-[#8A5A1A]' },
  reminder_sent: { label: 'Reminded', dot: 'bg-[#C05621]', text: 'text-[#9C4221]' },
  resolved_rescued: { label: 'Saved', dot: 'bg-[#1E5640]', text: 'text-[#1E5640]' },
  resolved_rto: { label: 'RTO', dot: 'bg-[#9E2A2B]', text: 'text-[#9E2A2B]' },
  escalated_human: { label: 'With desk', dot: 'bg-[#6E5A3E]', text: 'text-[#6E5A3E]' },
  opted_out: { label: 'Stopped', dot: 'bg-[#7A7F7B]', text: 'text-[#5A615C]' },
  closed_polite: { label: 'Closed', dot: 'bg-[#8C918D]', text: 'text-[#5A615C]' },
};

const LANG_LABEL: Record<string, string> = {
  en: 'English',
  hinglish: 'Hinglish',
  hi: 'Hindi',
  ta: 'Tamil',
};

const REASON_SHORT: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Wrong address',
  FUTURE_DELIVERY_REQUESTED: 'Later date',
  CUSTOMER_REFUSED: 'Refused / not ordered',
  COD_NOT_READY: 'Cash not ready',
};

function relativeTime(iso: string) {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.round(diffHr / 24)}d`;
}

function maskPhone(p: string) {
  return p.length >= 4 ? `•••• ${p.slice(-4)}` : p;
}

interface Props {
  conversations: Conversation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  filters: { status: string; reason: string; language: string; brand: string; search: string };
  onFilterChange: (patch: Partial<Props['filters']>) => void;
  onResetFilters: () => void;
  onRunReminders: () => Promise<void>;
  brands: string[];
}

export const ConversationList: React.FC<Props> = ({
  conversations,
  selectedId,
  onSelect,
  filters,
  onFilterChange,
  onResetFilters,
  onRunReminders,
  brands,
}) => {
  const [sweeping, setSweeping] = useState(false);

  const hasFilters =
    filters.status !== 'all' ||
    filters.reason !== 'all' ||
    filters.language !== 'all' ||
    filters.brand !== 'all' ||
    Boolean(filters.search.trim());

  const handleSweep = async () => {
    setSweeping(true);
    try {
      await onRunReminders();
    } finally {
      setSweeping(false);
    }
  };

  return (
    <aside className="flex flex-col border-r border-[#E4E2DC] bg-white h-full overflow-hidden">
      <div className="p-3 border-b border-[#ECEAE4] space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#1C1F1D]">
            Queue <span className="font-normal text-[#7D847E]">({conversations.length})</span>
          </span>
          <div className="flex items-center gap-2.5">
            {hasFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-[11px] text-[#5A615C] hover:text-[#1C1F1D] underline underline-offset-2 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleSweep}
              disabled={sweeping}
              title="Send a single follow-up reminder to quiet threads"
              className="text-[11px] text-[#1E5640] hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer"
            >
              {sweeping ? 'Sending…' : 'Send reminders'}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#888F8A] absolute left-2.5 top-2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="Find AWB, brand, or city"
            className="w-full pl-8 pr-2.5 py-1.5 text-[13px] rounded border border-[#DFDDD6] bg-[#FAF9F6] placeholder:text-[#929894] focus:outline-none focus:border-[#1E5640]"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={filters.status}
            onChange={(e) => onFilterChange({ status: e.target.value })}
            className="text-xs px-2 py-1 rounded border border-[#DFDDD6] bg-white text-[#2F3531] focus:outline-none focus:border-[#1E5640]"
          >
            <option value="all">Any status</option>
            <option value="resolved_rescued">Saved</option>
            <option value="escalated_human">With desk</option>
            <option value="awaiting_confirmation">Confirming</option>
            <option value="reminder_sent">Reminded</option>
            <option value="active">Open</option>
            <option value="resolved_rto">RTO</option>
            <option value="opted_out">Stopped</option>
            <option value="closed_polite">Closed</option>
          </select>
          <select
            value={filters.reason}
            onChange={(e) => onFilterChange({ reason: e.target.value })}
            className="text-xs px-2 py-1 rounded border border-[#DFDDD6] bg-white text-[#2F3531] focus:outline-none focus:border-[#1E5640]"
          >
            <option value="all">Any reason</option>
            <option value="CUSTOMER_NOT_REACHABLE">Unreachable</option>
            <option value="ADDRESS_ISSUE">Wrong address</option>
            <option value="COD_NOT_READY">Cash not ready</option>
            <option value="FUTURE_DELIVERY_REQUESTED">Later date</option>
            <option value="CUSTOMER_REFUSED">Refused</option>
          </select>
          <select
            value={filters.language}
            onChange={(e) => onFilterChange({ language: e.target.value })}
            className="text-xs px-2 py-1 rounded border border-[#DFDDD6] bg-white text-[#2F3531] focus:outline-none focus:border-[#1E5640]"
          >
            <option value="all">Any language</option>
            <option value="en">English</option>
            <option value="hinglish">Hinglish</option>
            <option value="hi">Hindi</option>
            <option value="ta">Tamil</option>
          </select>
          <select
            value={filters.brand}
            onChange={(e) => onFilterChange({ brand: e.target.value })}
            className="text-xs px-2 py-1 rounded border border-[#DFDDD6] bg-white text-[#2F3531] focus:outline-none focus:border-[#1E5640]"
          >
            <option value="all">Any brand</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#F0EEE9]">
        {conversations.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-[13px] text-[#666E68]">Nothing matches those filters.</p>
            {hasFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-xs text-[#1E5640] underline underline-offset-2 cursor-pointer"
              >
                Show everything
              </button>
            )}
          </div>
        ) : (
          conversations.map((c) => {
            const st = STATUS_META[c.status] || { label: c.status, dot: 'bg-gray-400', text: 'text-gray-600' };
            const isSelected = c.id === selectedId;
            return (
              <button
                key={c.id}
                onClick={() => onSelect(c.id)}
                className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#F1F5F2] border-l-2 border-l-[#1E5640]'
                    : 'hover:bg-[#FAF9F6] border-l-2 border-l-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#1C1F1D] truncate">
                    {c.ndr_payload.customer.name}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0 ${st.text}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 mt-0.5 text-xs text-[#5A615C]">
                  <span className="truncate">
                    {c.brand} · {REASON_SHORT[c.reason_code] || c.reason_code}
                  </span>
                  <span className="shrink-0">₹{c.ndr_payload.cod_amount}</span>
                </div>

                <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[#7D847E]">
                  <span className="font-mono truncate">{c.awb}</span>
                  <span className="shrink-0">
                    {c.attempt_no >= 2 ? '2nd try · ' : ''}
                    {LANG_LABEL[c.language] || c.language} · {relativeTime(c.updated_at)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-[#8D948E]">
                  <span className="truncate">
                    {c.ndr_payload.address.city} · {maskPhone(c.ndr_payload.customer.phone)}
                  </span>
                  {c.takeover_active && <span className="text-[#6E5A3E] font-medium">Manual</span>}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
