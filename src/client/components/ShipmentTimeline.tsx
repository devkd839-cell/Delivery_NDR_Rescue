import React, { useEffect, useState } from 'react';
import { api } from '../api';
import type { Conversation, TimelineEvent, VoiceCallRecord } from '../types';

const EVENT_LABELS: Record<string, string> = {
  conversation_started: 'Sent first message',
  customer_replied: 'Customer replied',
  agent_replied: 'Replied',
  confirmation_requested: 'Asked to confirm',
  pincode_checked: 'Checked pincode',
  pincode_rejected: 'Pincode rejected',
  pincode_verified: 'Pincode verified',
  tms_write_started: 'Updating TMS',
  tms_write_succeeded: 'Saved to TMS',
  tms_write_synced: 'Saved to TMS',
  tms_write_deduplicated: 'Duplicate skipped',
  tms_write_failed: 'TMS update failed',
  tms_retry: 'Retrying TMS',
  reminder_sent: 'Sent reminder',
  escalated_human: 'Passed to desk',
  human_takeover_started: 'Took over chat',
  human_takeover_released: 'Resumed auto-reply',
  human_ops_replied: 'Desk replied',
  opt_out_recorded: 'Customer opted out',
  voice_fallback_queued: 'Call queued',
  closed_polite: 'Closed politely',
  no_promise_triggered: 'Blocked discount promise',
};

