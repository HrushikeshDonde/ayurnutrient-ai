import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Terminal,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { ApiTraceEntry } from '../types';

interface ApiTraceDrawerProps {
  entries: ApiTraceEntry[];
  isOpen: boolean;
  onToggle: () => void;
}

export default function ApiTraceDrawer({
  entries,
  isOpen,
  onToggle,
}: ApiTraceDrawerProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const activeEntry =
    entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;

  const formattedJson = activeEntry
    ? JSON.stringify(activeEntry.rawJson, null, 2)
    : '';

  const handleCopy = async () => {
    if (!formattedJson) return;
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  return (
    <section className="no-print mt-12 border border-[#CFE0D7] bg-white rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left bg-[#F4F9F6] hover:bg-[#EAF3EE] transition-colors cursor-pointer"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-[#1B4332] shrink-0" />
          <span className="text-sm font-semibold text-[#1B4332] whitespace-nowrap">
            Live Gemini API Trace
          </span>
          <span className="hidden sm:inline text-xs text-[#597166] font-mono truncate">
            {entries.length > 0
              ? `${Array.from(new Set(entries.map((e) => e.model))).join(' · ')} · ${entries.length} call${entries.length > 1 ? 's' : ''} logged`
              : 'gemini-4-carbon · gemini-decision-1 · gemini-live-1 · ready'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-[#2D6A4F] shrink-0">
          <span>{isOpen ? 'Hide trace' : 'Inspect JSON'}</span>
          {isOpen ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronUp className="w-4 h-4" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-[#D5E4DC] p-5 bg-[#FFFFFF]">
          {entries.length === 0 ? (
            <p className="text-sm text-[#597166]">
              No Gemini API calls yet. Load the synthetic demo reports or upload your own labs, then click{' '}
              <span className="font-semibold text-[#1B4332]">Analyze Health History</span> to inspect live requests and raw structured JSON.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Call history list */}
              <div className="lg:col-span-4 space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {entries.map((entry) => {
                  const active = activeEntry?.id === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      className={`w-full text-left rounded-lg border px-3.5 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EAF3EE] border-[#2D6A4F]'
                          : 'bg-[#F8FCFA] border-[#E2ECE7] hover:border-[#BFD5C9]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B4332] truncate">
                          {entry.status === 'success' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                          )}
                          {entry.endpoint}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#597166] shrink-0">
                          {entry.httpStatus} · {entry.durationMs}ms
                        </span>
                      </div>
                      <p className="text-xs text-[#334B40] mt-1 truncate">
                        {entry.label}
                      </p>
                      <p className="text-[10px] font-mono text-[#687F74] mt-0.5 truncate">
                        {entry.model} · {entry.timestamp}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Raw JSON inspector */}
              {activeEntry && (
                <div className="lg:col-span-8 flex flex-col min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="text-xs text-[#334B40] space-x-2">
                      <span className="font-mono font-semibold text-[#1B4332]">
                        {activeEntry.model}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        HTTP {activeEntry.httpStatus}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {activeEntry.durationMs} ms
                      </span>
                      {activeEntry.interactionId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#597166]">
                            id: {activeEntry.interactionId.slice(0, 24)}
                            {activeEntry.interactionId.length > 24 ? '…' : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1B4332] bg-[#F4F9F6] hover:bg-[#EAF3EE] border border-[#D5E4DC] rounded-md transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#2D6A4F]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy JSON
                        </>
                      )}
                    </button>
                  </div>
                  {activeEntry.payloadSummary && (
                    <p className="text-xs text-[#597166] mb-2">
                      {activeEntry.payloadSummary}
                    </p>
                  )}
                  <pre className="bg-[#12261E] text-[#E6F2EC] rounded-lg p-4 text-xs font-mono leading-relaxed overflow-auto max-h-[300px] border border-[#1B4332]">
                    {formattedJson}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
