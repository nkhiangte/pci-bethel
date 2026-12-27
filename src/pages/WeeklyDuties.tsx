import React, { useState, useEffect } from 'react';
import { db } from '../services/firebase';
import { WeeklyDuty, ProgramField } from '../types';
import {
  ChevronLeft,
  Radio,
  Music,
  Volume2,
  Flower2,
  Mic2,
  Clock,
  Calendar,
  Edit,
  Archive,
  ArrowRight,
  Loader,
  Check,
  X,
  RefreshCw,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { getConstants } from '../constants';
import {
  applyDutyRolloverViewGuard,
  formatDefaultMonthTitle,
  formatDefaultWeekRange,
  getLatestSunday5pmCycle,
  hasWeeklyDutyContent,
} from '../utils/weeklyDutyRollover';

const WeeklyDuties: React.FC = () => {
  const { language, t } = useLanguage();
  const { isAdmin } = useAuth();
  const { weeklyDuty: staticDuty } = getConstants(language);
  const navigate = useNavigate();

  const [weeklyDuty, setWeeklyDuty] = useState<WeeklyDuty>(() => ({
    ...staticDuty,
    weekRange: formatDefaultWeekRange(),
    month: formatDefaultMonthTitle(),
  }));
  const [loading, setLoading] = useState(true);
  const [editingWeekTitle, setEditingWeekTitle] = useState(false);
  const [weekTitleDraft, setWeekTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const fallbackDuty: WeeklyDuty = {
      ...staticDuty,
      weekRange: formatDefaultWeekRange(),
      month: formatDefaultMonthTitle(),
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
        console.error('Failed to fetch weekly duties:', err);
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
      const nextWeekly = getLatestSunday5pmCycle().nextCutoffUtcMs;
      const delayMs = Math.min(MAX_TIMEOUT_MS, Math.max(1000, nextWeekly - Date.now() + 1500));
      timer = setTimeout(() => {
        setWeeklyDuty((prev) => applyDutyRolloverViewGuard(prev));
        schedule();
      }, delayMs);
    };
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  const startEditingWeekTitle = () => {
    setWeekTitleDraft(weeklyDuty.weekRange || formatDefaultWeekRange());
    setTitleError(null);
    setEditingWeekTitle(true);
  };

  const handleSaveWeekTitle = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = weekTitleDraft.trim() || formatDefaultWeekRange();
    const updatedDuty: WeeklyDuty = {
      ...weeklyDuty,
      id: weeklyDuty.id || 'current',
      weekRange: trimmed,
      lastCycleKey: weeklyDuty.lastCycleKey || getLatestSunday5pmCycle().cycleKey,
      updatedAt: new Date().toISOString(),
    };

    if (!db || !db.collection) {
      setWeeklyDuty(updatedDuty);
      setEditingWeekTitle(false);
      return;
    }

    setSavingTitle(true);
    setTitleError(null);
    try {
      await db.collection('weeklyDuties').doc('current').set(updatedDuty, { merge: true });
      setWeeklyDuty(updatedDuty);
      setEditingWeekTitle(false);
    } catch (err: any) {
      console.error('Failed to update week title:', err);
      setTitleError(err?.message || 'Failed to save week title.');
    } finally {
      setSavingTitle(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader className="animate-spin text-church-600" size={32} />
      </div>
    );
  }

  const primaryDuties = [
    {
      label: t.home.worshipLeader,
      value: weeklyDuty.zaiHruaitu,
      icon: Mic2,
    },
    {
      label: t.home.pianist,
      value: weeklyDuty.pianoTumtu,
      icon: Music,
    },
    {
      label: t.home.songConductor,
      value: weeklyDuty.hlaHriltu,
      icon: Radio,
    },
    {
      label: t.home.lightSound,
      value: weeklyDuty.lightAndSoundDuty,
      icon: Volume2,
    },
    {
      label: t.home.floralDecoration,
      value: weeklyDuty.pangparKhawitu,
      icon: Flower2,
    },
  ];

  const getFilledItems = (items?: ProgramField[]) =>
    (items || []).filter((item) => item?.value && item.value.trim().length > 0);

  const serviceSections = [
    {
      title: weeklyDuty.serviceTitles?.sundaySchool || 'Sunday School',
      time: weeklyDuty.serviceTimes?.sundaySchool || '',
      items: getFilledItems(weeklyDuty.servicePrograms?.sundaySchool),
    },
    {
      title: weeklyDuty.serviceTitles?.morning || 'Chawhnu Inkhawm',
      time: weeklyDuty.serviceTimes?.morning || '',
      items: getFilledItems(weeklyDuty.servicePrograms?.morning),
    },
    {
      title: weeklyDuty.serviceTitles?.evening || 'Zan Inkhawm',
      time: weeklyDuty.serviceTimes?.evening || '',
      items: getFilledItems(weeklyDuty.servicePrograms?.evening),
    },
  ].filter((section) => section.items.length > 0);

  const midWeekSections = [weeklyDuty.midWeek?.nilai, weeklyDuty.midWeek?.inrinni].filter(
    (sec) =>
      sec &&
      ['hruaitu', 'tantu', 'thupui', 'thuhriltu'].some(
        (k) => typeof sec[k] === 'string' && sec[k].trim().length > 0
      )
  );

  const hasContent = hasWeeklyDutyContent(weeklyDuty);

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
              to="/monthly-duties"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-church-700 hover:text-church-900 bg-white border border-slate-200 hover:border-church-300 px-3.5 py-2 rounded-lg transition shadow-xs"
            >
              <span>Monthly Duties</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/archives?category=Weekly%20Program"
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
          <div className="bg-church-900 text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <Radio size={28} className="text-church-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <h1 className="text-lg sm:text-xl font-black uppercase tracking-[0.2em]">
                  {t.home.ministersWeek}
                </h1>
                {editingWeekTitle && isAdmin ? (
                  <form onSubmit={handleSaveWeekTitle} className="mt-3 space-y-2 max-w-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={weekTitleDraft}
                        onChange={(e) => setWeekTitleDraft(e.target.value)}
                        placeholder={`e.g. ${formatDefaultWeekRange()}`}
                        className="flex-1 min-w-[180px] bg-white text-slate-900 text-sm font-semibold px-3 py-2 rounded-lg border border-church-300 focus:outline-none focus:ring-2 focus:ring-church-400"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setWeekTitleDraft(formatDefaultWeekRange())}
                        className="inline-flex items-center gap-1 text-xs font-bold bg-church-800 hover:bg-church-700 text-church-100 px-2.5 py-2 rounded-lg border border-church-700 transition"
                        title="Use current week"
                      >
                        <RefreshCw size={13} /> Current
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextWeekDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
                          setWeekTitleDraft(formatDefaultWeekRange(nextWeekDate));
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold bg-church-800 hover:bg-church-700 text-church-100 px-2.5 py-2 rounded-lg border border-church-700 transition"
                        title="Use next week"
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
                          setEditingWeekTitle(false);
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
                      <span>{weeklyDuty.weekRange || formatDefaultWeekRange()}</span>
                    </p>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={startEditingWeekTitle}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-church-200 hover:text-white bg-church-800/80 hover:bg-church-700 px-2.5 py-1 rounded-md border border-church-700 transition"
                      >
                        <Edit size={12} /> Edit Week Title
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-10 space-y-10">
            {!hasContent ? (
              <div className="text-center py-12 border border-dashed border-slate-200 rounded-2xl bg-slate-50/70">
                <p className="text-slate-600 font-medium">
                  Kar thar rawngbawltu ruatna dah luh a la ni rih lo.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Weekly duty assignments have not been posted for this cycle yet.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {primaryDuties.map((duty, idx) => {
                    const Icon = duty.icon;
                    const isLastFull = idx === primaryDuties.length - 1;
                    return (
                      <div
                        key={duty.label}
                        className={`flex items-start gap-4 p-5 rounded-2xl bg-slate-50 border border-slate-100 hover:border-church-200 transition-colors ${
                          isLastFull ? 'sm:col-span-2' : ''
                        }`}
                      >
                        <div className="p-3 rounded-xl bg-white text-church-600 border border-slate-100 shadow-xs shrink-0">
                          <Icon size={20} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.18em] mb-1">
                            {duty.label}
                          </p>
                          <p className="text-base font-bold text-slate-800 break-words">
                            {duty.value?.trim() || '-'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {serviceSections.length > 0 && (
                  <div className="space-y-6 pt-4 border-t border-slate-100">
                    <h2 className="text-sm font-black text-slate-700 uppercase tracking-[0.2em]">
                      Sunday Service Programs
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {serviceSections.map((section) => (
                        <div
                          key={section.title}
                          className="p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-3"
                        >
                          <div className="border-b border-slate-200 pb-2">
                            <h3 className="font-bold text-slate-800 text-base">{section.title}</h3>
                            {section.time && (
                              <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                <Clock size={12} />
                                <span>{section.time}</span>
                              </p>
                            )}
                          </div>
                          <div className="space-y-2">
                            {section.items.map((item) => (
                              <div key={item.id || item.label}>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                  {item.label}
                                </span>
                                <span className="text-sm font-semibold text-slate-800">
                                  {item.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {midWeekSections.length > 0 && (
                  <div className="space-y-6 pt-4 border-t border-slate-100">
                    <h2 className="text-sm font-black text-slate-700 uppercase tracking-[0.2em]">
                      Mid-Week Services
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {midWeekSections.map((sec: any, idx: number) => (
                        <div
                          key={sec.title || idx}
                          className="p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-2"
                        >
                          <div className="border-b border-slate-200 pb-2 mb-2">
                            <h3 className="font-bold text-slate-800">{sec.title}</h3>
                            {sec.time && (
                              <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                <Clock size={12} />
                                <span>{sec.time}</span>
                              </p>
                            )}
                          </div>
                          {sec.hruaitu && (
                            <p className="text-sm text-slate-700">
                              <span className="font-semibold text-slate-900">Hruaitu:</span>{' '}
                              {sec.hruaitu}
                            </p>
                          )}
                          {sec.tantu && (
                            <p className="text-sm text-slate-700">
                              <span className="font-semibold text-slate-900">Ṭantu:</span>{' '}
                              {sec.tantu}
                            </p>
                          )}
                          {sec.thuhriltu && (
                            <p className="text-sm text-slate-700">
                              <span className="font-semibold text-slate-900">Thuhriltu:</span>{' '}
                              {sec.thuhriltu}
                            </p>
                          )}
                          {sec.thupui && (
                            <p className="text-sm text-slate-700">
                              <span className="font-semibold text-slate-900">Thupui:</span>{' '}
                              {sec.thupui}
                            </p>
                          )}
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
    </div>
  );
};

export default WeeklyDuties;
