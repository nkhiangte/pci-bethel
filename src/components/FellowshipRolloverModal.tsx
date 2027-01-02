import React, { useState, useEffect } from 'react';
import {
  X, Archive, RefreshCw, CheckCircle2, AlertCircle, Loader,
  Phone, Image as ImageIcon, ChevronDown, ChevronUp, Link as LinkIcon,
  FileText, Users, Sparkles
} from 'lucide-react';
import { db } from '../services/firebase';
import { fetchAnnouncementContent } from '../utils/committeeRollover';
import {
  buildFellowshipArchivePayload,
  buildFellowshipRolloverPlans,
  FellowshipCurrentState,
  FellowshipRolloverPlan,
  fetchAllCommitteePeopleForMedia,
  fetchCurrentFellowshipData,
  parseFellowshipAnnouncementSections
} from '../utils/fellowshipRollover';
import { KTPHruaitute } from '../types';

interface FellowshipRolloverModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete?: () => Promise<void> | void;
  defaultFellowshipId?: 'kpvm' | 'pavlai' | 'ktp';
}

type RolloverMode = 'both' | 'archive_only' | 'update_only';
type SourceTab = 'url' | 'paste';

const DEFAULT_ANNOUNCEMENT_URL =
  'https://www.cpibethel.com/announcements/PqOeCM5h9c3uTesMYklR';

