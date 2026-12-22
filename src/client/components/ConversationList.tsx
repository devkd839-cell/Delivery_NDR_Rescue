import React from 'react';
import { Search, AlertTriangle, BellRing, RotateCcw } from 'lucide-react';
import type { Conversation } from '../types';

const STATUS_META: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-[#E8F1FD] text-[#1D4E89]' },
  awaiting_confirmation: { label: 'Confirming', cls: 'bg-[#FEF3C7] text-[#92400E]' },
  reminder_sent: { label: 'Reminder Sent', cls: 'bg-[#FFEDD5] text-[#9A3412]' },
  resolved_rescued: { label: 'Rescued', cls: 'bg-[#DCFCE7] text-[#166534]' },
  resolved_rto: { label: 'RTO', cls: 'bg-[#FEE2E2] text-[#991B1B]' },
  escalated_human: { label: 'Ops Desk', cls: 'bg-[#F3E8FF] text-[#6B21A8]' },
  opted_out: { label: 'STOP', cls: 'bg-[#E5E7EB] text-[#374151]' },
  closed_polite: { label: 'Closed', cls: 'bg-[#F3F4F6] text-[#4B5563]' },
};

const LANG_LABEL: Record<string, string> = {
  en: 'EN',
  hinglish: 'HG',
  hi: 'हिं',
  ta: 'தமிழ்',
};

const REASON_SHORT: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Not Reachable',
  ADDRESS_ISSUE: 'Address Issue',
  FUTURE_DELIVERY_REQUESTED: 'Future Delivery',
  CUSTOMER_REFUSED: 'Refused / Not Ordered',
  COD_NOT_READY: 'COD Not Ready',
};

