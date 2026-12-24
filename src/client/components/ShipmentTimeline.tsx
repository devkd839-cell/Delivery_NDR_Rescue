import React, { useState } from 'react';
import type { Conversation, TimelineEvent, VoiceCallRecord } from '../types';

const EVENT_LABELS: Record<string, string> = {
  conversation_started: 'Sent first message',
  customer_replied: 'Customer replied',
  agent_replied: 'Replied',
  confirmation_requested: 'Asked to confirm',
  pincode_rejected: 'Pincode rejected',
  pincode_verified: 'Pincode checked',
  tms_write_started: 'Updating TMS',
  tms_write_succeeded: 'Saved to TMS',
  tms_write_synced: 'Saved to TMS',
  tms_write_deduplicated: 'Duplicate skipped',
  tms_write_failed: 'TMS update failed',
  tms_retry: 'Retrying TMS',
  reminder_sent: 'Sent reminder',
  escalated_human: 'Sent to desk',
  human_takeover_started: 'Took over chat',
  human_takeover_released: 'Resumed auto-reply',
  human_ops_replied: 'Desk replied',
  opt_out_recorded: 'Customer opted out',
  voice_fallback_queued: 'Call queued',
  closed_polite: 'Closed chat',
  no_promise_triggered: 'Blocked discount promise',
};

function humanEventLabel(eventType: string) {
  return EVENT_LABELS[eventType] || eventType.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function relativeTime(iso: string) {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function dotColor(actor: string) {
  switch (actor) {
    case 'tms':
      return 'bg-[#1E5640]';
    case 'human_ops':
      return 'bg-[#6E5A3E]';
    case 'customer':
      return 'bg-[#3B6EA5]';
    default:
      return 'bg-[#8A908B]';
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
      <aside className="border-l border-[#E4E2DC] bg-[#FAF9F6] p-4 text-[13px] text-[#7D847E]">
        Order details and activity log show up here.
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
      // clipboard unavailable
    }
  };

  const itemNames = conversation.ndr_payload.items.map((i) => `${i.name} ×${i.qty}`).join(', ');

  return (
    <aside className="border-l border-[#E4E2DC] bg-[#FAF9F6] flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-[#ECEAE4] bg-white space-y-2">
        <h3 className="text-xs font-semibold text-[#1C1F1D]">Order details</h3>
        <div className="text-[13px] text-[#2F3531] font-medium">{itemNames || 'Order parcel'}</div>
        <div className="text-xs text-[#666E68]">
          {conversation.ndr_payload.courier_remark}
          <br />
          {conversation.ndr_payload.address.city}, {conversation.ndr_payload.address.pincode}
        </div>

        {conversation.last_idempotency_key && (
          <div className="pt-1 flex items-center justify-between gap-2 text-[11px] border-t border-[#F0EEE9]">
            <span className="font-mono text-[#5A615C] truncate" title={conversation.last_idempotency_key}>
              Key: {conversation.last_idempotency_key.slice(0, 22)}…
            </span>
            <button
              type="button"
              onClick={() => void copyKey()}
              className="text-[#1E5640] hover:underline underline-offset-2 shrink-0 cursor-pointer"
            >
              {copiedKey ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}

        <div className="text-[11px] text-[#7D847E]">
          {conversation.whatsapp_messages_sent} messages sent · {conversation.llm_calls} model calls
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {voiceCalls.length > 0 && (
          <div className="rounded border border-[#DCE5DF] bg-[#F1F5F2] p-2.5 space-y-1">
            <div className="text-xs font-semibold text-[#1E5640]">
              Follow-up call queued ({voiceCalls.length})
            </div>
            <p className="text-xs text-[#3C4640] leading-snug">{voiceCalls[0].script_text}</p>
            <div className="text-[10px] text-[#6A716C]">
              {voiceCalls[0].script_lang} · {voiceCalls[0].status}
            </div>
          </div>
        )}

        <h4 className="text-xs font-semibold text-[#5A615C]">Activity</h4>
        <ol className="relative border-l border-[#DEDCD5] ml-1.5 space-y-3 pb-2">
          {timeline.map((ev) => (
            <li key={ev.id} className="ml-3.5">
              <span className={`absolute -left-[4px] mt-1.5 w-2 h-2 rounded-full ${dotColor(ev.actor)}`} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#232724]" title={ev.event_type}>
                  {humanEventLabel(ev.event_type)}
                </span>
                <span
                  className="text-[11px] text-[#8A908B] shrink-0"
                  title={new Date(ev.created_at).toLocaleString('en-IN')}
                >
                  {relativeTime(ev.created_at)}
                </span>
              </div>
              <p className="text-xs text-[#5A615C] mt-0.5 leading-snug">{ev.summary}</p>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
};
