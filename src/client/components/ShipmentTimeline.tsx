import React from 'react';
import { Activity, KeyRound, MapPin, PhoneOutgoing, ShieldAlert, UserCheck, MessageSquare } from 'lucide-react';
import type { Conversation, TimelineEvent, VoiceCallRecord } from '../types';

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
  if (!conversation) {
    return (
      <aside className="border-l border-[#DFE4DE] bg-[#FAFBF9] p-4 text-xs text-[#6B7B72]">
        Shipment timeline appears here.
      </aside>
    );
  }

  return (
    <aside className="border-l border-[#DFE4DE] bg-[#FAFBF9] flex flex-col h-full overflow-hidden">
      <div className="px-3.5 py-3 border-b border-[#E5EAE4] bg-white">
        <h3 className="text-xs font-semibold text-[#17211C] uppercase tracking-wider">Shipment Timeline</h3>
        <div className="mt-2 space-y-1 text-[11px] text-[#4C5C53]">
          <div className="flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0F6B4B]" />
            <span>
              {conversation.ndr_payload.address.city} — {conversation.ndr_payload.address.pincode}
            </span>
          </div>
          {conversation.last_idempotency_key && (
            <div className="flex items-start gap-1.5">
              <KeyRound className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0F6B4B]" />
              <span className="font-mono text-[10px] break-all text-[#2D3E34]">
                {conversation.last_idempotency_key}
              </span>
            </div>
          )}
          <div className="flex items-center gap-1.5 pt-1 text-[10px] text-[#6B7B72]">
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
                  <span className="font-mono text-[10px] font-medium text-[#2F3E36]">{ev.event_type}</span>
                  <span className="text-[9px] text-[#7D8C84] shrink-0">
                    {new Date(ev.created_at).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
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
