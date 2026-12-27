
import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../services/firebase';
import { WeeklyDuty } from '../types';
import { getConstants } from '../constants';
import { Loader, Save, ArrowLeft, Plus, Trash, GripVertical, Share2, Copy, Check, MessageCircle, Send, Bell, Archive, Clock, CheckCircle2, Calendar, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { findContactByName, getWhatsAppLink, generateReminderMessage, getReminderTemplate, sendTwilioMessage } from '../services/notificationService';
import {
  archiveAndResetAllDutiesIfDue,
  archiveAndResetMonthlyDutiesIfDue,
  archiveAndResetWeeklyDutiesIfDue,
  cleanAndSplitRosterNames,
  formatDefaultMonthTitle,
  formatDefaultWeekRange,
  getLatestMonthlyCycle,
  getLatestSunday5pmCycle,
  hasMonthlyDutyContent,
  hasWeeklyDutyContent,
  withAutoDutyTitles,
} from '../utils/weeklyDutyRollover';

const AdminDuties: React.FC = () => {
  const { isAdmin } = useAuth();
  const [duties, setDuties] = useState<WeeklyDuty | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [archivingMode, setArchivingMode] = useState<'weekly' | 'monthly' | null>(null);
  const [confirmArchiveType, setConfirmArchiveType] = useState<'weekly' | 'monthly' | null>(null);
  const [rolloverBanner, setRolloverBanner] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [template, setTemplate] = useState('');

  useEffect(() => {
    fetchDuties();
    const initTemplate = async () => {
      const t = await getReminderTemplate('mizo');
      setTemplate(t);
    };
    initTemplate();
  }, []);

  const normalizeDutyForAdmin = (raw: WeeklyDuty): WeeklyDuty => {
    const titled = withAutoDutyTitles(raw);
    return {
      ...titled,
      thawhlawmChiartute: cleanAndSplitRosterNames(titled.thawhlawmChiartute),
      ushers: cleanAndSplitRosterNames(titled.ushers),
      buhfaithamHralhtute: cleanAndSplitRosterNames(titled.buhfaithamHralhtute),
    };
  };

  const fetchDuties = async () => {
    setLoading(true);
    if (!db || !db.collection) {
        setDuties(normalizeDutyForAdmin({
          ...getConstants('en').weeklyDuty,
          month: formatDefaultMonthTitle(),
          weekRange: formatDefaultWeekRange(),
        }));
        setLoading(false);
        return;
    }
    try {
      const { weekly, monthly, latestDuties } = await archiveAndResetAllDutiesIfDue(db);
      if (weekly.rolledOver || monthly.rolledOver) {
        if (latestDuties) setDuties(normalizeDutyForAdmin(latestDuties));
        const messages: string[] = [];
        if (weekly.rolledOver) {
          messages.push(
            weekly.archived
              ? `Weekly rollover completed: "${weekly.archiveTitle || 'Previous Week'}" archived to Weekly Program and weekly fields cleared.`
              : 'Weekly fields cleared for the new week (after Sunday 5:00 PM IST).'
          );
        }
        if (monthly.rolledOver) {
          messages.push(
            monthly.archived
              ? `Monthly rollover completed: "${monthly.archiveTitle || 'Previous Month'}" archived to Monthly Duties and Thawhlawm Chhiartute / Ushers cleared.`
              : 'Monthly fields cleared for the new month.'
          );
        }
        setRolloverBanner(messages.join(' '));
        setLoading(false);
        return;
      }

      if (latestDuties) {
        const normalized = normalizeDutyForAdmin(latestDuties);
        if (normalized.weekRange !== latestDuties.weekRange || normalized.month !== latestDuties.month) {
          await db.collection('weeklyDuties').doc('current').set(normalized, { merge: true });
        }
        setDuties(normalized);
        setLoading(false);
        return;
      }

      const doc = await db.collection('weeklyDuties').doc('current').get();
      if (doc.exists) {
        setDuties(normalizeDutyForAdmin(doc.data() as WeeklyDuty));
      } else {
        setDuties(normalizeDutyForAdmin({
          ...getConstants('en').weeklyDuty,
          month: formatDefaultMonthTitle(),
          weekRange: formatDefaultWeekRange(),
        }));
      }
    } catch (error) {
      console.error("Error fetching duties:", error);
      setDuties(normalizeDutyForAdmin({
        ...getConstants('en').weeklyDuty,
        month: formatDefaultMonthTitle(),
        weekRange: formatDefaultWeekRange(),
      }));
    }
    setLoading(false);
  };

  const handleFieldChange = (field: keyof WeeklyDuty, value: any) => {
    if (!duties) return;
    setDuties({ ...duties, [field]: value });
  };

  const handleArrayChange = (field: 'thawhlawmChiartute' | 'ushers' | 'buhfaithamHralhtute', value: string) => {
      if (!duties) return;
      const array = value.split('\n');
      setDuties({ ...duties, [field]: array });
  };

  const handleRosterPaste = (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    field: 'thawhlawmChiartute' | 'ushers' | 'buhfaithamHralhtute'
  ) => {
    const pasted = e.clipboardData?.getData('text');
    if (!pasted) return;

    e.preventDefault();
    const textarea = e.currentTarget;
    const currentValue = textarea.value;
    const start = textarea.selectionStart ?? currentValue.length;
    const end = textarea.selectionEnd ?? currentValue.length;

    const cleanedPasted = cleanAndSplitRosterNames(pasted).join('\n');
    const before = currentValue.slice(0, start);
    const after = currentValue.slice(end);
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
    const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');

    const combined =
      before +
      (needsLeadingNewline ? '\n' : '') +
      cleanedPasted +
      (needsTrailingNewline ? '\n' : '') +
      after;

    setDuties((prev) => (prev ? { ...prev, [field]: cleanAndSplitRosterNames(combined) } : prev));
  };

  const handleCleanRosterField = (field: 'thawhlawmChiartute' | 'ushers' | 'buhfaithamHralhtute') => {
    setDuties((prev) => (prev ? { ...prev, [field]: cleanAndSplitRosterNames(prev[field]) } : prev));
  };

  // Helper for deeply nested program fields
  const handleProgramFieldChange = (
      service: 'sundaySchool' | 'morning' | 'evening', 
      index: number, 
      key: 'label' | 'value', 
      newVal: string
  ) => {
      if (!duties) return;
      const updatedPrograms = { ...duties.servicePrograms };
      const currentServiceProgram = [...updatedPrograms[service]];
      currentServiceProgram[index] = { ...currentServiceProgram[index], [key]: newVal };
      updatedPrograms[service] = currentServiceProgram;
      setDuties({ ...duties, servicePrograms: updatedPrograms });
  };

  const addProgramField = (service: 'sundaySchool' | 'morning' | 'evening') => {
      if (!duties) return;
      const updatedPrograms = { ...duties.servicePrograms };
      updatedPrograms[service] = [...updatedPrograms[service], { id: Date.now().toString(), label: '', value: '' }];
      setDuties({ ...duties, servicePrograms: updatedPrograms });
  };

  const removeProgramField = (service: 'sundaySchool' | 'morning' | 'evening', index: number) => {
      if (!duties) return;
      const updatedPrograms = { ...duties.servicePrograms };
      const currentServiceProgram = [...updatedPrograms[service]];
      currentServiceProgram.splice(index, 1);
      updatedPrograms[service] = currentServiceProgram;
      setDuties({ ...duties, servicePrograms: updatedPrograms });
  };

  const handleSave = async () => {
      if (!db || !db.collection || !duties) return;
      setSaving(true);
      try {
          const weeklyCycle = getLatestSunday5pmCycle();
          const monthlyCycle = getLatestMonthlyCycle();
          const nowIso = new Date().toISOString();
          const payload: WeeklyDuty = withAutoDutyTitles({
              ...duties,
              id: duties.id || 'current',
              thawhlawmChiartute: cleanAndSplitRosterNames(duties.thawhlawmChiartute),
              ushers: cleanAndSplitRosterNames(duties.ushers),
              buhfaithamHralhtute: cleanAndSplitRosterNames(duties.buhfaithamHralhtute),
              lastCycleKey: weeklyCycle.cycleKey,
              updatedAt: nowIso,
              lastMonthlyCycleKey: monthlyCycle.monthKey,
              monthlyUpdatedAt: nowIso,
          });
          await db.collection('weeklyDuties').doc('current').set(payload);
          setDuties(payload);
          setRolloverBanner('Duties saved. Weekly fields auto-archive & reset every Sunday at 5:00 PM IST; monthly Thawhlawm Chhiartute & Ushers auto-archive & reset on the 1st of every month.');
      } catch (error) {
          console.error("Error saving:", error);
          setRolloverBanner('Failed to save duties. Please try again.');
      }
      setSaving(false);
  };

  const handleManualArchiveAndClear = async (mode: 'weekly' | 'monthly') => {
      if (!db || !db.collection || !duties) return;
      setArchivingMode(mode);
      setConfirmArchiveType(null);
      try {
          const currentPayload: WeeklyDuty = {
              ...duties,
              id: duties.id || 'current',
          };
          await db.collection('weeklyDuties').doc('current').set(currentPayload);

          if (mode === 'weekly') {
              const weeklyCycle = getLatestSunday5pmCycle();
              const result = await archiveAndResetWeeklyDutiesIfDue(db, { force: true });
              if (result.duties) setDuties(result.duties);
              setRolloverBanner(
                  result.archived
                      ? `Saved "${result.archiveTitle || 'Weekly Duties'}" to Archives (Weekly Program) and cleared weekly fields for the new week.`
                      : `Cleared weekly fields for the new week. Next auto-reset: ${weeklyCycle.nextCutoffDisplay}.`
              );
          } else {
              const monthlyCycle = getLatestMonthlyCycle();
              const result = await archiveAndResetMonthlyDutiesIfDue(db, { force: true });
              if (result.duties) setDuties(result.duties);
              setRolloverBanner(
                  result.archived
                      ? `Saved "${result.archiveTitle || 'Monthly Duties'}" to Archives (Monthly Duties) and cleared Thawhlawm Chhiartute & Ushers for the new month.`
                      : `Cleared monthly fields for the new month. Next auto-reset: ${monthlyCycle.nextCutoffDisplay}.`
              );
          }
      } catch (error) {
          console.error(`Error archiving & clearing ${mode} duties:`, error);
          setRolloverBanner(`Failed to archive and clear ${mode} duties.`);
      }
      setArchivingMode(null);
  };

  // --- Notification Logic ---

  const [sendingTwilio, setSendingTwilio] = useState(false);

  const sendTwilioWhatsApp = async (name: string, role: string) => {
      if (!duties || !name || !name.trim()) return;
      
      const contact = await findContactByName(name.trim());
      if (!contact || !contact.phone) {
          alert(`Could not find a phone number for ${name}. They might not be stored in KTP or Committee lists!`);
          return;
      }
      
      const message = generateReminderMessage(
        template,
        name.trim(),
        duties.weekRange,
        duties.month,
        role
      );

      setSendingTwilio(true);
      try {
          await sendTwilioMessage(contact.phone, message, 'whatsapp');
          alert(`Automated WhatsApp sent to ${name} successfully!`);
      } catch (err: any) {
          alert(`Error sending WhatsApp: ${err.message}. Please check your Twilio configuration.`);
      }
      setSendingTwilio(false);
  };

  const sendIndividualWhatsApp = async (name: string, role: string) => {
      if (!duties || !name || !name.trim()) return;
      
      const contact = await findContactByName(name.trim());
      const phone = contact?.phone || ''; // Fallback to manual entry if not found
      
      const message = generateReminderMessage(
        template,
        name.trim(),
        duties.weekRange,
        duties.month,
        role
      );

      const url = getWhatsAppLink(phone, message);
      window.open(url, '_blank');
  };

  const generateShareText = () => {
      if (!duties) return '';
      
      return `*CHAMPHAI BETHEL KOHHRAN*
*Inkhawm leh Rawngbawltu Ruatna*
_${duties.month} | ${duties.weekRange}_

🎵 *Zai Hruaitu:* ${duties.zaiHruaitu}
🎹 *Keyboard:* ${duties.pianoTumtu}
🎤 *Hla Hriltu:* ${duties.hlaHriltu}
🔊 *Light & Sound:* ${duties.lightAndSoundDuty}
🌸 *Pangpar:* ${duties.pangparKhawitu}

*PATHIANNI CHAWHNU*
${duties.servicePrograms.morning.map(p => `${p.label}: ${p.value}`).join('\n')}

*PATHIANNI ZAN*
${duties.servicePrograms.evening.map(p => `${p.label}: ${p.value}`).join('\n')}

*THAWHLALWM CHHIARTU*
${cleanAndSplitRosterNames(duties.thawhlawmChiartute).join(', ')}

*USHERS*
${cleanAndSplitRosterNames(duties.ushers).join(', ')}

_Hriattirna: A chunga hming tarlante khan mawhphurhna theuh i hlen ang u._`;
  };

  const handleCopyText = () => {
      const text = generateShareText();
      navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
      });
  };

  const handleOpenSMS = () => {
      const text = generateShareText();
      window.location.href = `sms:?body=${encodeURIComponent(text)}`;
  };

  // Reusable Input Component with Notify Button
  const DutyField = ({ label, fieldKey }: { label: string, fieldKey: keyof WeeklyDuty }) => (
      <div>
          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{label}</label>
          <div className="flex gap-2">
              <input 
                  className="flex-1 border p-3 rounded-lg text-slate-800" 
                  value={duties?.[fieldKey] as string || ''} 
                  onChange={e => handleFieldChange(fieldKey, e.target.value)} 
              />
              <button 
                  onClick={() => sendTwilioWhatsApp(duties?.[fieldKey] as string, label)}
                  disabled={sendingTwilio}
                  className="p-3 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition border border-blue-200 disabled:opacity-50"
                  title={`Send Automated WhatsApp (No Personal Number)`}
              >
                  <Send size={20} />
              </button>
              <button 
                  onClick={() => sendIndividualWhatsApp(duties?.[fieldKey] as string, label)}
                  className="p-3 bg-green-50 text-green-600 rounded-lg hover:bg-green-100 transition border border-green-200"
                  title={`Open Personal WhatsApp App`}
              >
                  <MessageCircle size={20} />
              </button>
          </div>
      </div>
  );

  // Reusable Component for Array Notifications
  const NotifyList = ({ names, role }: { names: string[], role: string }) => (
    <div className="mt-3 bg-slate-50 p-3 rounded-lg border border-slate-100 flex flex-col gap-3">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Send size={10} /> Notify Individual {role}
        </p>
        <div>
            <p className="text-xs text-slate-500 mb-1">Open Private WhatsApp:</p>
            <div className="flex flex-wrap gap-2">
                {names.map((name, i) => (
                    <button 
                        key={i}
                        onClick={() => sendIndividualWhatsApp(name, role)}
                        className="flex items-center gap-1.5 bg-white text-slate-600 px-3 py-1.5 rounded-full text-xs font-medium hover:bg-green-50 hover:text-green-700 hover:border-green-200 border border-slate-200 transition shadow-sm"
                    >
                        {name} <MessageCircle size={12} className="opacity-50" />
                    </button>
                ))}
            </div>
        </div>
        <div>
            <p className="text-xs text-slate-500 mb-1 font-bold">Send Automated WhatsApp (Server):</p>
            <div className="flex flex-wrap gap-2">
                {names.map((name, i) => (
                    <button 
                        key={i}
                        onClick={() => sendTwilioWhatsApp(name, role)}
                        disabled={sendingTwilio}
                        className="flex items-center gap-1.5 bg-blue-50 text-blue-700 px-3 py-1.5 rounded-full text-xs font-bold hover:bg-blue-100 hover:border-blue-300 border border-blue-200 transition shadow-sm disabled:opacity-50"
                    >
                        {name} <Send size={12} className="opacity-70" />
                    </button>
                ))}
            </div>
        </div>
        {names.length === 0 && <span className="text-xs text-slate-400 italic">No names added yet.</span>}
    </div>
  );

  if (!isAdmin) return <div className="p-10 text-center text-red-500">Access Denied</div>;
  if (loading || !duties) return <div className="p-20 text-center"><Loader className="animate-spin mx-auto text-church-500"/></div>;

  return (
      <div className="bg-slate-50 min-h-screen py-12">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              {/* Header */}
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
                  <div>
                      <Link to="/admin" className="text-slate-500 hover:text-church-600 flex items-center mb-2"><ArrowLeft size={16} className="mr-1"/> Dashboard</Link>
                      <h1 className="text-3xl font-serif font-bold text-church-900">Weekly Duties Manager</h1>
                  </div>
                  <div className="flex flex-wrap gap-2">
                      <button onClick={handleOpenSMS} className="flex items-center gap-2 bg-white text-slate-700 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition text-sm font-bold shadow-sm">
                          <Share2 size={16}/> SMS App
                      </button>
                      <button onClick={handleCopyText} className="flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-xl hover:bg-green-700 transition text-sm font-bold shadow-sm">
                          {copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied!' : 'Copy for WhatsApp'}
                      </button>
                      {confirmArchiveType === null ? (
                          <>
                              <button
                                  onClick={() => setConfirmArchiveType('weekly')}
                                  disabled={archivingMode !== null || saving}
                                  className="flex items-center gap-2 bg-amber-50 text-amber-800 px-3.5 py-2 rounded-xl border border-amber-200 hover:bg-amber-100 transition text-sm font-bold shadow-sm disabled:opacity-50"
                                  title="Save current weekly duties to Archives and clear weekly fields"
                              >
                                  <Archive size={16} /> Archive Weekly
                              </button>
                              <button
                                  onClick={() => setConfirmArchiveType('monthly')}
                                  disabled={archivingMode !== null || saving}
                                  className="flex items-center gap-2 bg-teal-50 text-teal-800 px-3.5 py-2 rounded-xl border border-teal-200 hover:bg-teal-100 transition text-sm font-bold shadow-sm disabled:opacity-50"
                                  title="Save current monthly Thawhlawm Chhiartute & Ushers to Archives and clear monthly fields"
                              >
                                  <Archive size={16} /> Archive Monthly
                              </button>
                          </>
                      ) : (
                          <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 px-2.5 py-1.5 rounded-xl">
                              <span className="text-xs font-bold text-amber-900">
                                  Archive &amp; clear {confirmArchiveType}?
                              </span>
                              <button
                                  onClick={() => handleManualArchiveAndClear(confirmArchiveType)}
                                  disabled={archivingMode !== null}
                                  className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 transition disabled:opacity-50"
                              >
                                  {archivingMode ? 'Working...' : 'Confirm'}
                              </button>
                              <button
                                  onClick={() => setConfirmArchiveType(null)}
                                  className="px-2 py-1 bg-white text-slate-600 border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50 transition"
                              >
                                  Cancel
                              </button>
                          </div>
                      )}
                      <button onClick={handleSave} disabled={saving || archivingMode !== null} className="flex items-center gap-2 bg-church-600 text-white px-6 py-2 rounded-xl font-bold shadow-lg hover:bg-church-700 transition disabled:opacity-50">
                          {saving ? <Loader className="animate-spin" size={20}/> : <Save size={20}/>} Save
                      </button>
                  </div>
              </div>

              {/* Auto-Archive Schedule Bar */}
              <div className="mb-6 bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 text-sm text-slate-700">
                          <div className="p-2 bg-church-50 text-church-700 rounded-xl shrink-0">
                              <Clock size={18} />
                          </div>
                          <div>
                              <p className="font-bold text-slate-800">Weekly Rollover: Every Sunday, 5:00 PM IST</p>
                              <p className="text-xs text-slate-500">
                                  Next: <span className="font-semibold text-slate-700">{getLatestSunday5pmCycle().nextCutoffDisplay}</span>
                                  {!hasWeeklyDutyContent(duties) && ' • Blank'}
                              </p>
                          </div>
                      </div>
                      <Link
                          to="/archives?category=Weekly%20Program"
                          className="inline-flex items-center gap-1 text-xs font-bold text-church-700 hover:text-church-900 bg-church-50 hover:bg-church-100 px-2.5 py-1.5 rounded-lg border border-church-200 transition shrink-0"
                      >
                          <Archive size={13} /> Weekly Archives
                      </Link>
                  </div>

                  <div className="flex items-center justify-between gap-3 lg:border-l lg:border-slate-200 lg:pl-4">
                      <div className="flex items-center gap-3 text-sm text-slate-700">
                          <div className="p-2 bg-teal-50 text-teal-700 rounded-xl shrink-0">
                              <Clock size={18} />
                          </div>
                          <div>
                              <p className="font-bold text-slate-800">Monthly Rollover: 1st of Every Month, 12:00 AM IST</p>
                              <p className="text-xs text-slate-500">
                                  Next: <span className="font-semibold text-slate-700">{getLatestMonthlyCycle().nextCutoffDisplay}</span>
                                  {!hasMonthlyDutyContent(duties) && ' • Blank'}
                              </p>
                          </div>
                      </div>
                      <Link
                          to="/archives?category=Monthly%20Duty"
                          className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-900 bg-teal-50 hover:bg-teal-100 px-2.5 py-1.5 rounded-lg border border-teal-200 transition shrink-0"
                      >
                          <Archive size={13} /> Monthly Archives
                      </Link>
                  </div>
              </div>

              {rolloverBanner && (
                  <div className="mb-6 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 flex items-start justify-between gap-3 shadow-sm">
                      <div className="flex items-start gap-2.5 text-sm font-medium">
                          <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                          <span>{rolloverBanner}</span>
                      </div>
                      <button
                          onClick={() => setRolloverBanner(null)}
                          className="text-xs font-bold text-emerald-700 hover:text-emerald-900 px-2 py-1 rounded hover:bg-emerald-100 transition shrink-0"
                      >
                          Dismiss
                      </button>
                  </div>
              )}

              <div className="space-y-8">
                  
                  {/* General Info */}
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                      <h3 className="text-lg font-bold text-slate-800 mb-4">General Information</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Month Title (Monthly Duties)</label>
                                  <div className="flex items-center gap-1.5">
                                      <button
                                          type="button"
                                          onClick={() => handleFieldChange('month', formatDefaultMonthTitle())}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-church-700 bg-church-50 hover:bg-church-100 border border-church-200 px-2 py-1 rounded-md transition"
                                          title="Fill current IST month"
                                      >
                                          <RefreshCw size={11} /> Current Month
                                      </button>
                                      <button
                                          type="button"
                                          onClick={() => {
                                              const cycle = getLatestMonthlyCycle();
                                              const nextMonthDate = new Date(cycle.nextCutoffUtcMs + 60 * 60 * 1000);
                                              handleFieldChange('month', formatDefaultMonthTitle(nextMonthDate));
                                          }}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2 py-1 rounded-md transition"
                                          title="Fill upcoming month"
                                      >
                                          <Calendar size={11} /> Next Month
                                      </button>
                                  </div>
                              </div>
                              <input
                                  className="w-full border p-3 rounded-lg"
                                  placeholder={`e.g. ${formatDefaultMonthTitle()}`}
                                  value={duties.month}
                                  onChange={e => handleFieldChange('month', e.target.value)}
                              />
                              <p className="text-[11px] text-slate-400 mt-1.5">
                                  Auto-fills on the 1st of each month, or customize above and click Save.
                              </p>
                          </div>
                          <div>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Week Title (Weekly Duties)</label>
                                  <div className="flex items-center gap-1.5">
                                      <button
                                          type="button"
                                          onClick={() => handleFieldChange('weekRange', formatDefaultWeekRange())}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-church-700 bg-church-50 hover:bg-church-100 border border-church-200 px-2 py-1 rounded-md transition"
                                          title="Fill current duty week"
                                      >
                                          <RefreshCw size={11} /> Current Week
                                      </button>
                                      <button
                                          type="button"
                                          onClick={() => {
                                              const nextWeekDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
                                              handleFieldChange('weekRange', formatDefaultWeekRange(nextWeekDate));
                                          }}
                                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2 py-1 rounded-md transition"
                                          title="Fill next duty week"
                                      >
                                          <Calendar size={11} /> Next Week
                                      </button>
                                  </div>
                              </div>
                              <input
                                  className="w-full border p-3 rounded-lg"
                                  placeholder={`e.g. ${formatDefaultWeekRange()}`}
                                  value={duties.weekRange}
                                  onChange={e => handleFieldChange('weekRange', e.target.value)}
                              />
                              <p className="text-[11px] text-slate-400 mt-1.5">
                                  Auto-fills every Sunday after 5:00 PM IST, or customize above and click Save.
                              </p>
                          </div>
                      </div>
                  </div>

                  {/* Key People */}
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                      <h3 className="text-lg font-bold text-slate-800 mb-4">Duty Assignees</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <DutyField label="Zai Hruaitu" fieldKey="zaiHruaitu" />
                          <DutyField label="Hla Hriltu" fieldKey="hlaHriltu" />
                          <DutyField label="Piano Tumtu" fieldKey="pianoTumtu" />
                          <DutyField label="Light & Sound" fieldKey="lightAndSoundDuty" />
                          <DutyField label="Biak In Pangpar" fieldKey="pangparKhawitu" />
                      </div>
                  </div>

                  {/* Lists */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                          <div className="flex items-center justify-between gap-2 mb-2">
                              <label className="block text-sm font-bold text-slate-700">Thawhlawm Chhiartute (One per line)</label>
                              <button
                                  type="button"
                                  onClick={() => handleCleanRosterField('thawhlawmChiartute')}
                                  className="text-[11px] font-bold text-church-700 bg-church-50 hover:bg-church-100 border border-church-200 px-2 py-1 rounded-md transition"
                                  title="Split multi-name lines and strip numbering"
                              >
                                  Clean &amp; Split
                              </button>
                          </div>
                          <textarea 
                              className="w-full border p-3 rounded-lg h-40 font-mono text-sm" 
                              placeholder="Paste names here — numbering is removed automatically (one name per line)"
                              value={(duties.thawhlawmChiartute || []).join('\n')} 
                              onChange={e => handleArrayChange('thawhlawmChiartute', e.target.value)}
                              onPaste={e => handleRosterPaste(e, 'thawhlawmChiartute')}
                              onBlur={() => handleCleanRosterField('thawhlawmChiartute')}
                          />
                          <NotifyList names={cleanAndSplitRosterNames(duties.thawhlawmChiartute)} role="Thawhlawm Chhiartu" />
                      </div>
                      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                          <div className="flex items-center justify-between gap-2 mb-2">
                              <label className="block text-sm font-bold text-slate-700">Ushers (One per line)</label>
                              <button
                                  type="button"
                                  onClick={() => handleCleanRosterField('ushers')}
                                  className="text-[11px] font-bold text-church-700 bg-church-50 hover:bg-church-100 border border-church-200 px-2 py-1 rounded-md transition"
                                  title="Split multi-name lines and strip numbering"
                              >
                                  Clean &amp; Split
                              </button>
                          </div>
                          <textarea 
                              className="w-full border p-3 rounded-lg h-40 font-mono text-sm" 
                              placeholder="Paste names here — numbering is removed automatically (one name per line)"
                              value={(duties.ushers || []).join('\n')} 
                              onChange={e => handleArrayChange('ushers', e.target.value)}
                              onPaste={e => handleRosterPaste(e, 'ushers')}
                              onBlur={() => handleCleanRosterField('ushers')}
                          />
                          <NotifyList names={cleanAndSplitRosterNames(duties.ushers)} role="Usher" />
                      </div>
                      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100 md:col-span-2">
                          <div className="flex items-center justify-between gap-2 mb-2">
                              <label className="block text-sm font-bold text-slate-700">Buhfaitham Hralhtute (One per line)</label>
                              <button
                                  type="button"
                                  onClick={() => handleCleanRosterField('buhfaithamHralhtute')}
                                  className="text-[11px] font-bold text-church-700 bg-church-50 hover:bg-church-100 border border-church-200 px-2 py-1 rounded-md transition"
                                  title="Split multi-name lines and strip numbering"
                              >
                                  Clean &amp; Split
                              </button>
                          </div>
                          <textarea 
                              className="w-full border p-3 rounded-lg h-32 font-mono text-sm" 
                              placeholder="Paste names here — numbering is removed automatically (one name per line)"
                              value={(duties.buhfaithamHralhtute || []).join('\n')} 
                              onChange={e => handleArrayChange('buhfaithamHralhtute', e.target.value)}
                              onPaste={e => handleRosterPaste(e, 'buhfaithamHralhtute')}
                              onBlur={() => handleCleanRosterField('buhfaithamHralhtute')}
                          />
                          <NotifyList names={cleanAndSplitRosterNames(duties.buhfaithamHralhtute)} role="Buhfaitham Hralhtu" />
                      </div>
                  </div>

                  {/* Programs */}
                  <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                      <h3 className="text-lg font-bold text-slate-800 mb-6">Service Programs</h3>
                      
                      {/* Sunday School */}
                      <div className="mb-8">
                          <div className="flex justify-between items-center mb-4 pb-2 border-b">
                              <h4 className="font-bold text-church-600">Sunday School Program</h4>
                              <button onClick={() => addProgramField('sundaySchool')} className="text-xs bg-slate-100 px-2 py-1 rounded hover:bg-slate-200 flex items-center"><Plus size={14} className="mr-1"/> Add Item</button>
                          </div>
                          <div className="space-y-3">
                              {duties.servicePrograms.sundaySchool.map((item, idx) => (
                                  <div key={idx} className="flex gap-4 items-center">
                                      <div className="cursor-move text-slate-300"><GripVertical size={16}/></div>
                                      <input className="w-1/3 border p-2 rounded text-sm font-bold text-slate-500" placeholder="Label (e.g. Tantu)" value={item.label} onChange={e => handleProgramFieldChange('sundaySchool', idx, 'label', e.target.value)} />
                                      <div className="flex-1 flex gap-2">
                                          <input className="flex-1 border p-2 rounded text-sm" placeholder="Value" value={item.value} onChange={e => handleProgramFieldChange('sundaySchool', idx, 'value', e.target.value)} />
                                          <button onClick={() => sendTwilioWhatsApp(item.value, item.label)} disabled={sendingTwilio} className="p-2 text-blue-600 hover:bg-blue-50 rounded border border-transparent hover:border-blue-100 disabled:opacity-50" title="Send Automated WhatsApp">
                                              <Send size={16} />
                                          </button>
                                          <button onClick={() => sendIndividualWhatsApp(item.value, item.label)} className="p-2 text-green-600 hover:bg-green-50 rounded border border-transparent hover:border-green-100" title="Open Private WhatsApp">
                                              <MessageCircle size={16} />
                                          </button>
                                      </div>
                                      <button onClick={() => removeProgramField('sundaySchool', idx)} className="text-red-400 hover:text-red-600"><Trash size={16}/></button>
                                  </div>
                              ))}
                          </div>
                      </div>

                      {/* Morning Service */}
                      <div className="mb-8">
                          <div className="flex justify-between items-center mb-4 pb-2 border-b">
                              <h4 className="font-bold text-church-600">Morning Service (Chawhnu)</h4>
                              <button onClick={() => addProgramField('morning')} className="text-xs bg-slate-100 px-2 py-1 rounded hover:bg-slate-200 flex items-center"><Plus size={14} className="mr-1"/> Add Item</button>
                          </div>
                          <div className="space-y-3">
                              {duties.servicePrograms.morning.map((item, idx) => (
                                  <div key={idx} className="flex gap-4 items-center">
                                      <div className="cursor-move text-slate-300"><GripVertical size={16}/></div>
                                      <input className="w-1/3 border p-2 rounded text-sm font-bold text-slate-500" placeholder="Label" value={item.label} onChange={e => handleProgramFieldChange('morning', idx, 'label', e.target.value)} />
                                      <div className="flex-1 flex gap-2">
                                          <input className="flex-1 border p-2 rounded text-sm" placeholder="Value" value={item.value} onChange={e => handleProgramFieldChange('morning', idx, 'value', e.target.value)} />
                                          <button onClick={() => sendTwilioWhatsApp(item.value, item.label)} disabled={sendingTwilio} className="p-2 text-blue-600 hover:bg-blue-50 rounded border border-transparent hover:border-blue-100 disabled:opacity-50" title="Send Automated WhatsApp">
                                              <Send size={16} />
                                          </button>
                                          <button onClick={() => sendIndividualWhatsApp(item.value, item.label)} className="p-2 text-green-600 hover:bg-green-50 rounded border border-transparent hover:border-green-100" title="Open Private WhatsApp">
                                              <MessageCircle size={16} />
                                          </button>
                                      </div>
                                      <button onClick={() => removeProgramField('morning', idx)} className="text-red-400 hover:text-red-600"><Trash size={16}/></button>
                                  </div>
                              ))}
                          </div>
                      </div>

                      {/* Evening Service */}
                      <div>
                          <div className="flex justify-between items-center mb-4 pb-2 border-b">
                              <h4 className="font-bold text-church-600">Evening Service (Zan)</h4>
                              <button onClick={() => addProgramField('evening')} className="text-xs bg-slate-100 px-2 py-1 rounded hover:bg-slate-200 flex items-center"><Plus size={14} className="mr-1"/> Add Item</button>
                          </div>
                          <div className="space-y-3">
                              {duties.servicePrograms.evening.map((item, idx) => (
                                  <div key={idx} className="flex gap-4 items-center">
                                      <div className="cursor-move text-slate-300"><GripVertical size={16}/></div>
                                      <input className="w-1/3 border p-2 rounded text-sm font-bold text-slate-500" placeholder="Label" value={item.label} onChange={e => handleProgramFieldChange('evening', idx, 'label', e.target.value)} />
                                      <div className="flex-1 flex gap-2">
                                          <input className="flex-1 border p-2 rounded text-sm" placeholder="Value" value={item.value} onChange={e => handleProgramFieldChange('evening', idx, 'value', e.target.value)} />
                                          <button onClick={() => sendTwilioWhatsApp(item.value, item.label)} disabled={sendingTwilio} className="p-2 text-blue-600 hover:bg-blue-50 rounded border border-transparent hover:border-blue-100 disabled:opacity-50" title="Send Automated WhatsApp">
                                              <Send size={16} />
                                          </button>
                                          <button onClick={() => sendIndividualWhatsApp(item.value, item.label)} className="p-2 text-green-600 hover:bg-green-50 rounded border border-transparent hover:border-green-100" title="Open Private WhatsApp">
                                              <MessageCircle size={16} />
                                          </button>
                                      </div>
                                      <button onClick={() => removeProgramField('evening', idx)} className="text-red-400 hover:text-red-600"><Trash size={16}/></button>
                                  </div>
                              ))}
                          </div>
                      </div>

                  </div>
              </div>
          </div>
      </div>
  );
};

export default AdminDuties;
