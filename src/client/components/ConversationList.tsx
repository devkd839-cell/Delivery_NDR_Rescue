import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { Conversation } from '../types';

const STATUS_META: Record<string, { label: string; dot: string; text: string }> = {
  active: { label: 'Open', dot: 'bg-[#3C6E9C]', text: 'text-[#315B82]' },
  awaiting_confirmation: { label: 'Confirming', dot: 'bg-[#B87D3B]', text: 'text-[#8C5B24]' },
  reminder_sent: { label: 'Reminded', dot: 'bg-[#B85D3B]', text: 'text-[#964729]' },
  resolved_rescued: { label: 'Saved', dot: 'bg-[#2C6E57]', text: 'text-[#1B4D3E]' },
  resolved_rto: { label: 'RTO', dot: 'bg-[#A63A2E]', text: 'text-[#8E2F25]' },
  escalated_human: { label: 'With desk', dot: 'bg-[#7A5E3E]', text: 'text-[#664D31]' },
  opted_out: { label: 'Stopped', dot: 'bg-[#8C8A82]', text: 'text-[#63615B]' },
  closed_polite: { label: 'Closed', dot: 'bg-[#9C9991]', text: 'text-[#63615B]' },
};

const LANG_LABEL: Record<string, string> = {
  en: 'EN',
  hinglish: 'Hinglish',
  hi: 'हिंदी',
  ta: 'தமிழ்',
};

const REASON_SHORT: Record<string, string> = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Wrong address',
  FUTURE_DELIVERY_REQUESTED: 'Later date',
  CUSTOMER_REFUSED: 'Refused',
  COD_NOT_READY: 'Cash not ready',
};

const AVATAR_SWATCHES = [
  'bg-[#E4ECE7] text-[#1B4D3E]',
  'bg-[#F4E7DF] text-[#8E4326]',
  'bg-[#EFEAD9] text-[#6B572A]',
  'bg-[#E4E8EE] text-[#35506B]',
  'bg-[#EDE4E7] text-[#6E3B4A]',
  'bg-[#E9EAE0] text-[#4E5734]',
];

export function customerInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export function customerSwatch(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_SWATCHES[Math.abs(hash) % AVATAR_SWATCHES.length];
}

