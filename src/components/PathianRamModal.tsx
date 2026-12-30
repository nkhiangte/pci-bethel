import React from 'react';
import { X, Globe, ExternalLink, Calculator, ShieldCheck, HeartHandshake } from 'lucide-react';
import { PATHIAN_RAM_WEB_URL } from '../utils/pathianRamLauncher';

interface PathianRamModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PathianRamModal: React.FC<PathianRamModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-church-900 via-church-800 to-church-900 text-white p-6 relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-slate-300 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center space-x-3 mb-2">
            <div className="p-3 bg-amber-500/20 border border-amber-400/40 rounded-xl text-amber-300">
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 bg-amber-900/40 px-2 py-0.5 rounded-md">
                For Finance Committee Only
              </span>
              <h2 className="text-2xl font-serif font-bold text-white leading-tight mt-0.5">
                Pathian Ram (for finance committee only)
              </h2>
            </div>
          </div>
          <p className="text-xs text-church-200 mt-2 leading-relaxed">
            Champhai Bethel Kohhran Finance Committee tana buatsaih Pathian Ram portal.
          </p>
        </div>

        <div className="p-6 bg-slate-50/50">
          <div className="p-4 rounded-xl border bg-church-50/60 border-church-300">
            <div className="flex items-start space-x-3">
              <div className="p-2.5 bg-church-800 text-white rounded-xl shadow-xs mt-0.5 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pathian Ram Online Portal
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  For Finance Committee members only.
                </p>
                <p className="text-[11px] text-church-700 font-mono mt-1">
                  {PATHIAN_RAM_WEB_URL}
                </p>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500 font-medium flex items-center space-x-1">
                <ShieldCheck className="w-3.5 h-3.5 text-church-600" />
                <span>Finance Committee Portal</span>
              </span>
              <a
                href={PATHIAN_RAM_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-church-800 hover:bg-church-900 text-white font-bold rounded-lg text-xs flex items-center space-x-1.5 shadow-xs transition-colors"
              >
                <Globe className="w-4 h-4" />
                <span>Open Portal</span>
                <ExternalLink className="w-3 h-3 ml-0.5 opacity-80" />
              </a>
            </div>
          </div>
        </div>

        <div className="p-4 bg-slate-100 border-t border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-2 text-[11px] text-slate-500">
            <HeartHandshake className="w-4 h-4 text-church-600" />
            <span>Bethel Presbyterian Kohhran Finance Committee</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg text-xs transition-colors"
          >
            Close / Khâr rawh
          </button>
        </div>
      </div>
    </div>
  );
};
