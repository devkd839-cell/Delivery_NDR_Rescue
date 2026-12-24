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
      className="fixed inset-0 z-50 bg-[#1B1C18]/35 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-[#FCFBF8] rounded-xl border border-[#DFDAD0] shadow-xl w-full ${maxWidth} max-h-[82vh] flex flex-col overflow-hidden quiet-enter`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#ECE7DD]">
          <h3 className="font-display text-[17px] font-medium text-[#22241F]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-md hover:bg-[#EFECE4] text-[#66655D] cursor-pointer"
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
      <div className="p-5 space-y-3.5">
        <p className="text-[13.5px] text-[#5E5D55] leading-relaxed">
          Pick a failed parcel below and reply like a customer in English, Hinglish, Hindi, or Tamil to see how the desk responds.
        </p>
        {error && <p className="text-xs text-[#8E2F25] bg-[#F8EAE7] px-3 py-2 rounded-md">{error}</p>}
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="w-full text-xs px-3 py-2.5 rounded-lg border border-[#DCD6CA] bg-white font-mono"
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
            className="px-3.5 py-1.5 text-[13px] rounded-lg border border-[#DCD6CA] bg-white text-[#41423B] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={start}
            disabled={loading}
            className="px-4 py-1.5 text-[13px] font-medium rounded-lg bg-[#1B4D3E] text-white hover:bg-[#143B2F] disabled:opacity-50 cursor-pointer"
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
      <div className="overflow-y-auto p-5 divide-y divide-[#EFECE4]">
        <p className="text-xs text-[#6C6B63] pb-3.5 leading-relaxed">
          Adjust how greetings sound and whether prepaid UPI links are offered for each brand. Changes apply to new threads right away.
        </p>
        {error && <p className="text-xs text-[#8E2F25] py-2">{error}</p>}
        {brands.map((b) => (
          <div key={b.brand} className="py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13.5px] font-semibold text-[#22241F]">{b.brand}</div>
              <div className="text-[11px] text-[#838179]">
                {b.support_phone} · {b.languages.join(', ')}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={b.tone}
                disabled={saving === b.brand}
                onChange={(e) => updateTone(b, e.target.value as BrandConfig['tone'])}
                className="text-xs px-2.5 py-1 rounded-md border border-[#DCD6CA] bg-white"
              >
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
                <option value="crisp">Direct</option>
              </select>
              <button
                onClick={() => togglePrepaid(b)}
                disabled={saving === b.brand}
                className={`text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                  b.allowed_actions.includes('prepaid')
                    ? 'border-[#1B4D3E] bg-[#ECF2EE] text-[#1B4D3E]'
                    : 'border-[#DCD6CA] bg-[#F5F2EC] text-[#6C6B63]'
                }`}
              >
                Prepaid {b.allowed_actions.includes('prepaid') ? 'on' : 'off'}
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
      <div className="overflow-y-auto p-5 space-y-3.5">
        <p className="text-xs text-[#6C6B63] leading-relaxed">
          Customer names, phone numbers, emails, house numbers, and pincodes are stripped automatically before any external model call.
        </p>
        {loading && <p className="text-xs text-[#838179]">Loading…</p>}
        {error && <p className="text-xs text-[#8E2F25]">{error}</p>}
        {!loading && !error && audits.length === 0 && (
          <div className="rounded-lg border border-dashed border-[#DAD4C8] bg-[#F6F3ED] p-6 text-center space-y-1">
            <p className="text-[13.5px] font-medium text-[#2F312B]">All clear — no external calls yet</p>
            <p className="text-xs text-[#6C6B63]">
              Every message so far was handled directly on your server at ₹0 model cost.
            </p>
          </div>
        )}
        {audits.map((a) => (
          <div key={a.id} className="rounded-lg border border-[#E5E0D6] bg-white p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-medium text-[#1B4D3E]">{a.provider}</span>
              <span className="text-[#838179] num-tabular">
                ₹{a.cost_inr.toFixed(2)} · {new Date(a.created_at).toLocaleString('en-IN')}
              </span>
            </div>
            {a.pii_redactions.length > 0 && (
              <div className="text-[11px] text-[#5E5D55]">Removed: {a.pii_redactions.join(', ')}</div>
            )}
            <pre className="text-[11px] font-mono bg-[#F8F6F1] border border-[#ECE7DD] rounded p-2 whitespace-pre-wrap break-words text-[#2F312B]">
              {a.masked_prompt}
            </pre>
            <div className="text-xs text-[#5E5D55]">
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
      <div className="overflow-y-auto p-5 space-y-4">
        {error && <p className="text-xs text-[#8E2F25]">{error}</p>}
        {report && (
          <>
            <div className="grid grid-cols-3 divide-x divide-[#ECE7DD] border border-[#E5E0D6] rounded-lg bg-[#F8F6F1]">
              <div className="p-3.5">
                <div className="text-[11px] text-[#6C6B63]">Accuracy</div>
                <div className="font-display num-tabular text-2xl font-medium text-[#1B4D3E]">
                  {report.accuracy_pct}%
                </div>
                <div className="text-[11px] text-[#838179]">
                  {report.passed} of {report.total} passed
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#6C6B63]">Cost / rescue</div>
                <div className="font-display num-tabular text-2xl font-medium text-[#1B4D3E]">
                  ₹{report.avg_cost_per_rescued_inr.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#838179]">budget ₹10.00</div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] text-[#6C6B63]">Est. freight saved</div>
                <div className="font-display num-tabular text-2xl font-medium text-[#22241F]">
                  ₹{report.rto_saved_estimate_inr.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#838179]">{report.rescued_count} parcels</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-[#2F312B] mb-2">By language</h4>
                <div className="divide-y divide-[#EFECE4]">
                  {Object.entries(report.by_language).map(([lang, s]) => (
                    <div key={lang} className="flex justify-between text-xs py-1.5">
                      <span className="font-mono text-[#43443C]">{lang}</span>
                      <span className="text-[#1B4D3E] font-medium num-tabular">
                        {s.passed}/{s.total} ({s.accuracy_pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-[#2F312B] mb-2">By outcome</h4>
                <div className="divide-y divide-[#EFECE4]">
                  {Object.entries(report.by_action).map(([act, s]) => (
                    <div key={act} className="flex justify-between text-xs py-1.5">
                      <span className="font-mono text-[#43443C]">{act}</span>
                      <span className="text-[#1B4D3E] font-medium num-tabular">
                        {s.passed}/{s.total} ({s.accuracy_pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {report.failures.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-[#8E2F25] mb-1">Failures ({report.failures.length})</h4>
                <div className="space-y-1 text-[11px] font-mono bg-[#F8EAE7] p-2.5 rounded-md">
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
