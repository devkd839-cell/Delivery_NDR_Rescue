import React, { useEffect, useState } from 'react';
import { X, Play, BarChart3, Settings2, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import type { BrandConfig, EvalReport, SampleAwb } from '../types';

export const SimulateModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onStarted: (convId: string) => void;
}> = ({ open, onClose, onStarted }) => {
  const [awbs, setAwbs] = useState<SampleAwb[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    api.listSampleAwbs().then((r) => {
      setAwbs(r.awbs);
      if (r.awbs[0]) setSelected(r.awbs[0].awb);
    });
  }, [open]);

  if (!open) return null;

  const start = async () => {
    setLoading(true);
    try {
      const res = await api.startConversation(selected || undefined);
      onStarted(res.conversation.id);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-[#DCE2DB] shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E7ECE6]">
          <h3 className="text-sm font-semibold text-[#17211C] flex items-center gap-1.5">
            <Play className="w-4 h-4 text-[#0F6B4B]" /> Start Live NDR WhatsApp Simulation
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#F2F5F1] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-xs text-[#54645B]">
            Pick any shipment from the pilot pack. You’ll chat as the customer in English, Hinglish, Hindi, or Tamil—and watch the pincode check, guardrails, and idempotent TMS write-back happen live.
          </p>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="w-full text-xs px-3 py-2 rounded-lg border border-[#D4DCD3] bg-[#FAFBF9] font-mono"
          >
            {awbs.map((a) => (
              <option key={a.awb} value={a.awb}>
                {a.awb} · {a.brand} · {a.reason_code} · A{a.attempt_no} · {a.city} (₹{a.cod_amount})
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-3 py-1.5 text-xs rounded-lg border border-[#D4DCD3] cursor-pointer">
              Cancel
            </button>
            <button
              onClick={start}
              disabled={loading}
              className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#0F6B4B] text-white hover:bg-[#0B533A] cursor-pointer"
            >
              {loading ? 'Starting…' : 'Start Chat'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BrandConfigModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, onClose, onSaved }) => {
  const [brands, setBrands] = useState<BrandConfig[]>([]);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api.listBrands().then((r) => setBrands(r.brands));
  }, [open]);

  if (!open) return null;

  const updateTone = async (b: BrandConfig, tone: BrandConfig['tone']) => {
    setSaving(b.brand);
    try {
      const { brand: updated } = await api.updateBrand(b.brand, { tone });
      setBrands((prev) => prev.map((x) => (x.brand === updated.brand ? updated : x)));
      onSaved();
    } finally {
      setSaving(null);
    }
  };

  const togglePrepaid = async (b: BrandConfig) => {
    setSaving(b.brand);
    try {
      const has = b.allowed_actions.includes('prepaid');
      const allowed_actions: BrandConfig['allowed_actions'] = has
        ? b.allowed_actions.filter((a) => a !== 'prepaid')
        : [...b.allowed_actions, 'prepaid'];
      const { brand: updated } = await api.updateBrand(b.brand, { allowed_actions });
      setBrands((prev) => prev.map((x) => (x.brand === updated.brand ? updated : x)));
      onSaved();
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-[#DCE2DB] shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E7ECE6]">
          <h3 className="text-sm font-semibold text-[#17211C] flex items-center gap-1.5">
            <Settings2 className="w-4 h-4 text-[#0F6B4B]" /> Per-Brand Policy Config (G2)
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#F2F5F1] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 divide-y divide-[#EDF1EC]">
          {brands.map((b) => (
            <div key={b.brand} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#17211C]">{b.brand}</div>
                <div className="text-[10px] text-[#66766D]">
                  Support: {b.support_phone} · Languages: {b.languages.join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={b.tone}
                  disabled={saving === b.brand}
                  onChange={(e) => updateTone(b, e.target.value as BrandConfig['tone'])}
                  className="text-[11px] px-2 py-1 rounded border border-[#D4DCD3] bg-white"
                >
                  <option value="friendly">Tone: Friendly</option>
                  <option value="formal">Tone: Formal</option>
                  <option value="crisp">Tone: Crisp</option>
                </select>
                <button
                  onClick={() => togglePrepaid(b)}
                  disabled={saving === b.brand}
                  className={`text-[10px] font-medium px-2 py-1 rounded border cursor-pointer ${
                    b.allowed_actions.includes('prepaid')
                      ? 'border-[#0F6B4B] bg-[#E8F4EE] text-[#0F6B4B]'
                      : 'border-[#D4DCD3] bg-[#F5F6F3] text-[#6B7B72]'
                  }`}
                >
                  Prepaid {b.allowed_actions.includes('prepaid') ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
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
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load eval report'));
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-[#DCE2DB] shadow-xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E7ECE6]">
          <h3 className="text-sm font-semibold text-[#17211C] flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-[#0F6B4B]" /> 300-Conversation Eval Harness (G1)
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#F2F5F1] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 space-y-4">
          {error && <p className="text-xs text-[#B42318]">{error}</p>}
          {report && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-[#E5EAE4] bg-[#F7FBF8] p-3">
                  <div className="text-[11px] text-[#5B6B62]">Outcome Accuracy</div>
                  <div className="text-2xl font-bold text-[#0F6B4B] flex items-center gap-1">
                    {report.accuracy_pct}% <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="text-[10px] text-[#6E7E75]">
                    {report.passed} / {report.total} passed
                  </div>
                </div>
                <div className="rounded-lg border border-[#E5EAE4] bg-[#FAFBF9] p-3">
                  <div className="text-[11px] text-[#5B6B62]">Cost / Rescued</div>
                  <div className="text-2xl font-bold text-[#0F6B4B]">₹{report.avg_cost_per_rescued_inr.toFixed(2)}</div>
                  <div className="text-[10px] text-[#6E7E75]">Finance cap: ₹10.00</div>
                </div>
                <div className="rounded-lg border border-[#E5EAE4] bg-[#FAFBF9] p-3">
                  <div className="text-[11px] text-[#5B6B62]">Est. RTO Saved</div>
                  <div className="text-2xl font-bold text-[#17211C]">
                    ₹{report.rto_saved_estimate_inr.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-[#6E7E75]">{report.rescued_count} rescued parcels</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-semibold text-[#2F3E36] mb-1.5">By Language</h4>
                  <div className="space-y-1">
                    {Object.entries(report.by_language).map(([lang, s]) => (
                      <div key={lang} className="flex justify-between text-xs px-2 py-1 rounded bg-[#F6F8F5]">
                        <span className="font-mono">{lang}</span>
                        <span className="font-medium text-[#0F6B4B]">
                          {s.accuracy_pct}% ({s.passed}/{s.total})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-[#2F3E36] mb-1.5">By Gold Action</h4>
                  <div className="space-y-1">
                    {Object.entries(report.by_action).map(([act, s]) => (
                      <div key={act} className="flex justify-between text-xs px-2 py-1 rounded bg-[#F6F8F5]">
                        <span className="font-mono">{act}</span>
                        <span className="font-medium text-[#0F6B4B]">
                          {s.accuracy_pct}% ({s.passed}/{s.total})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {report.failures.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-[#B42318] mb-1">Sample Failures ({report.failures.length})</h4>
                  <div className="space-y-1 text-[11px] font-mono bg-[#FEF2F2] p-2 rounded">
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
      </div>
    </div>
  );
};