function relativeTime(iso: string) {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.round(diffHr / 24)}d`;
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
  const [onlyAttempt2, setOnlyAttempt2] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Press "/" anywhere outside an input to jump right into queue search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const visible = onlyAttempt2 ? conversations.filter((c) => c.attempt_no >= 2) : conversations;
  const attempt2Count = conversations.filter((c) => c.attempt_no >= 2).length;

  const hasFilters =
    onlyAttempt2 ||
    filters.status !== 'all' ||
    filters.reason !== 'all' ||
    filters.language !== 'all' ||
    filters.brand !== 'all' ||
    Boolean(filters.search.trim());

  const handleReset = () => {
    setOnlyAttempt2(false);
    onResetFilters();
  };

  const handleSweep = async () => {
    setSweeping(true);
    try {
      await onRunReminders();
    } finally {
      setSweeping(false);
    }
  };

  return (
    <aside className="flex flex-col border-r border-[#E5E0D6] bg-[#FCFBF8] h-full overflow-hidden">
      <div className="p-3.5 border-b border-[#ECE7DD] space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#22241F]">
            Today’s queue <span className="font-normal text-[#838179]">· {visible.length}</span>
          </span>
          <div className="flex items-center gap-2.5">
            {hasFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] text-[#6C6B63] hover:text-[#22241F] underline underline-offset-2 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleSweep}
              disabled={sweeping}
              title="Send one gentle reminder to quiet threads"
              className="text-[11px] font-medium text-[#1B4D3E] hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer"
            >
              {sweeping ? 'Sending…' : 'Send reminders'}
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#908E86] absolute left-2.5 top-[9px]" />
          <input
            ref={searchRef}
            type="text"
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="Search name, AWB, city  ( / )"
            className="w-full pl-8 pr-3 py-1.5 text-[13px] rounded-lg border border-[#E0DBD0] bg-white placeholder:text-[#9D9A92] focus:outline-none focus:border-[#1B4D3E] transition-colors"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={filters.status}
            onChange={(e) => onFilterChange({ status: e.target.value })}
            className="text-xs px-2 py-1.5 rounded-md border border-[#E0DBD0] bg-white text-[#353730] focus:outline-none focus:border-[#1B4D3E]"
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
            className="text-xs px-2 py-1.5 rounded-md border border-[#E0DBD0] bg-white text-[#353730] focus:outline-none focus:border-[#1B4D3E]"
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
            className="text-xs px-2 py-1.5 rounded-md border border-[#E0DBD0] bg-white text-[#353730] focus:outline-none focus:border-[#1B4D3E]"
          >
            <option value="all">Any language</option>
            <option value="en">English</option>
            <option value="hinglish">Hinglish</option>
            <option value="hi">Hindi (हिंदी)</option>
            <option value="ta">Tamil (தமிழ்)</option>
          </select>
          <select
            value={filters.brand}
            onChange={(e) => onFilterChange({ brand: e.target.value })}
            className="text-xs px-2 py-1.5 rounded-md border border-[#E0DBD0] bg-white text-[#353730] focus:outline-none focus:border-[#1B4D3E]"
          >
            <option value="all">Any brand</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {/* One-click focus toggle for urgent 2nd-attempt parcels */}
        <label className="flex items-center justify-between text-[11.5px] text-[#5E5D55] pt-0.5 cursor-pointer select-none">
          <span className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={onlyAttempt2}
              onChange={(e) => setOnlyAttempt2(e.target.checked)}
              className="accent-[#B85D3B] rounded cursor-pointer"
            />
            <span>Focus on 2nd-try parcels</span>
          </span>
          <span className="text-[#B85D3B] font-medium num-tabular">{attempt2Count} urgent</span>
        </label>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#F0ECE3]">
        {visible.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-[13px] font-medium text-[#3B3D36]">Quiet here right now</p>
            <p className="text-xs text-[#838179]">No deliveries match those filters.</p>
            {hasFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="mt-1 text-xs font-medium text-[#1B4D3E] underline underline-offset-2 cursor-pointer"
              >
                Show every conversation
              </button>
            )}
          </div>
        ) : (
          visible.map((c) => {
            const st = STATUS_META[c.status] || { label: c.status, dot: 'bg-gray-400', text: 'text-gray-600' };
            const isSelected = c.id === selectedId;
            return (
              <button
                key={c.id}
                onClick={() => onSelect(c.id)}
                className={`w-full text-left px-3.5 py-3 transition-colors duration-150 cursor-pointer flex items-start gap-2.5 ${
                  isSelected
                    ? 'bg-[#F0F4F0] border-l-[3px] border-l-[#1B4D3E]'
                    : 'hover:bg-[#F7F4EE] border-l-[3px] border-l-transparent'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[11px] font-semibold mt-0.5 ${customerSwatch(
                    c.ndr_payload.customer.name,
                  )}`}
                >
                  {customerInitials(c.ndr_payload.customer.name)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[#22241F] truncate">
                      {c.ndr_payload.customer.name}
                    </span>
                    <span className="text-[11px] text-[#8E8C84] shrink-0 num-tabular">
                      {relativeTime(c.updated_at)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5 text-xs text-[#5E5D55]">
                    <span className="truncate">
                      {c.brand} · {REASON_SHORT[c.reason_code] || c.reason_code}
                    </span>
                    <span className="shrink-0 num-tabular text-[#4A4942]">₹{c.ndr_payload.cod_amount}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
                    <span className={`inline-flex items-center gap-1.5 font-medium ${st.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                      {c.takeover_active && <span className="text-[#7A5E3E] font-normal">· manual</span>}
                    </span>
                    <span className="text-[#85837B] shrink-0">
                      {c.attempt_no >= 2 && <span className="text-[#B85D3B] font-medium">2nd try · </span>}
                      {LANG_LABEL[c.language] || c.language}
                    </span>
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
