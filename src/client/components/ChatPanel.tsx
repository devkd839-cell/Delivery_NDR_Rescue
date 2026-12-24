import React, { useEffect, useRef, useState } from 'react';
import { customerInitials, customerSwatch } from './ConversationList';
import type { ChatMessage, Conversation } from '../types';

interface Props {
  conversation: Conversation | null;
  messages: ChatMessage[];
  operatorName: string;
  onSendCustomer: (text: string) => Promise<void>;
  onSendOps: (text: string) => Promise<void>;
  onToggleTakeover: (active: boolean) => Promise<void>;
  onTriggerVoice: () => void;
}

function fmtTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function fmtDay(iso: string) {
  try {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Today';
    const yest = new Date(today.getTime() - 86_400_000);
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

function quickChipsFor(conv: Conversation, mode: 'customer' | 'ops'): string[] {
  if (mode === 'ops') {
    return [
      'Hi, calling in from Dellivery Gurugram desk — I will personally make sure this gets sorted.',
      'Noted the landmark for our rider. Which 2-hour window works best tomorrow?',
      'Sorry for the missed attempt. Flagging this parcel for our next dispatch run.',
    ];
  }
  switch (conv.reason_code) {
    case 'ADDRESS_ISSUE':
      return ['Flat 302, Shanti Apartments, SBI ATM ke paas, pincode 41102', 'Sorry, 411021 hai', 'Haan sahi hai', 'STOP'];
    case 'COD_NOT_READY':
      return ['UPI link bhej do', 'kal shaam ko bhej do', '10% discount do', 'STOP'];
    case 'CUSTOMER_REFUSED':
      return ['I did not order this, cancel please', 'kal dopahar ko bhej do', 'Haan sahi hai', 'STOP'];
    default:
      return ['kal shaam ko bhej do', 'Haan sahi hai', '10% discount do', 'STOP'];
  }
}

export const ChatPanel: React.FC<Props> = ({
  conversation,
  messages,
  operatorName,
  onSendCustomer,
  onSendOps,
  onToggleTakeover,
  onTriggerVoice,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showMasked, setShowMasked] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id]);

  if (!conversation) {
    return (
      <section className="flex flex-col items-center justify-center chat-surface text-center px-8 gap-2">
        <p className="font-display text-lg text-[#2E302A]">Pick a delivery to catch up</p>
        <p className="text-[13.5px] text-[#6E6C64] max-w-xs leading-relaxed">
          Read the customer’s thread, step in personally when needed, or test replies in any language.
        </p>
      </section>
    );
  }

  const mode = conversation.takeover_active ? 'ops' : 'customer';
  const chips = quickChipsFor(conversation, mode);
  const customerFirst = conversation.ndr_payload.customer.name.trim().split(/\s+/)[0] || 'Customer';
  const repFirst = operatorName.split(' (')[0];

  const sendText = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      if (mode === 'ops') {
        await onSendOps(clean);
      } else {
        await onSendCustomer(clean);
      }
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendText(draft);
  };

  const copyAwb = async () => {
    try {
      await navigator.clipboard.writeText(conversation.awb);
      setCopiedAwb(true);
      setTimeout(() => setCopiedAwb(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <section className="flex flex-col h-full overflow-hidden bg-[#FCFBF8]">
      {/* Header */}
      <header className="px-4 py-3 border-b border-[#E5E0D6] bg-[#FCFBF8] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-xs font-semibold ${
              showMasked ? 'bg-[#ECE9E1] text-[#6C6B63]' : customerSwatch(conversation.ndr_payload.customer.name)
            }`}
          >
            {showMasked ? '•' : customerInitials(conversation.ndr_payload.customer.name)}
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2 className="font-display text-[17px] font-medium text-[#22241F] truncate">
                {showMasked
                  ? `${customerFirst[0]?.toUpperCase() || 'C'}*** (hidden)`
                  : conversation.ndr_payload.customer.name}
              </h2>
              <button
                type="button"
                onClick={() => void copyAwb()}
                title="Click to copy AWB"
                className="font-mono text-[11px] text-[#7D7B73] hover:text-[#1B4D3E] transition-colors cursor-pointer"
              >
                {copiedAwb ? 'Copied AWB' : conversation.awb}
              </button>
            </div>
            <p className="text-xs text-[#6C6B63] truncate" title={conversation.ndr_payload.courier_remark}>
              {conversation.brand} · {conversation.ndr_payload.address.city} · ₹{conversation.ndr_payload.cod_amount} COD
              {conversation.tms_write_status === 'synced' && (
                <span className="text-[#1B4D3E] font-medium"> · Saved to TMS</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasked((s) => !s)}
            className={`text-xs px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
              showMasked
                ? 'border-[#1B4D3E] bg-[#ECF2EE] text-[#1B4D3E]'
                : 'border-[#DFDAD0] bg-white text-[#41423B] hover:bg-[#F5F2EC]'
            }`}
          >
            {showMasked ? 'Show PII' : 'Hide PII'}
          </button>

          <button
            type="button"
            onClick={onTriggerVoice}
            disabled={conversation.opt_out}
            className="text-xs px-2.5 py-1.5 rounded-md border border-[#DFDAD0] bg-white text-[#41423B] hover:bg-[#F5F2EC] disabled:opacity-40 transition-colors cursor-pointer"
          >
            Queue call
          </button>

          <button
            type="button"
            onClick={() => onToggleTakeover(!conversation.takeover_active)}
            className={`text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              conversation.takeover_active
                ? 'bg-[#7A5E3E] text-white hover:bg-[#644C31]'
                : 'bg-[#1B4D3E] text-white hover:bg-[#143B2F]'
            }`}
          >
            {conversation.takeover_active ? 'Resume auto-reply' : 'Take over'}
          </button>
        </div>
      </header>

      {/* Quiet status notes */}
      {conversation.opt_out && (
        <div className="px-4 py-2 bg-[#ECEAE4] border-b border-[#E0DDD5] text-xs text-[#4F4E48]">
          {customerFirst} asked us to stop texting (STOP). Outreach is completely paused out of respect.
        </div>
      )}
      {conversation.takeover_active && !conversation.opt_out && (
        <div className="px-4 py-2 bg-[#F6EFE1] border-b border-[#E7DAC1] text-xs text-[#614C32]">
          You’re replying personally as {repFirst}. Auto-replies are paused until you hand this thread back.
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5 chat-surface">
        {messages.map((m, idx) => {
          const isCustomer = m.sender === 'customer';
          const isOps = m.sender === 'human_ops';
          const displayText = showMasked ? m.masked_text : m.text;
          const day = fmtDay(m.created_at);
          const prevDay = idx > 0 ? fmtDay(messages[idx - 1].created_at) : null;
          const showDay = day && day !== prevDay;
          const who = isCustomer
            ? showMasked
              ? 'Customer'
              : customerFirst
            : isOps
              ? (m.tag || repFirst).split(' (')[0]
              : 'Dellivery';

          return (
            <React.Fragment key={m.id}>
              {showDay && (
                <div className="flex justify-center my-2">
                  <span className="text-[11px] font-medium text-[#706E66] bg-[#FCFBF8]/90 px-3 py-0.5 rounded-full border border-[#E5E0D6]">
                    {day}
                  </span>
                </div>
              )}
              <div className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'} quiet-enter`}>
                <div
                  className={`max-w-[76%] px-3.5 py-2.5 bubble-shadow text-[14px] leading-relaxed ${
                    isCustomer
                      ? 'bg-white text-[#22241F] rounded-2xl rounded-bl-sm'
                      : isOps
                        ? 'bg-[#F8F0DF] text-[#352A1B] rounded-2xl rounded-br-sm'
                        : 'bg-[#E3EFE8] text-[#172C23] rounded-2xl rounded-br-sm'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{displayText}</p>
                  <div
                    className={`flex items-center justify-end gap-1.5 mt-1 text-[10.5px] num-tabular ${
                      isCustomer ? 'text-[#8C8A82]' : isOps ? 'text-[#8D7A5E]' : 'text-[#547566]'
                    }`}
                  >
                    <span>{who}</span>
                    <span>·</span>
                    <span>{fmtTime(m.created_at)}</span>
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
        {sending && mode === 'customer' && (
          <div className="flex justify-end quiet-enter">
            <div className="px-3.5 py-2 rounded-2xl rounded-br-sm bg-[#E3EFE8] text-[#4C6D5E] text-xs italic bubble-shadow">
              Dellivery is typing…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-[#E5E0D6] bg-[#FCFBF8] space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#7A7870]">
          <span>
            {mode === 'ops'
              ? `Writing as ${repFirst}`
              : conversation.opt_out
                ? 'Opted out — send a line below to verify the thread stays silent.'
                : `Try replying as ${customerFirst} (English, Hinglish, हिंदी, or தமிழ்)`}
          </span>
        </div>

        {!(conversation.opt_out && mode === 'ops') && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => (mode === 'ops' ? setDraft(chip) : void sendText(chip))}
                className="text-[11px] px-2.5 py-1 rounded-full border border-[#E0DBD0] bg-white hover:bg-[#F3EFE7] text-[#43443C] whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40"
              >
                {chip.length > 36 ? `${chip.slice(0, 34)}…` : chip}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            disabled={sending || (conversation.opt_out && mode === 'ops')}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              mode === 'ops' ? `Write a warm reply as ${repFirst}…` : `Reply as ${customerFirst}…`
            }
            className="flex-1 px-3.5 py-2 text-[13.5px] rounded-lg border border-[#DCD6CA] bg-white placeholder:text-[#9D9A92] focus:outline-none focus:border-[#1B4D3E] transition-colors"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || (conversation.opt_out && mode === 'ops')}
            className="px-4 py-2 rounded-lg text-[13px] font-medium bg-[#1B4D3E] text-white hover:bg-[#143B2F] disabled:opacity-40 transition-colors cursor-pointer"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </form>
    </section>
  );
};
