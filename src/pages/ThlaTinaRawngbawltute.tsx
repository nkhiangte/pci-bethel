import React, { useState, useEffect } from 'react';
import { db } from '../services/firebase';
import { WeeklyDuty } from '../types';
import { ChevronLeft, Users, UserCircle, ClipboardList, Calendar, Edit, Archive, ArrowRight, Check, X, RefreshCw, Loader } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { getConstants } from '../constants';
import {
  applyDutyRolloverViewGuard,
  cleanAndSplitRosterNames,
  formatDefaultMonthTitle,
  formatDefaultWeekRange,
  getLatestMonthlyCycle,
} from '../utils/weeklyDutyRollover';

const ThlaTinaRawngbawltute: React.FC = () => {
  const { language, t } = useLanguage();
  const { isAdmin } = useAuth();
  const { weeklyDuty: staticDuty } = getConstants(language);
  const navigate = useNavigate();

  const [weeklyDuty, setWeeklyDuty] = useState<WeeklyDuty>(() => ({
    ...staticDuty,
    month: formatDefaultMonthTitle(),
    weekRange: formatDefaultWeekRange(),
  }));
  const [loading, setLoading] = useState(true);
  const [editingMonthTitle, setEditingMonthTitle] = useState(false);
  const [monthTitleDraft, setMonthTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const fallbackDuty: WeeklyDuty = {
      ...staticDuty,
      month: formatDefaultMonthTitle(),
      weekRange: formatDefaultWeekRange(),
    };
    const fetchData = async () => {
      setLoading(true);
      if (!db || !db.collection) {
        setWeeklyDuty(fallbackDuty);
        setLoading(false);
        return;
      }
      try {
        const dutyDoc = await db.collection('weeklyDuties').doc('current').get();
        if (dutyDoc.exists) {
          setWeeklyDuty(applyDutyRolloverViewGuard(dutyDoc.data() as WeeklyDuty));
        } else {
          setWeeklyDuty(fallbackDuty);
        }
      } catch (err) {
        console.error("Failed to fetch duties", err);
        setWeeklyDuty(fallbackDuty);
      }
      setLoading(false);
    };

    fetchData();
  }, [staticDuty]);

  useEffect(() => {
    const MAX_TIMEOUT_MS = 12 * 60 * 60 * 1000;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const nextMonthly = getLatestMonthlyCycle().nextCutoffUtcMs;
      const delayMs = Math.min(MAX_TIMEOUT_MS, Math.max(1000, nextMonthly - Date.now() + 1500));
      timer = setTimeout(() => {
        setWeeklyDuty(prev => applyDutyRolloverViewGuard(prev));
        schedule();
      }, delayMs);
    };
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  const startEditingMonthTitle = () => {
    setMonthTitleDraft(weeklyDuty.month || formatDefaultMonthTitle());
    setTitleError(null);
    setEditingMonthTitle(true);
  };

  const handleSaveMonthTitle = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = monthTitleDraft.trim() || formatDefaultMonthTitle();
    const updatedDuty: WeeklyDuty = {
      ...weeklyDuty,
      id: weeklyDuty.id || 'current',
      month: trimmed,
      lastMonthlyCycleKey: weeklyDuty.lastMonthlyCycleKey || getLatestMonthlyCycle().monthKey,
      monthlyUpdatedAt: new Date().toISOString(),
    };

    if (!db || !db.collection) {
      setWeeklyDuty(updatedDuty);
      setEditingMonthTitle(false);
      return;
    }

    setSavingTitle(true);
    setTitleError(null);
    try {
      await db.collection('weeklyDuties').doc('current').set(updatedDuty, { merge: true });
      setWeeklyDuty(updatedDuty);
      setEditingMonthTitle(false);
    } catch (err: any) {
      console.error('Failed to update month title:', err);
      setTitleError(err?.message || 'Failed to save month title.');
    } finally {
      setSavingTitle(false);
    }
  };

  if (loading) {
     return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
            <div className="animate-spin text-church-600">
               <ClipboardList size={32} />
            </div>
        </div>
     )
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="group inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-church-600 transition-colors"
          >
            <ChevronLeft size={16} className="transition-transform group-hover:-translate-x-1" />
            Back
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/weekly-duties"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-church-700 hover:text-church-900 bg-white border border-slate-200 hover:border-church-300 px-3.5 py-2 rounded-lg transition shadow-xs"
            >
              <span>Weekly Duties</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/archives?category=Monthly%20Duty"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3.5 py-2 rounded-lg transition shadow-xs"
            >
              <Archive size={14} />
              <span>Archives</span>
            </Link>
            {isAdmin && (
              <Link
                to="/admin/duties"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-church-600 hover:bg-church-700 px-3.5 py-2 rounded-lg transition shadow-xs"
              >
                <Edit size={14} />
                <span>Manage Duties</span>
              </Link>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-[2.5rem] shadow-sm overflow-hidden flex flex-col">
            <div className="bg-church-900 text-white p-6 sm:p-8 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                    <ClipboardList size={28} className="text-church-300 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                        <h1 className="text-lg sm:text-xl font-black uppercase tracking-[0.2em]">{t.home.ministersMonth}</h1>
                        {editingMonthTitle && isAdmin ? (
                          <form onSubmit={handleSaveMonthTitle} className="mt-3 space-y-2 max-w-xl">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={monthTitleDraft}
                                onChange={(e) => setMonthTitleDraft(e.target.value)}
                                placeholder={`e.g. ${formatDefaultMonthTitle()}`}
                                className="flex-1 min-w-[180px] bg-white text-slate-900 text-sm font-semibold px-3 py-2 rounded-lg border border-church-300 focus:outline-none focus:ring-2 focus:ring-church-400"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => setMonthTitleDraft(formatDefaultMonthTitle())}
                                className="inline-flex items-center gap-1 text-xs font-bold bg-church-800 hover:bg-church-700 text-church-100 px-2.5 py-2 rounded-lg border border-church-700 transition"
                                title="Use current month"
                              >
                                <RefreshCw size={13} /> Current
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const cycle = getLatestMonthlyCycle();
                                  const nextMonthDate = new Date(cycle.nextCutoffUtcMs + 60 * 60 * 1000);
                                  setMonthTitleDraft(formatDefaultMonthTitle(nextMonthDate));
                                }}
                                className="inline-flex items-center gap-1 text-xs font-bold bg-church-800 hover:bg-church-700 text-church-100 px-2.5 py-2 rounded-lg border border-church-700 transition"
                                title="Use next month"
                              >
                                Next
                              </button>
                              <button
                                type="submit"
                                disabled={savingTitle}
                                className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 rounded-lg transition disabled:opacity-50"
                              >
                                {savingTitle ? <Loader size={13} className="animate-spin" /> : <Check size={13} />}
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMonthTitle(false);
                                  setTitleError(null);
                                }}
                                className="inline-flex items-center gap-1 text-xs font-bold bg-church-800 hover:bg-church-700 text-slate-200 px-2.5 py-2 rounded-lg transition"
                              >
                                <X size={13} /> Cancel
                              </button>
                            </div>
                            {titleError && <p className="text-xs text-rose-300 font-medium">{titleError}</p>}
                          </form>
                        ) : (
                          <div className="mt-1 flex flex-wrap items-center gap-3">
                            <p className="text-church-200 text-sm flex items-center gap-2">
                              <Calendar size={14} className="shrink-0" />
                              <span>{weeklyDuty.month || formatDefaultMonthTitle()}</span>
                            </p>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={startEditingMonthTitle}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-church-200 hover:text-white bg-church-800/80 hover:bg-church-700 px-2.5 py-1 rounded-md border border-church-700 transition"
                              >
                                <Edit size={12} /> Edit Month Title
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                </div>
            </div>
            
            <div className="p-6 sm:p-10 space-y-12">
                {(() => {
                  const cleanCounters = cleanAndSplitRosterNames(weeklyDuty.thawhlawmChiartute);
                  const cleanUshers = cleanAndSplitRosterNames(weeklyDuty.ushers);
                  const cleanBuhfaitham = cleanAndSplitRosterNames(weeklyDuty.buhfaithamHralhtute);

                  return (
                    <>
                      {/* Offering Counters */}
                      <div className="space-y-6">
                          <div className="flex items-center gap-3 pb-4 border-b-2 border-church-50">
                              <div className="p-3 bg-church-50 rounded-xl text-church-600">
                                  <Users size={24} />
                              </div>
                              <h5 className="text-lg font-black text-slate-800 uppercase tracking-widest">{t.home.offeringCounters}</h5>
                          </div>
                          
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              {cleanCounters.map((name, i) => (
                                  <div key={i} className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 hover:border-church-200 transition-colors">
                                      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white text-church-600 font-black shadow-sm text-sm border border-slate-100 shrink-0">{i + 1}</span>
                                      <span className="font-bold text-slate-700 text-base">{name}</span>
                                  </div>
                              ))}
                              {cleanCounters.length === 0 && (
                                  <div className="col-span-full p-4 text-center text-slate-500 italic">No members assigned</div>
                              )}
                          </div>
                      </div>

                      {/* Ushers */}
                      <div className="space-y-6">
                          <div className="flex items-center gap-3 pb-4 border-b-2 border-church-50">
                              <div className="p-3 bg-church-50 rounded-xl text-church-600">
                                  <UserCircle size={24} />
                              </div>
                              <h5 className="text-lg font-black text-slate-800 uppercase tracking-widest">{t.home.ushers}</h5>
                          </div>
                          
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              {cleanUshers.map((name, i) => (
                                  <div key={i} className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 hover:border-church-200 transition-colors">
                                      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white text-church-600 font-black shadow-sm text-sm border border-slate-100 shrink-0">{i + 1}</span>
                                      <span className="font-bold text-slate-700 text-base">{name}</span>
                                  </div>
                              ))}
                              {cleanUshers.length === 0 && (
                                  <div className="col-span-full p-4 text-center text-slate-500 italic">No members assigned</div>
                              )}
                          </div>
                      </div>
                      
                      {/* Buhfaitham Hralhtute */}
                      {cleanBuhfaitham.length > 0 && (
                          <div className="space-y-6">
                              <div className="flex items-center gap-3 pb-4 border-b-2 border-church-50">
                                  <div className="p-3 bg-church-50 rounded-xl text-church-600">
                                      <Users size={24} />
                                  </div>
                                  <h5 className="text-lg font-black text-slate-800 uppercase tracking-widest">Buhfaitham Hralhtute</h5>
                              </div>
                              
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                  {cleanBuhfaitham.map((name, i) => (
                                      <div key={i} className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100 hover:border-church-200 transition-colors">
                                          <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white text-church-600 font-black shadow-sm text-sm border border-slate-100 shrink-0">{i + 1}</span>
                                          <span className="font-bold text-slate-700 text-base">{name}</span>
                                      </div>
                                  ))}
                              </div>
                          </div>
                      )}
                    </>
                  );
                })()}
            </div>
        </div>
      </div>
    </div>
  );
};

export default ThlaTinaRawngbawltute;
