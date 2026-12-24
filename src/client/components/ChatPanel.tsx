import React, { useEffect, useRef, useState } from 'react';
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

function quickChipsFor(conv: Conversation, mode: 'customer' | 'ops'): string[] {
  if (mode === 'ops') {
    return [
      'Hi, calling in from Dellivery Gurugram desk — I will personally make sure this gets sorted.',
      'Noted the landmark for our rider. Which 2-hour window works best tomorrow?',
      'Sorry for the missed attempt. I am flagging this parcel for our next run.',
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
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id]);

  if (!conversation) {
    return (
      <section className="flex flex-col items-center justify-center bg-[#F2EFE9] text-center px-6 gap-1.5">
        <p className="text-[15px] font-medium text-[#2F3531]">Select a delivery from the left</p>
        <p className="text-[13px] text-[#6E7570] max-w-xs">
          Read the conversation, step in manually anytime, or test replies as the customer.
        </p>
      </section>
    );
  }

  const mode = conversation.takeover_active ? 'ops' : 'customer';
  const chips = quickChipsFor(conversation, mode);
  const customerFirst = conversation.ndr_payload.customer.name.trim().split(/\s+/)[0] || 'Customer';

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

  return (
    <section className="flex flex-col h-full overflow-hidden bg-white">
      {/* Header */}
      <header className="px-4 py-3 border-b border-[#E4E2DC] bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-[15px] font-semibold text-[#1C1F1D] truncate">
              {showMasked
                ? `${customerFirst[0]?.toUpperCase() || 'C'}*** (hidden)`
                : conversation.ndr_payload.customer.name}
            </h2>
            <span className="font-mono text-[11px] text-[#5A615C]">{conversation.awb}</span>
          </div>
          <p className="text-xs text-[#666E68] mt-0.5 truncate" title={conversation.ndr_payload.courier_remark}>
            {conversation.brand} · Attempt {conversation.attempt_no} · ₹{conversation.ndr_payload.cod_amount} COD ·{' '}
            {conversation.ndr_payload.address.city}
            {conversation.tms_write_status === 'synced' && (
              <span className="text-[#1E5640] font-medium"> · Saved to TMS</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasked((s) => !s)}
            className={`text-xs px-2.5 py-1.5 rounded border transition cursor-pointer ${
              showMasked
                ? 'border-[#1E5640] bg-[#EEF4F0] text-[#1E5640]'
                : 'border-[#DCDAD3] bg-white text-[#3F4641] hover:bg-[#F6F5F1]'
            }`}
          >
            {showMasked ? 'Show details' : 'Hide PII'}
          </button>

          <button
            type="button"
            onClick={onTriggerVoice}
            disabled={conversation.opt_out}
            className="text-xs px-2.5 py-1.5 rounded border border-[#DCDAD3] bg-white text-[#3F4641] hover:bg-[#F6F5F1] disabled:opacity-40 cursor-pointer"
          >
            Queue call
          </button>

          <button
            type="button"
            onClick={() => onToggleTakeover(!conversation.takeover_active)}
            className={`text-xs font-medium px-3 py-1.5 rounded transition cursor-pointer ${
              conversation.takeover_active
                ? 'bg-[#6E5A3E] text-white hover:bg-[#594831]'
                : 'bg-[#1E5640] text-white hover:bg-[#174432]'
            }`}
          >
            {conversation.takeover_active ? 'Resume auto-reply' : 'Take over'}
          </button>
        </div>
      </header>

      {/* Status notes */}
      {conversation.opt_out && (
        <div className="px-4 py-2 bg-[#F1F0EC] border-b border-[#E4E2DC] text-xs text-[#4C524E]">
          {customerFirst} asked us to stop messaging (STOP). Both automated and manual replies are paused.
        </div>
      )}
      {conversation.takeover_active && !conversation.opt_out && (
        <div className="px-4 py-2 bg-[#F7F1E3] border-b border-[#E8DEC8] text-xs text-[#5E4B32]">
          Manual mode — {conversation.takeover_agent || operatorName} is handling this chat. Auto-replies are paused.
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 chat-surface">
        {messages.map((m) => {
          const isCustomer = m.sender === 'customer';
          const isOps = m.sender === 'human_ops';
          const displayText = showMasked ? m.masked_text : m.text;
          const who = isCustomer
            ? showMasked
              ? 'Customer'
              : customerFirst
            : isOps
              ? m.tag || operatorName
              : 'Dellivery';

          return (
            <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
              <div className="text-[11px] text-[#7A7E78] mb-0.5 px-1">
                {who} · {fmtTime(m.created_at)}
              </div>
              <div
                className={`max-w-[76%] rounded-lg px-3.5 py-2 text-[14px] leading-snug border ${
                  isCustomer
                    ? 'bg-white text-[#1C1F1D] border-[#E4E1D9]'
                    : isOps
                      ? 'bg-[#F7F1E3] text-[#2F261A] border-[#E5D9BE]'
                      : 'bg-[#E5EFE9] text-[#172821] border-[#CEE0D5]'
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{displayText}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-[#E4E2DC] bg-[#FAF9F6] space-y-2">
        <div className="text-[11px] text-[#666E68]">
          {mode === 'ops'
            ? `Sending as ${operatorName}`
            : conversation.opt_out
              ? 'Opted out — send a test line to confirm no reply goes out.'
              : 'Test reply as customer (English, Hinglish, Hindi, or Tamil)'}
        </div>

        {!(conversation.opt_out && mode === 'ops') && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => (mode === 'ops' ? setDraft(chip) : void sendText(chip))}
                className="text-[11px] px-2.5 py-1 rounded border border-[#DFDDD6] bg-white hover:bg-[#F2F1EC] text-[#3F4641] whitespace-nowrap transition cursor-pointer disabled:opacity-40"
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
              mode === 'ops'
                ? `Write a reply as ${operatorName}…`
                : 'Type what the customer says…'
            }
            className="flex-1 px-3 py-2 text-[13px] rounded border border-[#D8D5CD] bg-white placeholder:text-[#969C98] focus:outline-none focus:border-[#1E5640]"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || (conversation.opt_out && mode === 'ops')}
            className="px-4 py-2 rounded text-[13px] font-medium bg-[#1E5640] text-white hover:bg-[#174432] disabled:opacity-40 cursor-pointer"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </form>
    </section>
  );
};
