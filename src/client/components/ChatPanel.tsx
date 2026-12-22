import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  Eye,
  EyeOff,
  Headset,
  PhoneCall,
  Send,
  ShieldCheck,
  UserCheck,
  Bot,
  Ban,
  Sparkles,
} from 'lucide-react';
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
      'Hi, this is from Dellivery Gurugram desk — checking in personally so your parcel reaches you smoothly.',
      'I have noted your landmark for our rider. Could you confirm a good 2-hour window tomorrow?',
      'Sorry for the earlier miss! I am prioritizing this parcel on our next dispatch run.',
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
      <section className="flex flex-col items-center justify-center bg-[#F2F4F0] text-center px-6 gap-2">
        <div className="w-10 h-10 rounded-full bg-white border border-[#DCE3DB] flex items-center justify-center text-[#0F6B4B]">
          <Headset className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-[#2F3E36]">Pick a parcel from the queue</p>
        <p className="text-xs text-[#6B7B72] max-w-xs">
          Inspect the WhatsApp thread, test multilingual replies or guardrails, or step in from the ops desk anytime.
        </p>
      </section>
    );
  }

  const mode = conversation.takeover_active ? 'ops' : 'customer';
  const chips = quickChipsFor(conversation, mode);
  const customerFirst = conversation.ndr_payload.customer.name.trim().split(/\s+/)[0] || 'Customer';
  const customerInitial = customerFirst[0]?.toUpperCase() || 'C';
  const opsInitial = operatorName[0]?.toUpperCase() || 'F';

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
      {/* Chat Header */}
      <header className="px-4 py-2.5 border-b border-[#DFE4DE] bg-[#FBFDFB] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#E8F4EE] text-[#0F6B4B] flex items-center justify-center text-xs font-semibold shrink-0">
            {showMasked ? '•' : customerInitial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#17211C] truncate">
                {showMasked ? `${customerInitial}*** (Masked)` : conversation.ndr_payload.customer.name}
              </h2>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#EDF2EC] text-[#35453C]">
                {conversation.awb}
              </span>
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E8F4EE] text-[#0F6B4B]">
                {conversation.brand}
              </span>
            </div>
            <p className="text-[11px] text-[#63736A] mt-0.5 truncate" title={conversation.ndr_payload.courier_remark}>
              {conversation.reason_code.replace(/_/g, ' ')} · Attempt {conversation.attempt_no} · ₹
              {conversation.ndr_payload.cod_amount} COD · {conversation.ndr_payload.address.city}
              {conversation.tms_write_status === 'synced' && (
                <span className="ml-2 inline-flex items-center gap-0.5 text-[#0F6B4B] font-medium">
                  <ShieldCheck className="w-3 h-3" /> Synced to TMS
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasked((s) => !s)}
            title="Toggle PII-masked view (matches what LLM prompts and logs see)"
            className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border transition cursor-pointer ${
              showMasked
                ? 'border-[#0F6B4B] bg-[#E8F4EE] text-[#0F6B4B]'
                : 'border-[#D5DCD4] bg-white text-[#415047] hover:bg-[#F3F6F2]'
            }`}
          >
            {showMasked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showMasked ? 'PII Masked' : 'Mask PII'}
          </button>

          <button
            type="button"
            onClick={onTriggerVoice}
            disabled={conversation.opt_out}
            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[#D5DCD4] bg-white text-[#415047] hover:bg-[#F3F6F2] disabled:opacity-40 cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5" /> Voice Fallback
          </button>

          <button
            type="button"
            onClick={() => onToggleTakeover(!conversation.takeover_active)}
            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md transition cursor-pointer ${
              conversation.takeover_active
                ? 'bg-[#6B21A8] text-white hover:bg-[#581C87]'
                : 'bg-[#0F6B4B] text-white hover:bg-[#0B533A]'
            }`}
          >
            {conversation.takeover_active ? (
              <>
                <Bot className="w-3.5 h-3.5" /> Release to AI
              </>
            ) : (
              <>
                <Headset className="w-3.5 h-3.5" /> Take Over
              </>
            )}
          </button>
        </div>
      </header>

      {/* Banners */}
      {conversation.opt_out && (
        <div className="px-4 py-1.5 bg-[#F3F4F6] border-b border-[#E5E7EB] text-[11px] text-[#374151] flex items-center gap-1.5">
          <Ban className="w-3.5 h-3.5 text-[#6B7280]" />
          {customerFirst} replied STOP and is opted out in TMS. Automated and manual outreach are locked out of respect.
        </div>
      )}
      {conversation.takeover_active && !conversation.opt_out && (
        <div className="px-4 py-1.5 bg-[#F3E8FF] border-b border-[#E9D5FF] text-[11px] text-[#581C87] flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5" />
          Human takeover active ({conversation.takeover_agent || operatorName}). AI is paused — anything you send goes out personally from the desk.
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 chat-wallpaper">
        {messages.map((m) => {
          const isCustomer = m.sender === 'customer';
          const isOps = m.sender === 'human_ops';
          const displayText = showMasked ? m.masked_text : m.text;

          return (
            <div key={m.id} className={`flex items-end gap-1.5 ${isCustomer ? 'justify-start' : 'justify-end'}`}>
              {isCustomer && (
                <div className="w-5 h-5 rounded-full bg-white border border-[#DCE3DB] text-[9px] font-semibold text-[#3C4D43] flex items-center justify-center shrink-0 mb-0.5">
                  {showMasked ? '•' : customerInitial}
                </div>
              )}
              <div
                className={`max-w-[78%] rounded-xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.06)] text-[13px] leading-relaxed ${
                  isCustomer
                    ? 'bg-white text-[#17211C] rounded-bl-sm border border-[#E6EAE4]'
                    : isOps
                      ? 'bg-[#EEF2FF] text-[#1E1B4B] rounded-br-sm border border-[#C7D2FE]'
                      : 'bg-[#D9FDD3] text-[#111B21] rounded-br-sm border border-[#C3EBC0]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-0.5">
                  <span className="text-[10px] font-semibold opacity-70">
                    {isCustomer ? (showMasked ? 'Customer' : customerFirst) : isOps ? m.tag || operatorName : 'Dellivery Agent'}
                  </span>
                  {m.tag && !isOps && (
                    <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-black/5 text-[#2F3E36]">
                      {m.tag}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap break-words">{displayText}</p>
                <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-[#667781]">
                  <span>{fmtTime(m.created_at)}</span>
                  {!isCustomer && <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />}
                </div>
              </div>
              {!isCustomer && (
                <div
                  className={`w-5 h-5 rounded-full text-[9px] font-semibold flex items-center justify-center shrink-0 mb-0.5 ${
                    isOps ? 'bg-[#6B21A8] text-white' : 'bg-[#0F6B4B] text-white'
                  }`}
                  title={isOps ? operatorName : 'Dellivery Agent'}
                >
                  {isOps ? opsInitial : 'D'}
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-[#DFE4DE] bg-[#F7F9F6] space-y-2">
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#617268]">
          <span>
            {mode === 'ops'
              ? `Replying personally as ${operatorName} — logged in timeline`
              : conversation.opt_out
                ? 'Customer opted out — send a test message below to verify the agent stays completely silent'
                : 'Simulator mode: reply as the customer (EN / Hinglish / हिंदी / தமிழ்)'}
          </span>
        </div>

        {/* One-click human-friendly quick test / macro chips */}
        {!(conversation.opt_out && mode === 'ops') && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <Sparkles className="w-3 h-3 text-[#0F6B4B] shrink-0" />
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => (mode === 'ops' ? setDraft(chip) : void sendText(chip))}
                className="text-[10px] px-2 py-1 rounded-full border border-[#D4DDD3] bg-white hover:bg-[#EDF5F1] hover:border-[#0F6B4B]/40 text-[#33443B] whitespace-nowrap transition cursor-pointer disabled:opacity-40"
                title={mode === 'ops' ? 'Insert macro into reply box to personalize before sending' : 'Send as customer'}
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
                ? `Write a warm reply as ${operatorName}…`
                : 'Type customer reply (e.g. "kal shaam ko bhej do" or "Yes, correct")…'
            }
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#CFD8CE] bg-white focus:outline-none focus:border-[#0F6B4B]"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || (conversation.opt_out && mode === 'ops')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0F6B4B] text-white hover:bg-[#0B533A] disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </form>
    </section>
  );
};
