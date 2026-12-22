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
} from 'lucide-react';
import type { ChatMessage, Conversation } from '../types';

interface Props {
  conversation: Conversation | null;
  messages: ChatMessage[];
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

export const ChatPanel: React.FC<Props> = ({
  conversation,
  messages,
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
      <section className="flex items-center justify-center bg-[#F2F4F0] text-sm text-[#6B7B72]">
        Select an NDR conversation to inspect or reply.
      </section>
    );
  }

  const mode = conversation.takeover_active ? 'ops' : 'customer';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      if (mode === 'ops') {
        await onSendOps(text);
      } else {
        await onSendCustomer(text);
      }
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="flex flex-col h-full overflow-hidden bg-white">
      {/* Chat Header */}
      <header className="px-4 py-2.5 border-b border-[#DFE4DE] bg-[#FBFDFB] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[#17211C] truncate">
              {showMasked
                ? `${conversation.ndr_payload.customer.name[0]}*** (Masked)`
                : conversation.ndr_payload.customer.name}
            </h2>
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#EDF2EC] text-[#35453C]">
              {conversation.awb}
            </span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E8F4EE] text-[#0F6B4B]">
              {conversation.brand}
            </span>
          </div>
          <p className="text-[11px] text-[#63736A] mt-0.5 truncate">
            {conversation.reason_code} · Attempt {conversation.attempt_no} · ₹{conversation.ndr_payload.cod_amount}{' '}
            COD · {conversation.ndr_payload.address.city}
            {conversation.tms_write_status === 'synced' && (
              <span className="ml-2 inline-flex items-center gap-0.5 text-[#0F6B4B] font-medium">
                <ShieldCheck className="w-3 h-3" /> TMS synced
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasked((s) => !s)}
            title="Toggle PII-masked view (matches what LLM logs see)"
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
          Customer replied STOP and is opted out in TMS. Automated and manual outreach are locked.
        </div>
      )}
      {conversation.takeover_active && !conversation.opt_out && (
        <div className="px-4 py-1.5 bg-[#F3E8FF] border-b border-[#E9D5FF] text-[11px] text-[#581C87] flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5" />
          Human takeover active ({conversation.takeover_agent || 'NDR Desk'}). AI replies are paused—messages sent below go as your desk rep.
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 chat-wallpaper">
        {messages.map((m) => {
          const isCustomer = m.sender === 'customer';
          const isOps = m.sender === 'human_ops';
          const displayText = showMasked ? m.masked_text : m.text;

          return (
            <div key={m.id} className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[78%] rounded-xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.06)] text-[13px] leading-relaxed ${
                  isCustomer
                    ? 'bg-white text-[#17211C] rounded-tl-sm border border-[#E6EAE4]'
                    : isOps
                      ? 'bg-[#EEF2FF] text-[#1E1B4B] rounded-tr-sm border border-[#C7D2FE]'
                      : 'bg-[#D9FDD3] text-[#111B21] rounded-tr-sm border border-[#C3EBC0]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-0.5">
                  <span className="text-[10px] font-semibold opacity-70">
                    {isCustomer ? 'Customer' : isOps ? m.tag || 'Ops Desk' : 'Dellivery Agent'}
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
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-[#DFE4DE] bg-[#F7F9F6]">
        <div className="flex items-center justify-between text-[10px] text-[#617268] mb-1.5">
          <span>
            {mode === 'ops'
              ? 'Sending as Fatima (NDR Desk) — logged in shipment timeline'
              : 'Simulator mode: reply as the customer (try Hinglish, Hindi, Tamil, STOP, or a 5-digit pincode!)'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            disabled={sending || (conversation.opt_out && mode === 'ops')}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              mode === 'ops'
                ? 'Type manual reply from NDR desk…'
                : 'Type customer reply (e.g. "kal shaam ko bhej do" or "Yes, correct")…'
            }
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#CFD8CE] bg-white focus:outline-none focus:border-[#0F6B4B]"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim() || (conversation.opt_out && mode === 'ops')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0F6B4B] text-white hover:bg-[#0B533A] disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </div>
      </form>
    </section>
  );
};