function humanEventLabel(eventType: string) {
  return EVENT_LABELS[eventType] || eventType.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function relativeTime(iso: string) {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function dotColor(actor: string) {
  switch (actor) {
    case 'tms':
      return 'bg-[#2C6E57]';
    case 'human_ops':
      return 'bg-[#7A5E3E]';
    case 'customer':
      return 'bg-[#3C6E9C]';
    default:
      return 'bg-[#9A978F]';
  }
}

function nextDeliveryDayLabel(): string {
  const now = new Date();
  const next = new Date(now.getTime() + 86_400_000);
  if (next.getDay() === 0) next.setDate(next.getDate() + 1); // skip Sunday
  return next.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

export const ShipmentTimeline: React.FC<{
  conversation: Conversation | null;
  timeline: TimelineEvent[];
  voiceCalls: VoiceCallRecord[];
}> = ({ conversation, timeline, voiceCalls }) => {
  const [copiedKey, setCopiedKey] = useState(false);
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  // Quick pincode lookup state
  const [pinOpen, setPinOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinResult, setPinResult] = useState<string | null>(null);
  const [pinOk, setPinOk] = useState<boolean | null>(null);

  const noteStorageKey = conversation ? `dellivery_desk_note_${conversation.awb}` : '';

  useEffect(() => {
    if (!noteStorageKey) {
      setNote('');
      return;
    }
    try {
      setNote(localStorage.getItem(noteStorageKey) || '');
    } catch {
      setNote('');
    }
    setPinInput(conversation?.ndr_payload.address.pincode || '');
    setPinResult(null);
    setPinOk(null);
  }, [noteStorageKey, conversation?.ndr_payload.address.pincode]);

  if (!conversation) {
    return (
      <aside className="border-l border-[#E5E0D6] bg-[#F8F6F1] p-5 text-[13px] text-[#838179]">
        Order details and history appear here once you open a thread.
      </aside>
    );
  }

  const saveNote = (value: string) => {
    setNote(value);
    try {
      if (value.trim()) localStorage.setItem(noteStorageKey, value);
      else localStorage.removeItem(noteStorageKey);
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 1200);
    } catch {
      // ignore storage errors
    }
  };

  const runPinCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pinInput.trim();
    if (!clean) return;
    try {
      const res = await api.checkPincode(clean);
      setPinOk(res.serviceable);
      setPinResult(
        res.serviceable
          ? `${res.city || 'Serviceable'}${res.hub ? ` · Hub ${res.hub}` : ''}${res.cod_allowed ? ' · COD OK' : ''}`
          : res.reason || 'Not serviceable',
      );
    } catch {
      setPinOk(false);
      setPinResult('Could not verify right now.');
    }
  };

  const copyKey = async () => {
    if (!conversation.last_idempotency_key) return;
    try {
      await navigator.clipboard.writeText(conversation.last_idempotency_key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const itemNames = conversation.ndr_payload.items.map((i) => `${i.name} ×${i.qty}`).join(', ');

  return (
    <aside className="border-l border-[#E5E0D6] bg-[#F8F6F1] flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3.5 border-b border-[#ECE7DD] bg-[#FCFBF8] space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-[15px] font-medium text-[#22241F]">Order note</h3>
          <span className="text-[10.5px] text-[#838179]">Next run: {nextDeliveryDayLabel()}</span>
        </div>
        <div className="text-[13.5px] font-medium text-[#2F312B]">{itemNames || 'Order parcel'}</div>
        <div className="text-xs text-[#66655D] leading-relaxed">
          {conversation.ndr_payload.courier_remark}
          <br />
          {conversation.ndr_payload.address.city}, {conversation.ndr_payload.address.pincode}
        </div>

        {/* Inline quick pincode check */}
        <div className="pt-1 border-t border-[#F0ECE3]">
          <button
            type="button"
            onClick={() => setPinOpen((o) => !o)}
            className="text-[11px] font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
          >
            {pinOpen ? 'Hide pincode check' : 'Check a pincode'}
          </button>
          {pinOpen && (
            <form onSubmit={runPinCheck} className="mt-1.5 space-y-1">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="6-digit pincode"
                  className="flex-1 min-w-0 font-mono text-xs px-2 py-1 rounded border border-[#DCD6CA] bg-white focus:outline-none focus:border-[#1B4D3E]"
                />
                <button
                  type="submit"
                  className="text-[11px] px-2.5 py-1 rounded bg-[#1B4D3E] text-white hover:bg-[#143B2F] cursor-pointer"
                >
                  Check
                </button>
              </div>
              {pinResult && (
                <p className={`text-[11px] ${pinOk ? 'text-[#1B4D3E]' : 'text-[#A63A2E]'}`}>{pinResult}</p>
              )}
            </form>
          )}
        </div>

        {/* Private internal desk handoff note (never sent to customer) */}
        <div className="pt-2 border-t border-[#F0ECE3] space-y-1">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-medium text-[#6B572A]">Internal handoff note</span>
            {noteSaved && <span className="text-[#1B4D3E]">Saved</span>}
          </div>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => saveNote(e.target.value)}
            placeholder="Private note for next shift (e.g. call after 6 PM)…"
            className="w-full text-xs px-2.5 py-1.5 rounded-md border border-[#E6D9B8] bg-[#FCF6E6] text-[#3B3220] placeholder:text-[#9D8D6A] resize-none focus:outline-none focus:border-[#B89A58]"
          />
        </div>

        {conversation.last_idempotency_key && (
          <div className="pt-1.5 flex items-center justify-between gap-2 text-[11px] border-t border-[#F0ECE3]">
            <span className="font-mono text-[#6C6B63] truncate" title={conversation.last_idempotency_key}>
              {conversation.last_idempotency_key.slice(0, 22)}…
            </span>
            <button
              type="button"
              onClick={() => void copyKey()}
              className="text-[#1B4D3E] font-medium hover:underline underline-offset-2 shrink-0 cursor-pointer"
            >
              {copiedKey ? 'Copied!' : 'Copy key'}
            </button>
          </div>
        )}

        <div className="text-[11px] text-[#8A8880]">
          {conversation.whatsapp_messages_sent} messages · {conversation.llm_calls} model calls
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
        {voiceCalls.length > 0 && (
          <div className="rounded-lg border border-[#D4E0D8] bg-[#EDF4EF] p-3 space-y-1">
            <div className="text-xs font-semibold text-[#1B4D3E]">Call queued ({voiceCalls.length})</div>
            <p className="text-xs text-[#394A40] leading-relaxed">{voiceCalls[0].script_text}</p>
            <div className="text-[10.5px] text-[#66786D]">
              {voiceCalls[0].script_lang} · {voiceCalls[0].status}
            </div>
          </div>
        )}

        <h4 className="text-xs font-semibold text-[#66655D]">What happened</h4>
        <ol className="relative border-l border-[#DFDAD0] ml-1.5 space-y-3.5 pb-2">
          {timeline.map((ev) => (
            <li key={ev.id} className="ml-3.5">
              <span className={`absolute -left-[4.5px] mt-1.5 w-2 h-2 rounded-full ring-2 ring-[#F8F6F1] ${dotColor(ev.actor)}`} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#282A24]" title={ev.event_type}>
                  {humanEventLabel(ev.event_type)}
                </span>
                <span
                  className="text-[10.5px] text-[#8C8A82] shrink-0 num-tabular"
                  title={new Date(ev.created_at).toLocaleString('en-IN')}
                >
                  {relativeTime(ev.created_at)}
                </span>
              </div>
              <p className="text-xs text-[#5E5D55] mt-0.5 leading-snug">{ev.summary}</p>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
};