export const FellowshipRolloverModal: React.FC<FellowshipRolloverModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  defaultFellowshipId
}) => {
  const [mode, setMode] = useState<RolloverMode>('both');
  const [sourceTab, setSourceTab] = useState<SourceTab>('url');
  const [announcementInput, setAnnouncementInput] = useState(DEFAULT_ANNOUNCEMENT_URL);
  const [pastedContent, setPastedContent] = useState('');
  const [archiveYear, setArchiveYear] = useState('2026');
  const [newYear, setNewYear] = useState('2027');

  const cleanArchiveYear = archiveYear.trim() || '2026';
  const cleanNewYear = newYear.trim() || '2027';

  const [currentFellowships, setCurrentFellowships] = useState<FellowshipCurrentState[]>([]);
  const [isLoadingCurrent, setIsLoadingCurrent] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [plans, setPlans] = useState<FellowshipRolloverPlan[] | null>(null);
  const [parsedTitle, setParsedTitle] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(defaultFellowshipId || null);

  // Load current fellowship data from Firestore when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setIsLoadingCurrent(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    fetchCurrentFellowshipData(archiveYear)
      .then((data) => {
        setCurrentFellowships(data);
        setIsLoadingCurrent(false);
      })
      .catch((err) => {
        console.error('Failed to load current fellowships:', err);
        setErrorMsg('Failed to load current fellowship records from database.');
        setIsLoadingCurrent(false);
      });
  }, [isOpen, archiveYear]);

  if (!isOpen) return null;

  const handleLoadPreview = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoadingPreview(true);

    try {
      if (currentFellowships.length === 0) {
        throw new Error('Current fellowship data could not be retrieved from database.');
      }

      if (mode === 'archive_only') {
        const archivePlans = buildFellowshipRolloverPlans({
          currentFellowships,
          parsedSections: {},
          archiveYear: archiveYear.trim() || '2026',
          newYear: newYear.trim() || '2027'
        }).map((p) => ({
          ...p,
          selected: defaultFellowshipId ? p.fellowshipId === defaultFellowshipId : true
        }));

        setPlans(archivePlans);
        setParsedTitle(`Archive Snapshot (${archiveYear})`);
        setIsLoadingPreview(false);
        return;
      }

      let rawContent = '';
      let title = 'Announcement Roster';

      if (sourceTab === 'url') {
        const fetched = await fetchAnnouncementContent(announcementInput);
        rawContent = fetched.content;
        title = fetched.title;
      } else {
        if (!pastedContent.trim()) {
          throw new Error('Please paste announcement text or HTML first.');
        }
        rawContent = pastedContent;
      }

      const parsedSections = parseFellowshipAnnouncementSections(rawContent);
      const recognized = Object.values(parsedSections).filter(Boolean);
      if (recognized.length === 0) {
        throw new Error(
          'Could not find Kohhran Hmeichhia, KTP, or Kohhran Pavalai Pawl sections in the announcement content. Check the link or paste the text directly.'
        );
      }

      const extraMediaPeople = await fetchAllCommitteePeopleForMedia();

      const nextPlans = buildFellowshipRolloverPlans({
        currentFellowships,
        parsedSections,
        archiveYear: archiveYear.trim() || '2026',
        newYear: newYear.trim() || '2027',
        extraMediaPeople
      }).map((p) => ({
        ...p,
        selected: defaultFellowshipId ? p.fellowshipId === defaultFellowshipId : p.selected
      }));

      setPlans(nextPlans);
      setParsedTitle(title);
    } catch (err: any) {
      console.error('Fellowship rollover preview failed:', err);
      setErrorMsg(err?.message || 'Failed to parse fellowship roster.');
      setPlans(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const toggleSelection = (fellowshipId: string) => {
    setPlans((prev) =>
      prev
        ? prev.map((p) =>
            p.fellowshipId === fellowshipId ? { ...p, selected: !p.selected } : p
          )
        : prev
    );
  };

  const handleApplyRollover = async () => {
    if (!db || !db.collection || !plans) return;
    const selectedPlans = plans.filter((p) => p.selected);
    if (selectedPlans.length === 0) {
      setErrorMsg('Please select at least one fellowship to proceed.');
      return;
    }

    setErrorMsg(null);
    setIsApplying(true);

    try {
      const shouldArchive = mode === 'both' || mode === 'archive_only';
      const shouldUpdate = mode === 'both' || mode === 'update_only';

      const batch = db.batch();
      let archivedCount = 0;
      let updatedCount = 0;

      for (const plan of selectedPlans) {
        const currentData = currentFellowships.find((f) => f.id === plan.fellowshipId);
        if (!currentData) continue;

        // 1. Archive to archives/ collection under 'Rawngbawltu te'
        if (shouldArchive) {
          const { docId, entry } = buildFellowshipArchivePayload(currentData, cleanArchiveYear);
          const archiveRef = db.collection('archives').doc(docId);
          batch.set(archiveRef, entry, { merge: true });
          archivedCount++;
        }

        // 2. Rollover active records for the new year
        if (shouldUpdate && plan.newMembers.length > 0) {
          if (plan.fellowshipId === 'ktp') {
            // Split parsed members into leaders (office bearers), committeeMembers, and exOfficio
            const leaders = plan.newMembers
              .filter((m) =>
                /leader|secretary|treasurer|fin/i.test(m.role) && !/aiawh|ex-officio/i.test(m.role)
              )
              .map((m) => ({ id: m.id, name: m.name, role: m.role, phone: m.phone, imageUrl: m.imageUrl }));

            const exOfficioMembers = plan.newMembers
              .filter((m) => /aiawh|ex-officio/i.test(m.role))
              .map((m) => ({ id: m.id, name: m.name, role: m.role, phone: m.phone, imageUrl: m.imageUrl }));

            const committeeMembers = plan.newMembers
              .filter(
                (m) =>
                  !leaders.some((l) => l.name === m.name) &&
                  !exOfficioMembers.some((e) => e.name === m.name)
              )
              .map((m) => ({ id: m.id, name: m.name, role: m.role || 'Member', phone: m.phone, imageUrl: m.imageUrl }));

            // Preserve group leaders structure if available
            const groupLeaders = currentData.ktpRaw?.groupLeaders || [];

            const newKtpPayload: KTPHruaitute = {
              year: Number(cleanNewYear) || 2027,
              leaders,
              committeeMembers,
              exOfficioMembers,
              groupLeaders,
              subCommittees: [],
              leadersImages: [] // Ready for new 2027 photo upload
            };

            const ktpNewRef = db.collection('ktpLeaders').doc(cleanNewYear);
            batch.set(ktpNewRef, newKtpPayload, { merge: true });
            updatedCount++;
          } else {
            // For KPVM and Pavlai: update active ministry doc
            const updatedMembers = plan.newMembers.map((m) => ({
              id: m.id,
              name: m.name,
              role: m.role,
              phone: m.phone || '',
              imageUrl: m.imageUrl || ''
            }));

            // Find Chairman / Leader name
            const chairMember =
              plan.newMembers.find((m) => /chairman|leader/i.test(m.role))?.name || '';

            const ministryRef = db.collection('ministries').doc(plan.fellowshipId);
            const updatePayload: Record<string, any> = {
              members: updatedMembers,
              [`yearlyData.${cleanNewYear}.members`]: updatedMembers
            };
            if (shouldArchive) {
              updatePayload[`yearlyData.${cleanArchiveYear}.members`] = currentData.members || [];
              updatePayload[`yearlyData.${cleanArchiveYear}.leadersImages`] = currentData.images || [];
            }
            if (chairMember) {
              updatePayload.leader = chairMember;
            }

            batch.update(ministryRef, updatePayload);
            updatedCount++;
          }
        }
      }

      await batch.commit();

      if (onComplete) {
        await onComplete();
      }

      const parts: string[] = [];
      if (archivedCount > 0) {
        parts.push(
          `Archived ${archivedCount} fellowship${archivedCount > 1 ? 's' : ''} to Archives > Rawngbawltu te (${cleanArchiveYear}) including photos & full roster`
        );
      }
      if (updatedCount > 0) {
        parts.push(
          `Rolled over ${updatedCount} fellowship${updatedCount > 1 ? 's' : ''} for ${cleanNewYear} with retained photos & phones`
        );
      }
      setSuccessMsg(parts.join(' • ') || 'Completed successfully.');
    } catch (err: any) {
      console.error('Fellowship rollover apply failed:', err);
      setErrorMsg(
        err?.message ||
          'Failed to write fellowship changes to Firestore. Please confirm you are signed in as an Admin.'
      );
    } finally {
      setIsApplying(false);
    }
  };

  const selectedPlans = plans?.filter((p) => p.selected) || [];
  const totalArchivedMembers = selectedPlans.reduce(
    (sum, p) => sum + p.currentMembersCount,
    0
  );
  const totalArchivedPhotos = selectedPlans.reduce(
    (sum, p) => sum + p.currentImages.length,
    0
  );
  const totalNewMembers = selectedPlans.reduce(
    (sum, p) => sum + p.newMembers.length,
    0
  );
  const totalRetainedPhones = selectedPlans.reduce(
    (sum, p) => sum + p.retainedPhoneCount,
    0
  );
  const totalRetainedImages = selectedPlans.reduce(
    (sum, p) => sum + p.retainedImageCount,
    0
  );

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-sm">
              <Users size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Fellowships Archive & New Year Rollover
              </h2>
              <p className="text-xs text-slate-500">
                Archive 2026 Kohhran Hmeichhia, KTP & Kohhran Pavalai Pawl photos & members, and roll over to 2027.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-grow">
          {/* Current Fellowships Snapshot Strip */}
          <div className="bg-purple-50/60 border border-purple-200/80 rounded-2xl p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-purple-900 mb-2 flex items-center gap-1.5">
              <Archive size={14} className="text-purple-600" />
              Current Active Fellowship Records (Ready to Archive)
            </div>
            {isLoadingCurrent ? (
              <div className="flex items-center gap-2 text-xs text-purple-700 py-2">
                <Loader size={14} className="animate-spin" /> Loading current records from database...
              </div>
            ) : (
              <div className="grid sm:grid-cols-3 gap-3">
                {currentFellowships.map((f) => (
                  <div key={f.id} className="bg-white p-3 rounded-xl border border-purple-100 shadow-sm flex items-center gap-3">
                    {f.images && f.images.length > 0 ? (
                      <img
                        src={f.images[0].url}
                        alt={f.name}
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-xs shrink-0">
                        {f.id.toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 truncate">{f.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {f.members.length} members • {f.images.length} photo{f.images.length !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mode & Years Selector */}
          <div className="grid md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Action Mode
              </label>
              <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
                {(
                  [
                    { id: 'both', label: 'Archive & Rollover' },
                    { id: 'archive_only', label: 'Archive 2026 Only' },
                    { id: 'update_only', label: 'Update 2027 Only' }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.id);
                      setPlans(null);
                      setSuccessMsg(null);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                      mode === item.id
                        ? 'bg-white text-purple-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Archive Year
                </label>
                <input
                  type="text"
                  value={archiveYear}
                  onChange={(e) => {
                    setArchiveYear(e.target.value);
                    setPlans(null);
                  }}
                  disabled={mode === 'update_only'}
                  placeholder="2026"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-purple-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  New Term Year
                </label>
                <input
                  type="text"
                  value={newYear}
                  onChange={(e) => {
                    setNewYear(e.target.value);
                    setPlans(null);
                  }}
                  disabled={mode === 'archive_only'}
                  placeholder="2027"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-purple-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Announcement Source (when updating) */}
          {mode !== 'archive_only' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSourceTab('url')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    sourceTab === 'url'
                      ? 'bg-purple-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <LinkIcon size={13} /> Announcement Link
                </button>
                <button
                  type="button"
                  onClick={() => setSourceTab('paste')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    sourceTab === 'paste'
                      ? 'bg-purple-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <FileText size={13} /> Paste Roster Text / HTML
                </button>
              </div>

              {sourceTab === 'url' ? (
                <div>
                  <input
                    type="text"
                    value={announcementInput}
                    onChange={(e) => {
                      setAnnouncementInput(e.target.value);
                      setPlans(null);
                    }}
                    placeholder="https://www.cpibethel.com/announcements/PqOeCM5h9c3uTesMYklR"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Announcement contains Kohhran Hmeichhia, KTP, and Kohhran Pavalai Pawl sections.
                  </p>
                </div>
              ) : (
                <div>
                  <textarea
                    rows={4}
                    value={pastedContent}
                    onChange={(e) => {
                      setPastedContent(e.target.value);
                      setPlans(null);
                    }}
                    placeholder="Paste announcement content with fellowship sections..."
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Action button to generate preview */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={handleLoadPreview}
              disabled={isLoadingPreview || isApplying}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-xl hover:bg-slate-800 transition disabled:opacity-50"
            >
              {isLoadingPreview ? (
                <Loader size={16} className="animate-spin" />
              ) : (
                <Sparkles size={16} />
              )}
              {mode === 'archive_only' ? 'Preview 2026 Archive Snapshot' : 'Load & Preview Fellowship Rollover'}
            </button>

            {parsedTitle && plans && (
              <span className="text-xs text-slate-500 truncate max-w-md">
                Loaded: <strong className="text-slate-700">{parsedTitle}</strong>
              </span>
            )}
          </div>

          {/* Error & Success Alerts */}
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-start gap-2.5">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm flex items-start gap-2.5">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <div className="font-bold">Fellowships Updated Successfully</div>
                <div className="text-xs mt-0.5">{successMsg}</div>
              </div>
            </div>
          )}

          {/* Plans Preview */}
          {plans && (
            <div className="space-y-4">
              {/* Summary Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Fellowships</div>
                  <div className="text-lg font-extrabold text-slate-800">
                    {selectedPlans.length} / {plans.length}
                  </div>
                </div>
                {mode !== 'update_only' && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                    <div className="text-[11px] font-bold uppercase text-amber-700">Archiving ({archiveYear})</div>
                    <div className="text-sm font-bold text-amber-900 mt-1">
                      {totalArchivedMembers} members • {totalArchivedPhotos} photos
                    </div>
                  </div>
                )}
                {mode !== 'archive_only' && (
                  <>
                    <div className="bg-purple-50 border border-purple-200 rounded-xl p-3">
                      <div className="text-[11px] font-bold uppercase text-purple-700">New Roster ({newYear})</div>
                      <div className="text-lg font-extrabold text-purple-900">
                        {totalNewMembers} members
                      </div>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[11px] font-bold uppercase text-emerald-700">Retained Media</div>
                      <div className="text-sm font-bold text-emerald-900 mt-1">
                        {totalRetainedPhones} phones • {totalRetainedImages} photos
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Fellowship Plan Cards */}
              <div className="border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
                {plans.map((plan) => {
                  const isExpanded = expandedId === plan.fellowshipId;
                  const hasPhoto = plan.currentImages.length > 0;

                  return (
                    <div key={plan.fellowshipId} className="bg-white">
                      <div className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition">
                        <label className="flex items-center gap-3.5 cursor-pointer flex-grow min-w-0">
                          <input
                            type="checkbox"
                            checked={plan.selected}
                            onChange={() => toggleSelection(plan.fellowshipId)}
                            className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                          />

                          {hasPhoto ? (
                            <img
                              src={plan.currentImages[0].url}
                              alt={plan.name}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-xs shrink-0">
                              {plan.fellowshipId.toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                              {plan.name}
                              {hasPhoto && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                                  <ImageIcon size={10} /> Photo attached
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                              {mode !== 'update_only' && (
                                <span className="inline-flex items-center gap-1 text-amber-800">
                                  <Archive size={11} className="text-amber-600" />
                                  Archive {plan.currentMembersCount} members →{' '}
                                  <span className="font-semibold">{plan.subCategory} ({plan.archiveYear})</span>
                                </span>
                              )}
                              {mode !== 'archive_only' && (
                                <span className="inline-flex items-center gap-1 text-purple-800">
                                  <Users size={11} className="text-purple-600" />
                                  New {cleanNewYear}: <strong>{plan.newMembers.length}</strong>
                                  <span className="text-emerald-700 ml-1">
                                    ({plan.retainedPhoneCount} phones, {plan.retainedImageCount} photos kept)
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : plan.fellowshipId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg shrink-0"
                        >
                          {isExpanded ? 'Hide Details' : 'View Roster'}
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="bg-slate-50 px-5 py-4 border-t border-slate-100 space-y-4">
                          {/* Archived photo preview */}
                          {hasPhoto && (
                            <div>
                              <div className="text-[11px] font-bold text-slate-500 uppercase mb-1">
                                Preserved {archiveYear} Hruaitu Photo
                              </div>
                              <div className="flex gap-2">
                                {plan.currentImages.map((img) => (
                                  <img
                                    key={img.id}
                                    src={img.url}
                                    alt="Preserved"
                                    className="h-20 w-32 object-cover rounded-lg border border-slate-200 shadow-sm"
                                    referrerPolicy="no-referrer"
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Member List */}
                          <div>
                            <div className="text-[11px] font-bold text-slate-500 uppercase mb-2">
                              {mode === 'archive_only'
                                ? `Archived Description Preview (${archiveYear})`
                                : `New ${cleanNewYear} Roster (${plan.newMembers.length} members)`}
                            </div>
                            {mode === 'archive_only' ? (
                              <pre className="text-xs bg-white p-3 rounded-lg border border-slate-200 text-slate-700 whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">
                                {plan.archiveDescription}
                              </pre>
                            ) : (
                              <div className="grid sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                                {plan.newMembers.map((m) => (
                                  <div
                                    key={m.id}
                                    className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200/80 text-xs"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {m.imageUrl ? (
                                        <img
                                          src={m.imageUrl}
                                          alt={m.name}
                                          className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                                          referrerPolicy="no-referrer"
                                        />
                                      ) : (
                                        <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                                          <Users size={12} />
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <div className="font-bold text-slate-800 truncate">{m.name}</div>
                                        <div className="text-[11px] text-slate-500 truncate">{m.role}</div>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {m.retainedPhone && (
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[10px]"
                                          title={`Phone retained: ${m.phone}`}
                                        >
                                          <Phone size={10} /> {m.phone}
                                        </span>
                                      )}
                                      {m.retainedImage && (
                                        <span
                                          className="inline-flex items-center p-1 rounded bg-blue-50 text-blue-600"
                                          title="Photo retained"
                                        >
                                          <ImageIcon size={11} />
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 bg-white rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            Close
          </button>

          {plans && (
            <button
              type="button"
              onClick={handleApplyRollover}
              disabled={isApplying || selectedPlans.length === 0}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-purple-600 text-white text-sm font-bold rounded-xl hover:bg-purple-700 shadow-sm transition disabled:opacity-50"
            >
              {isApplying ? (
                <Loader size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {mode === 'archive_only'
                ? `Archive ${selectedPlans.length} Fellowships (${archiveYear})`
                : mode === 'update_only'
                  ? `Update ${selectedPlans.length} Fellowships (${newYear})`
                  : `Archive & Rollover ${selectedPlans.length} Fellowships`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
