import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import type { BrandConfig, EvalReport, PromptAudit, SampleAwb } from '../types';

const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, maxWidth = 'max-w-xl', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white rounded-lg border border-[#DAD7CF] shadow-lg w-full ${maxWidth} max-h-[82vh] flex flex-col overflow-hidden quiet-enter`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#ECEAE4]">
          <h3 className="text-[15px] font-semibold text-[#1C1F1D]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded hover:bg-[#F3F2EE] text-[#5A615C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const SimulateModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onStarted: (convId: string) => void;
}> = ({ open, onClose, onStarted }) => {
  const [awbs, setAwbs] = useState<SampleAwb[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    api
      .listSampleAwbs()
      .then((r) => {
        setAwbs(r.awbs);
        if (r.awbs[0]) setSelected(r.awbs[0].awb);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load shipments'));
  }, [open]);

  const start = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.startConversation(selected || undefined);
      onStarted(res.conversation.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start chat');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-lg" title="Start a test chat">
      <div className="p-4 space-y-3">
        <p className="text-[13px] text-[#5A615C] leading-relaxed">
          Pick a failed shipment below. You can reply as the customer in English, Hinglish, Hindi, or Tamil to see how the desk handles it.
        </p>
        {error && <p className="text-xs text-[#9E2A2B] bg-[#FBF2F2] px-3 py-2 rounded">{error}</p>}
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full text-xs px-3 py-2 rounded border border-[#D8D5CD] bg-[#FAF9F6] font-mono"
        >
          {awbs.map((a) => (
            <option key={a.awb} value={a.awb}>
              {a.awb} · {a.brand} · {a.reason_code} · A{a.attempt_no} · {a.city} (₹{a.cod_amount})
            </option>
          ))}
        </select>
        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-[13px] rounded border border-[#DCDAD3] text-[#3F4641] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={start}
            disabled={loading}
            className="px-4 py-1.5 text-[13px] font-medium rounded bg-[#1E5640] text-white hover:bg-[#174432] disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Opening…' : 'Open chat'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

export const BrandConfigModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, onClose, onSaved }) => {
  const [brands, setBrands] = useState<BrandConfig[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    api
      .listBrands()
      .then((r) => setBrands(r.brands))
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load brands'));
  }, [open]);

  const updateTone = async (b: BrandConfig, tone: BrandConfig['tone']) => {
    setSaving(b.brand);
    setError('');
    try {
      const { brand: updated } = await api.updateBrand(b.brand, { tone });
      setBrands((prev) => prev.map((x) => (x.brand === updated.brand ? updated : x)));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save tone');
    } finally {
      setSaving(null);
    }
  };

  const togglePrepaid = async (b: BrandConfig) => {
    setSaving(b.brand);
    setError('');
    try {
      const has = b.allowed_actions.includes('prepaid');
      const allowed_actions: BrandConfig['allowed_actions'] = has
        ? b.allowed_actions.filter((a) => a !== 'prepaid')
        : [...b.allowed_actions, 'prepaid'];
      const { brand: updated } = await api.updateBrand(b.brand, { allowed_actions });
      setBrands((prev) => prev.map((x) => (x.brand === updated.brand ? updated : x)));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update prepaid option');
    } finally {
      setSaving(null);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} title="Brand settings">
      <div className="overflow-y-auto p-4 divide-y divide-[#F0EEE9]">
        <p className="text-xs text-[#666E68] pb-3">
          Choose how greetings sound and whether prepaid links are offered for new conversations.
        </p>
        {error && <p className="text-xs text-[#9E2A2B] py-2">{error}</p>}
        {brands.map((b) => (
          <div key={b.brand} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-semibold text-[#1C1F1D]">{b.brand}</div>
              <div className="text-[11px] text-[#7D847E]">
                {b.support_phone} · {b.languages.join(', ')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={b.tone}
                disabled={saving === b.brand}
                onChange={(e) => updateTone(b, e.target.value as BrandConfig['tone'])}
                className="text-xs px-2 py-1 rounded border border-[#D8D5CD] bg-white"
              >
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
                <option value="crisp">Direct</option>
              </select>
              <button
                onClick={() => togglePrepaid(b)}
                disabled={saving === b.brand}
                className={`text-xs px-2.5 py-1 rounded border cursor-pointer ${
                  b.allowed_actions.includes('prepaid')
                    ? 'border-[#1E5640] bg-[#EEF4F0] text-[#1E5640]'
                    : 'border-[#DCDAD3] bg-[#F6F5F1] text-[#666E68]'
                }`}
              >
                Prepaid: {b.allowed_actions.includes('prepaid') ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </ModalShell>
  );
};

export const PromptAuditModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [audits, setAudits] = useState<PromptAudit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError('');
    api
      .listPromptAudits()
      .then((r) => setAudits(r.audits))
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load privacy log'))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <ModalShell open={open} onClose={onClose} title="Privacy log">
      <div className="overflow-y-auto p-4 space-y-3">
        <p className="text-xs text-[#666E68] leading-relaxed">
          Phone numbers, emails, customer names, house numbers, and pincodes are stripped before any external language model call is made.
        </p>
        {loading && <p className="text-xs text-[#7D847E]">Loading…</p>}
        {error && <p className="text-xs text-[#9E2A2B]">{error}</p>}
        {!loading && !error && audits.length === 0 && (
          <div className="rounded border border-dashed border-[#D8D5CD] bg-[#FAF9F6] p-5 text-center space-y-1">
            <p className="text-[13px] font-medium text-[#2F3531]">No external model calls yet</p>
            <p className="text-xs text-[#666E68]">
              Everything has been handled directly by the built-in rules at ₹0 model cost.
            </p>
          </div>
        )}
        {audits.map((a) => (
          <div key={a.id} className="rounded border border-[#E4E2DC] bg-[#FAF9F6] p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-medium text-[#1E5640]">{a.provider}</span>
              <span className="text-[#7D847E]">
                ₹{a.cost_inr.toFixed(2)} · {new Date(a.created_at).toLocaleString('en-IN')}
              </span>
            </div>
            {a.pii_redactions.length > 0 && (
              <div className="text-[11px] text-[#5A615C]">
                Removed: {a.pii_redactions.join(', ')}
              </div>
            )}
            <pre className="text-[11px] font-mono bg-white border border-[#EAE8E2] rounded p-2 whitespace-pre-wrap break-words text-[#2F3531]">
              {a.masked_prompt}
            </pre>
            <div className="text-xs text-[#5A615C]">
              <span className="font-medium">Reply:</span> {a.response_preview}
            </div>
          </div>
        ))}
      </div>
    </ModalShell>
  );
};

export const EvalReportModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [report, setReport] = useState<EvalReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    api
      .getEvalReport()
      .then((r) => setReport(r))
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load test report'));
  }, [open]);

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-2xl" title="300-conversation test report">
      <div className="overflow-y-auto p-4 space-y-4">
        {error && <p className="text-xs text-[#9E2A2B]">{error}</p>}
        {report && (
          <>
            <div className="grid grid-cols-3 divide-x divide-[#ECEAE4] border border-[#E4E2DC] rounded bg-[#FAF9F6]">
              <div className="p-3">
                <div className="text-[11px] text-[#666E68]">Accuracy</div>
                <div className="text-2xl font-semibold text-[#1E5640]">{report.accuracy_pct}%</div>
                <div className="text-[11px] text-[#7D847E]">
                  {report.passed} of {report.total} passed
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#666E68]">Cost / rescue</div>
                <div className="text-2xl font-semibold text-[#1E5640]">₹{report.avg_cost_per_rescued_inr.toFixed(2)}</div>
                <div className="text-[11px] text-[#7D847E]">Budget ₹10.00</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#666E68]">Est. freight saved</div>
                <div className="text-2xl font-semibold text-[#1C1F1D]">
                  ₹{report.rto_saved_estimate_inr.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#7D847E]">{report.rescued_count} parcels</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-[#2F3531] mb-2">By language</h4>
                <div className="divide-y divide-[#F0EEE9]">
                  {Object.entries(report.by_language).map(([lang, s]) => (
                    <div key={lang} className="flex justify-between text-xs py-1.5">
                      <span className="font-mono text-[#3F4641]">{lang}</span>
                      <span className="text-[#1E5640] font-medium">
                        {s.passed}/{s.total} ({s.accuracy_pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-[#2F3531] mb-2">By outcome</h4>
                <div className="divide-y divide-[#F0EEE9]">
                  {Object.entries(report.by_action).map(([act, s]) => (
                    <div key={act} className="flex justify-between text-xs py-1.5">
                      <span className="font-mono text-[#3F4641]">{act}</span>
                      <span className="text-[#1E5640] font-medium">
                        {s.passed}/{s.total} ({s.accuracy_pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {report.failures.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-[#9E2A2B] mb-1">Failures ({report.failures.length})</h4>
                <div className="space-y-1 text-[11px] font-mono bg-[#FBF2F2] p-2.5 rounded">
                  {report.failures.slice(0, 5).map((f) => (
                    <div key={f.id}>
                      {f.id} ({f.language}): expected {f.expected}, got {f.actual}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
};
