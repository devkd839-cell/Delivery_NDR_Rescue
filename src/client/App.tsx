import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { api } from './api';
import { ChatPanel } from './components/ChatPanel';
import { ConversationList } from './components/ConversationList';
import { BrandConfigModal, EvalReportModal, PromptAuditModal, SimulateModal } from './components/Modals';
import { OpsMetricsBar } from './components/OpsMetricsBar';
import { ShipmentTimeline } from './components/ShipmentTimeline';
import type { ChatMessage, Conversation, OpsMetrics, TimelineEvent, VoiceCallRecord } from './types';

const OPERATORS = ['Fatima (NDR Desk)', 'Rohan (NDR Desk)', 'Meera (Escalations)', 'Arjun (Pilot Ops)'];

function shiftGreeting(fullName: string) {
  const first = fullName.split(/\s+/)[0] || 'Team';
  const hr = new Date().getHours();
  const part = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${first}`;
}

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
  const [operatorName, setOperatorName] = useState<string>(() => {
    try {
      return localStorage.getItem('dellivery_ops_name') || OPERATORS[0];
    } catch {
      return OPERATORS[0];
    }
  });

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
  const [auditOpen, setAuditOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshList = useCallback(async () => {
    try {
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
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not refresh queue', 'err');
    }
  }, [filters, selectedId, showToast]);

  const refreshDetail = useCallback(
    async (id: string) => {
      try {
        const d = await api.getConversationDetail(id);
        setSelectedConv(d.conversation);
        setMessages(d.messages);
        setTimeline(d.timeline);
        setVoiceCalls(d.voice_calls);
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Could not load conversation', 'err');
      }
    },
    [showToast],
  );

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setHealthLabel(h.use_mock_tms ? 'Mock TMS Sandbox' : 'Live TMS Connected'))
      .catch(() => setHealthLabel('Reconnecting…'));
    api.listBrands().then((b) => setBrands(b.brands.map((x) => x.brand))).catch(() => undefined);
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    if (selectedId) {
      void refreshDetail(selectedId);
    }
  }, [selectedId, refreshDetail]);

  const handleOperatorChange = (name: string) => {
    setOperatorName(name);
    try {
      localStorage.setItem('dellivery_ops_name', name);
    } catch {
      // ignore storage errors
    }
    showToast(`Signed in as ${name}`);
  };

  const handleSendCustomer = async (text: string) => {
    if (!selectedId) return;
    try {
      const res = await api.sendCustomerMessage(selectedId, text);
      setSelectedConv(res.conversation);
      setMessages(res.messages);
      setTimeline(res.timeline);
      await refreshList();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to send customer reply', 'err');
    }
  };

  const handleSendOps = async (text: string) => {
    if (!selectedId) return;
    try {
      const res = await api.sendOpsReply(selectedId, text, operatorName);
      setSelectedConv(res.conversation);
      setMessages(res.messages);
      setTimeline(res.timeline);
      await refreshList();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Failed to send desk reply', 'err');
    }
  };

  const handleToggleTakeover = async (active: boolean) => {
    if (!selectedId) return;
    try {
      const res = await api.toggleTakeover(selectedId, active, operatorName);
      setSelectedConv(res.conversation);
      setTimeline(res.timeline);
      showToast(
        active ? `AI paused — ${operatorName} now owns this thread.` : 'Handed back to the Dellivery AI agent.',
      );
      await refreshList();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not update takeover state', 'err');
    }
  };

  const handleTriggerVoice = async () => {
    if (!selectedId) return;
    try {
      const res = await api.triggerVoiceCall(selectedId, 'exotel_stub');
      setVoiceCalls((prev) => [res.voice_call, ...prev]);
      setTimeline(res.timeline);
      showToast('Outbound voice fallback call queued.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not queue voice call', 'err');
    }
  };

  const handleRunReminders = async () => {
    try {
      const res = await api.runReminders();
      showToast(`Sweep done: ${res.reminded} reminded · ${res.escalated} escalated to desk.`);
      await refreshList();
      if (selectedId) await refreshDetail(selectedId);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Reminder sweep failed', 'err');
    }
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
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#0F6B4B]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F6B4B] live-dot" />
                {healthLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#64746B]">
              {shiftGreeting(operatorName)} · Gurugram Ops Desk · WhatsApp Rescue & Idempotent TMS Sync
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={operatorName}
            onChange={(e) => handleOperatorChange(e.target.value)}
            title="Switch active desk operator"
            className="text-[11px] px-2 py-1.5 rounded-lg border border-[#D4DCD3] bg-[#FAFBF9] text-[#2F3E36] cursor-pointer"
          >
            {OPERATORS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <button
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[#D4DCD3] bg-white hover:bg-[#F3F6F2] text-[#2F3E36] cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F6B4B]" /> Prompt Audit
          </button>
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
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_310px] min-h-0 overflow-hidden">
        <ConversationList
          conversations={conversations}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId(id)}
          filters={filters}
          onFilterChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
          onResetFilters={() => setFilters({ status: 'all', reason: 'all', language: 'all', brand: 'all', search: '' })}
          onRunReminders={handleRunReminders}
          brands={brands}
        />
        <ChatPanel
          conversation={selectedConv}
          messages={messages}
          operatorName={operatorName}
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
          showToast('Started fresh NDR WhatsApp simulation.');
          await refreshList();
          await refreshDetail(id);
        }}
      />
      <BrandConfigModal open={brandsOpen} onClose={() => setBrandsOpen(false)} onSaved={() => showToast('Brand policy saved.')} />
      <PromptAuditModal open={auditOpen} onClose={() => setAuditOpen(false)} />
      <EvalReportModal open={evalOpen} onClose={() => setEvalOpen(false)} />

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg text-xs shadow-lg flex items-center gap-1.5 toast-enter ${
            toast.kind === 'err' ? 'bg-[#991B1B] text-white' : 'bg-[#17211C] text-white'
          }`}
        >
          {toast.kind === 'err' ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#6EE7B7] shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