const AVATAR_TONES = [
  'bg-[#E6F1EC] text-[#0F6B4B]',
  'bg-[#EEF2FF] text-[#3730A3]',
  'bg-[#FEF3C7] text-[#92400E]',
  'bg-[#FCE7F3] text-[#9D174D]',
  'bg-[#E0F2FE] text-[#075985]',
  'bg-[#F3E8FF] text-[#6B21A8]',
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

function relativeTime(iso: string) {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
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

function maskPhone(p: string) {
  return p.length >= 4 ? `••••••${p.slice(-4)}` : p;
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
  const [sweeping, setSweeping] = React.useState(false);

  const activeFilterCount =
    (filters.status !== 'all' ? 1 : 0) +
    (filters.reason !== 'all' ? 1 : 0) +
    (filters.language !== 'all' ? 1 : 0) +
    (filters.brand !== 'all' ? 1 : 0) +
    (filters.search.trim() ? 1 : 0);

  const handleSweep = async () => {
    setSweeping(true);
    try {
      await onRunReminders();
    } finally {
      setSweeping(false);
    }
  };

  return (
    <aside className="flex flex-col border-r border-[#DFE4DE] bg-white h-full overflow-hidden">
      <div className="p-3 border-b border-[#E6EBE5] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#17211C]">Rescue Queue</span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#EDF2EC] text-[#35453C]">
              {conversations.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={onResetFilters}
                title="Clear active filters"
                className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded text-[#0F6B4B] hover:bg-[#E8F4EE] cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" /> Reset ({activeFilterCount})
              </button>
            )}
            <button
              type="button"
              onClick={handleSweep}
              disabled={sweeping}
              title="Run single-reminder sweep on quiet threads"
              className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md border border-[#D8DFD7] bg-[#FAFBF9] hover:bg-[#F1F5F0] text-[#34443B] disabled:opacity-50 cursor-pointer"
            >
              <BellRing className="w-2.5 h-2.5 text-[#0F6B4B]" /> {sweeping ? 'Sweeping…' : 'Sweep'}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#73827A] absolute left-2.5 top-2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="Search AWB, brand, city…"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#D8DFD7] bg-[#FAFBF9] focus:outline-none focus:border-[#0F6B4B]"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={filters.status}
            onChange={(e) => onFilterChange({ status: e.target.value })}
            className="text-[11px] px-2 py-1 rounded border border-[#D8DFD7] bg-white text-[#2F3E36]"
          >
            <option value="all">All statuses</option>
            <option value="resolved_rescued">Rescued</option>
            <option value="escalated_human">Ops Desk</option>
            <option value="awaiting_confirmation">Confirming</option>
            <option value="reminder_sent">Reminder Sent</option>
            <option value="active">Active</option>
            <option value="resolved_rto">RTO</option>
            <option value="opted_out">STOP / Opt-out</option>
            <option value="closed_polite">Closed Polite</option>
          </select>
          <select
            value={filters.reason}
            onChange={(e) => onFilterChange({ reason: e.target.value })}
            className="text-[11px] px-2 py-1 rounded border border-[#D8DFD7] bg-white text-[#2F3E36]"
          >
            <option value="all">All reasons</option>
            <option value="CUSTOMER_NOT_REACHABLE">Not Reachable</option>
            <option value="ADDRESS_ISSUE">Address Issue</option>
            <option value="COD_NOT_READY">COD Not Ready</option>
            <option value="FUTURE_DELIVERY_REQUESTED">Future Delivery</option>
            <option value="CUSTOMER_REFUSED">Refused</option>
          </select>
          <select
            value={filters.language}
            onChange={(e) => onFilterChange({ language: e.target.value })}
            className="text-[11px] px-2 py-1 rounded border border-[#D8DFD7] bg-white text-[#2F3E36]"
          >
            <option value="all">All languages</option>
            <option value="en">English</option>
            <option value="hinglish">Hinglish</option>
            <option value="hi">Hindi (हिंदी)</option>
            <option value="ta">Tamil (தமிழ்)</option>
          </select>
          <select
            value={filters.brand}
            onChange={(e) => onFilterChange({ brand: e.target.value })}
            className="text-[11px] px-2 py-1 rounded border border-[#D8DFD7] bg-white text-[#2F3E36]"
          >
            <option value="all">All brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#EEF1ED]">
        {conversations.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-[#64746B]">No deliveries match those filters right now.</p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-[11px] font-medium px-2.5 py-1 rounded-md border border-[#CFD8CE] bg-white hover:bg-[#F3F6F2] text-[#0F6B4B] cursor-pointer"
              >
                Show all conversations
              </button>
            )}
          </div>
        ) : (
          conversations.map((c) => {
            const st = STATUS_META[c.status] || { label: c.status, cls: 'bg-gray-100 text-gray-700' };
            const isSelected = c.id === selectedId;
            return (
              <button
                key={c.id}
                onClick={() => onSelect(c.id)}
                className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#EDF5F1] border-l-[3px] border-l-[#0F6B4B]'
                    : 'hover:bg-[#F7F9F6] border-l-[3px] border-l-transparent'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-semibold mt-0.5 ${avatarTone(
                      c.ndr_payload.customer.name,
                    )}`}
                    title={c.ndr_payload.customer.name}
                  >
                    {getInitials(c.ndr_payload.customer.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#17211C] truncate">{c.awb}</span>
                      <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${st.cls}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between mt-0.5 gap-1">
                      <span className="text-xs font-medium text-[#2F3E36] truncate">{c.brand}</span>
                      <span className="text-[10px] text-[#5B6B62] shrink-0">₹{c.ndr_payload.cod_amount}</span>
                    </div>
                    <div className="flex items-center justify-between mt-1 gap-1">
                      <span className="text-[10px] text-[#6A7A71] truncate">
                        {REASON_SHORT[c.reason_code] || c.reason_code}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {c.attempt_no >= 2 && (
                          <span
                            title="Attempt 2 — one miss away from RTO"
                            className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1 py-0.5 rounded bg-[#FEF2F2] text-[#B42318]"
                          >
                            <AlertTriangle className="w-2.5 h-2.5" /> A{c.attempt_no}
                          </span>
                        )}
                        <span className="text-[9px] font-medium px-1 py-0.5 rounded bg-[#F0F3EF] text-[#3E4F46]">
                          {LANG_LABEL[c.language] || c.language}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-1 text-[10px] text-[#7D8C84]">
                      <span className="truncate">
                        {c.ndr_payload.address.city} · {maskPhone(c.ndr_payload.customer.phone)}
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5">
                        {c.takeover_active && <span className="text-[#6B21A8] font-medium">Desk active</span>}
                        <span>{relativeTime(c.updated_at)}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
