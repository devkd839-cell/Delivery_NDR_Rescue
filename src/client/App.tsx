import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Play, RefreshCw, Settings2, Truck } from 'lucide-react';
import { api } from './api';
import { ChatPanel } from './components/ChatPanel';
import { ConversationList } from './components/ConversationList';
import { BrandConfigModal, EvalReportModal, SimulateModal } from './components/Modals';
import { OpsMetricsBar } from './components/OpsMetricsBar';
import { ShipmentTimeline } from './components/ShipmentTimeline';
import type { ChatMessage, Conversation, OpsMetrics, TimelineEvent, VoiceCallRecord } from './types';

export default function App() {
  const [metrics, setMetrics] = useState<OpsMetrics | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [voiceCalls, setVoiceCalls] = useState<VoiceCallRecord[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [healthLabel, setHealthLabel] = useState('Mock TMS');

  const [filters, setFilters] = useState({
    status: 'all',
    reason: 'all',
    language: 'all',
    brand: 'all',
    search: '',
  });

  const [simOpen, setSimOpen] = useState(false);
  const [brandsOpen, setBrandsOpen] = useState(false);
  const [evalOpen, setEvalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const refreshList = useCallback(async () => {
    const [m, list] = await Promise.all([api.getMetrics(), api.listConversations(filters)]);
    setMetrics(m);
    setConversations(list.conversations);
    setBrands((prev) => {
      const merged = new Set([...prev, ...list.conversations.map((c) => c.brand)]);
      return Array.from(merged).sort();
    });
    if (!selectedId && list.conversations[0]) {
      setSelectedId(list.conversations[0].id);
    }
  }, [filters, selectedId]);

  const refreshDetail = useCallback(async (id: string) => {
    const d = await api.getConversationDetail(id);
    setSelectedConv(d.conversation);
    setMessages(d.messages);
    setTimeline(d.timeline);
    setVoiceCalls(d.voice_calls);
  }, []);

  useEffect(() => {
    api.getHealth().then((h) => setHealthLabel(h.use_mock_tms ? 'Mock TMS Sandbox' : 'Live TMS Connected'));
    api.listBrands().then((b) => setBrands(b.brands.map((x) => x.brand)));
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    if (selectedId) {
      void refreshDetail(selectedId);
    }
  }, [selectedId, refreshDetail]);

  const handleSendCustomer = async (text: string) => {
    if (!selectedId) return;
    const res = await api.sendCustomerMessage(selectedId, text);
    setSelectedConv(res.conversation);
    setMessages(res.messages);
    setTimeline(res.timeline);
    await refreshList();
  };

  const handleSendOps = async (text: string) => {
    if (!selectedId) return;
    const res = await api.sendOpsReply(selectedId, text);
    setSelectedConv(res.conversation);
    setMessages(res.messages);
    setTimeline(res.timeline);
    await refreshList();
  };

  const handleToggleTakeover = async (active: boolean) => {
    if (!selectedId) return;
    const res = await api.toggleTakeover(selectedId, active);
    setSelectedConv(res.conversation);
    setTimeline(res.timeline);
    showToast(active ? 'AI paused — you now own this thread.' : 'Released back to AI agent.');
    await refreshList();
  };

  const handleTriggerVoice = async () => {
    if (!selectedId) return;
    const res = await api.triggerVoiceCall(selectedId, 'exotel_stub');
    setVoiceCalls((prev) => [res.voice_call, ...prev]);
    setTimeline(res.timeline);
    showToast('Outbound voice fallback call queued.');
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F5F6F3]">
      {/* Top Bar */}
      <header className="px-4 py-2.5 bg-white border-b border-[#DFE4DE] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F6B4B] flex items-center justify-center text-white shadow-xs">
            <Truck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-[#17211C]">Dellivery NDR Rescue</h1>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#0F6B4B]">
                {healthLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#64746B]">Gurugram Ops Desk · WhatsApp Rescue & Idempotent TMS Sync</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setEvalOpen(true)}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[#D4DCD3] bg-white hover:bg-[#F3F6F2] text-[#2F3E36] cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#0F6B4B]" /> Eval Report
          </button>
          <button
            onClick={() => setBrandsOpen(true)}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[#D4DCD3] bg-white hover:bg-[#F3F6F2] text-[#2F3E36] cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#0F6B4B]" /> Brands
          </button>
          <button
            onClick={() => void refreshList()}
            title="Refresh metrics & queue"
            className="p-1.5 rounded-lg border border-[#D4DCD3] bg-white hover:bg-[#F3F6F2] text-[#2F3E36] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setSimOpen(true)}
            className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg bg-[#0F6B4B] text-white hover:bg-[#0B533A] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Simulate NDR
          </button>
        </div>
      </header>

      {/* Metrics Strip */}
      <OpsMetricsBar metrics={metrics} />

      {/* Main 3-Pane Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)_300px] min-h-0 overflow-hidden">
        <ConversationList
          conversations={conversations}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId(id)}
          filters={filters}
          onFilterChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
          brands={brands}
        />
        <ChatPanel
          conversation={selectedConv}
          messages={messages}
          onSendCustomer={handleSendCustomer}
          onSendOps={handleSendOps}
          onToggleTakeover={handleToggleTakeover}
          onTriggerVoice={handleTriggerVoice}
        />
        <ShipmentTimeline conversation={selectedConv} timeline={timeline} voiceCalls={voiceCalls} />
      </main>

      {/* Modals */}
      <SimulateModal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        onStarted={async (id) => {
          setSelectedId(id);
          await refreshList();
          await refreshDetail(id);
        }}
      />
      <BrandConfigModal open={brandsOpen} onClose={() => setBrandsOpen(false)} onSaved={() => showToast('Brand config updated.')} />
      <EvalReportModal open={evalOpen} onClose={() => setEvalOpen(false)} />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg bg-[#17211C] text-white text-xs shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
