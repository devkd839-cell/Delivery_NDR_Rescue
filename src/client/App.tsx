import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from './api';
import { ChatPanel } from './components/ChatPanel';
import { ConversationList } from './components/ConversationList';
import { BrandConfigModal, EvalReportModal, PromptAuditModal, SimulateModal } from './components/Modals';
import { OpsMetricsBar } from './components/OpsMetricsBar';
import { ShipmentTimeline } from './components/ShipmentTimeline';
import type { ChatMessage, Conversation, OpsMetrics, TimelineEvent, VoiceCallRecord } from './types';

const OPERATORS = ['Fatima', 'Rohan', 'Meera', 'Arjun'];

function shiftGreeting(name: string) {
  const hr = new Date().getHours();
  const part = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${name}`;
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
  const [tmsMode, setTmsMode] = useState('Local sandbox');
  const [operatorName, setOperatorName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('dellivery_ops_name') || OPERATORS[0];
      return saved.split(' (')[0];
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
    setTimeout(() => setToast(null), 3000);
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
        showToast(e instanceof Error ? e.message : 'Could not load chat', 'err');
      }
    },
    [showToast],
  );

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setTmsMode(h.use_mock_tms ? 'Sandbox TMS' : 'Live TMS'))
      .catch(() => setTmsMode('Offline'));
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

  const operatorLabel = `${operatorName} (NDR Desk)`;

  const handleOperatorChange = (name: string) => {
    setOperatorName(name);
    try {
      localStorage.setItem('dellivery_ops_name', name);
    } catch {
      // ignore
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
      showToast(e instanceof Error ? e.message : 'Failed to send reply', 'err');
    }
  };

  const handleSendOps = async (text: string) => {
    if (!selectedId) return;
    try {
      const res = await api.sendOpsReply(selectedId, text, operatorLabel);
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
      const res = await api.toggleTakeover(selectedId, active, operatorLabel);
      setSelectedConv(res.conversation);
      setTimeline(res.timeline);
      showToast(active ? `You’ve got this chat, ${operatorName}.` : 'Handed back to auto-reply.');
      await refreshList();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not switch mode', 'err');
    }
  };

  const handleTriggerVoice = async () => {
    if (!selectedId) return;
    try {
      const res = await api.triggerVoiceCall(selectedId, 'exotel_stub');
      setVoiceCalls((prev) => [res.voice_call, ...prev]);
      setTimeline(res.timeline);
      showToast('Follow-up call queued.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not queue call', 'err');
    }
  };

  const handleRunReminders = async () => {
    try {
      const res = await api.runReminders();
      showToast(`${res.reminded} reminded · ${res.escalated} passed to desk`);
      await refreshList();
      if (selectedId) await refreshDetail(selectedId);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not send reminders', 'err');
    }
  };

  const savedToday = metrics ? ` · ${metrics.rescued} saved` : '';

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F6F3ED]">
      {/* Top bar */}
      <header className="px-4 py-2.5 bg-[#FCFBF8] border-b border-[#E5E0D6] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div
            className="w-7 h-7 rounded-md bg-[#1B4D3E] text-[#FCFBF8] flex items-center justify-center font-display text-[17px] font-semibold leading-none select-none"
            aria-hidden="true"
          >
            d.
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#22241F]">
                Dellivery
              </h1>
              <span className="text-[11px] text-[#838179]">NDR Desk · {tmsMode}</span>
            </div>
            <p className="text-xs text-[#6C6B63] leading-tight">
              {shiftGreeting(operatorName)} · Gurugram shift{savedToday}
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-3.5 text-xs">
          <button
            onClick={() => setAuditOpen(true)}
            className="text-[#56554E] hover:text-[#1B4D3E] transition-colors cursor-pointer"
          >
            Privacy log
          </button>
          <button
            onClick={() => setEvalOpen(true)}
            className="text-[#56554E] hover:text-[#1B4D3E] transition-colors cursor-pointer"
          >
            Test report
          </button>
          <button
            onClick={() => setBrandsOpen(true)}
            className="text-[#56554E] hover:text-[#1B4D3E] transition-colors cursor-pointer"
          >
            Brands
          </button>
          <select
            value={operatorName}
            onChange={(e) => handleOperatorChange(e.target.value)}
            aria-label="Operator"
            className="text-xs px-2.5 py-1.5 rounded-md border border-[#DFDAD0] bg-white text-[#2F312B] cursor-pointer"
          >
            {OPERATORS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <button
            onClick={() => void refreshList()}
            title="Refresh queue"
            aria-label="Refresh queue"
            className="p-1.5 rounded-md border border-[#DFDAD0] bg-white hover:bg-[#F5F2EC] text-[#56554E] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setSimOpen(true)}
            className="font-medium px-3.5 py-1.5 rounded-md bg-[#1B4D3E] text-white hover:bg-[#143B2F] transition-colors cursor-pointer"
          >
            New test chat
          </button>
        </nav>
      </header>

      {/* Metrics strip */}
      <OpsMetricsBar metrics={metrics} />

      {/* 3-pane workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[305px_minmax(0,1fr)_295px] min-h-0 overflow-hidden">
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
          operatorName={operatorLabel}
          onSendCustomer={handleSendCustomer}
          onSendOps={handleSendOps}
          onToggleTakeover={handleToggleTakeover}
          onTriggerVoice={handleTriggerVoice}
        />
        <ShipmentTimeline conversation={selectedConv} timeline={timeline} voiceCalls={voiceCalls} />
      </main>

      {/* Dialogs */}
      <SimulateModal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        onStarted={async (id) => {
          setSelectedId(id);
          showToast('Test chat opened.');
          await refreshList();
          await refreshDetail(id);
        }}
      />
      <BrandConfigModal open={brandsOpen} onClose={() => setBrandsOpen(false)} onSaved={() => showToast('Saved.')} />
      <PromptAuditModal open={auditOpen} onClose={() => setAuditOpen(false)} />
      <EvalReportModal open={evalOpen} onClose={() => setEvalOpen(false)} />

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-2 rounded-lg text-xs text-white shadow-lg quiet-enter ${
            toast.kind === 'err' ? 'bg-[#8E2F25]' : 'bg-[#262823]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
