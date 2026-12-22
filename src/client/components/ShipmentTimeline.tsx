import React, { useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  MapPin,
  Package,
  PhoneOutgoing,
  ShieldAlert,
  UserCheck,
  MessageSquare,
} from 'lucide-react';
import type { Conversation, TimelineEvent, VoiceCallRecord } from '../types';

const EVENT_LABELS: Record<string, string> = {
  conversation_started: 'Outreach sent',
  customer_replied: 'Customer replied',
  agent_replied: 'Agent responded',
  confirmation_requested: 'Asked to confirm',
  pincode_rejected: 'Pincode flagged',
  pincode_verified: 'Pincode verified',
  tms_write_synced: 'Synced to TMS',
  tms_write_failed: 'TMS write retry needed',
  reminder_sent: 'Reminder sent',
  escalated_human: 'Handed to ops desk',
  human_takeover_started: 'Desk stepped in',
  human_takeover_released: 'Handed back to AI',
  human_ops_replied: 'Manual desk reply',
  opt_out_recorded: 'Opted out (STOP)',
  voice_fallback_queued: 'Voice call queued',
  closed_polite: 'Closed politely',
  no_promise_triggered: 'Promise blocked',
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

function actorStyle(actor: string) {
  switch (actor) {
    case 'tms':
      return { dot: 'bg-[#0F6B4B]', icon: KeyRound };
    case 'human_ops':
      return { dot: 'bg-[#6B21A8]', icon: UserCheck };
    case 'customer':
      return { dot: 'bg-[#1D4E89]', icon: MessageSquare };
    default:
      return { dot: 'bg-[#5B6B62]', icon: Activity };
  }
}

export const ShipmentTimeline: React.FC<{
  conversation: Conversation | null;
  timeline: TimelineEvent[];
  voiceCalls: VoiceCallRecord[];
}> = ({ conversation, timeline, voiceCalls }) => {
  const [copiedKey, setCopiedKey] = useState(false);

  if (!conversation) {
    return (
      <aside className="border-l border-[#DFE4DE] bg-[#FAFBF9] p-4 text-xs text-[#6B7B72]">
        Shipment timeline & delivery details appear here once you select a thread.
      </aside>
    );
  }

  const copyKey = async () => {
    if (!conversation.last_idempotency_key) return;
    try {
      await navigator.clipboard.writeText(conversation.last_idempotency_key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Clipboard API may be restricted in some browser contexts
    }
  };

  const itemNames = conversation.ndr_payload.items.map((i) => `${i.name} ×${i.qty}`).join(', ');

  return (
    <aside className="border-l border-[#DFE4DE] bg-[#FAFBF9] flex flex-col h-full overflow-hidden">
      <div className="px-3.5 py-3 border-b border-[#E5EAE4] bg-white">
        <h3 className="text-xs font-semibold text-[#17211C] uppercase tracking-wider">Shipment Story</h3>
        <div className="mt-2 space-y-1.5 text-[11px] text-[#4C5C53]">
          <div className="flex items-start gap-1.5">
            <Package className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0F6B4B]" />
            <div className="min-w-0">
              <div className="font-medium text-[#2F3E36] truncate">{itemNames || 'Order parcel'}</div>
              <div className="text-[10px] text-[#73827A]">{conversation.ndr_payload.courier_remark}</div>
            </div>
          </div>
          <div className="flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0F6B4B]" />
            <span>
              {conversation.ndr_payload.address.city} — {conversation.ndr_payload.address.pincode}
            </span>
          </div>
          {conversation.last_idempotency_key && (
            <div className="flex items-start gap-1.5 bg-[#F5F8F5] border border-[#E2E8E1] rounded-md px-2 py-1">
              <KeyRound className="w-3 h-3 mt-0.5 shrink-0 text-[#0F6B4B]" />
              <span className="font-mono text-[9px] break-all text-[#2D3E34] flex-1">
                {conversation.last_idempotency_key}
              </span>
              <button
                type="button"
                onClick={() => void copyKey()}
                title="Copy idempotency key"
                className="text-[#5B6B62] hover:text-[#0F6B4B] shrink-0 cursor-pointer"
              >
                {copiedKey ? <Check className="w-3 h-3 text-[#0F6B4B]" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          )}
          <div className="flex items-center gap-1.5 pt-0.5 text-[10px] text-[#6B7B72]">
            <ShieldAlert className="w-3 h-3 text-[#0F6B4B]" />
            <span>
              LLM calls: {conversation.llm_calls} · WA msgs: {conversation.whatsapp_messages_sent}
            </span>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {voiceCalls.length > 0 && (
          <div className="rounded-lg border border-[#D8E7DF] bg-[#EDF7F1] p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0F6B4B]">
              <PhoneOutgoing className="w-3.5 h-3.5" /> Voice Fallback Queued ({voiceCalls.length})
            </div>
            <p className="text-[10px] text-[#354B40] leading-snug">{voiceCalls[0].script_text}</p>
            <div className="text-[9px] font-mono text-[#5B6B62]">
              {voiceCalls[0].provider} · {voiceCalls[0].script_lang} · {voiceCalls[0].status}
            </div>
          </div>
        )}

        <ol className="relative border-l border-[#D6DDD5] ml-2 space-y-3">
          {timeline.map((ev) => {
            const st = actorStyle(ev.actor);
            return (
              <li key={ev.id} className="ml-3.5">
                <span className={`absolute -left-[5px] mt-1 w-2.5 h-2.5 rounded-full ring-2 ring-[#FAFBF9] ${st.dot}`} />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#24332B]" title={ev.event_type}>
                    {humanEventLabel(ev.event_type)}
                  </span>
                  <span
                    className="text-[9px] text-[#7D8C84] shrink-0"
                    title={new Date(ev.created_at).toLocaleString('en-IN')}
                  >
                    {relativeTime(ev.created_at)}
                  </span>
                </div>
                <p className="text-[11px] text-[#4E5E55] mt-0.5 leading-snug">{ev.summary}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </aside>
  );
};
