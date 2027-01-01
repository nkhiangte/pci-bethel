import React, { useState } from 'react';
import {
  X, Archive, RefreshCw, CheckCircle2, AlertCircle, Loader,
  Phone, Image as ImageIcon, ChevronDown, ChevronUp, Link as LinkIcon,
  FileText, Users, Sparkles
} from 'lucide-react';
import { Committee, CommitteeMember } from '../types';
import { db } from '../services/firebase';
import {
  buildCommitteeArchivePayload,
  buildExistingPersonMediaMap,
  buildRolloverPlans,
  fetchAnnouncementContent,
  parseAnnouncementCommittees,
  RolloverCommitteePlan
} from '../utils/committeeRollover';
import { FellowshipRolloverModal } from './FellowshipRolloverModal';

interface CommitteeRolloverModalProps {
  isOpen: boolean;
  onClose: () => void;
  committees: Committee[];
  onComplete: () => Promise<void> | void;
}

type RolloverMode = 'both' | 'archive_only' | 'update_only';
type SourceTab = 'url' | 'paste';

const DEFAULT_ANNOUNCEMENT_URL =
  'https://www.cpibethel.com/announcements/PqOeCM5h9c3uTesMYklR';

const getDefaultArchiveYear = (): string => {
  const now = new Date();
  // In Jan–Mar, year-end rollover usually archives the previous year; in Nov–Dec, current year.
  return now.getMonth() <= 2
    ? String(now.getFullYear() - 1)
    : String(now.getFullYear());
};

export const CommitteeRolloverModal: React.FC<CommitteeRolloverModalProps> = ({
  isOpen,
  onClose,
  committees,
  onComplete
}) => {
  const [mode, setMode] = useState<RolloverMode>('both');
  const [sourceTab, setSourceTab] = useState<SourceTab>('url');
  const [announcementInput, setAnnouncementInput] = useState(DEFAULT_ANNOUNCEMENT_URL);
  const [pastedContent, setPastedContent] = useState('');
  const [archiveYear, setArchiveYear] = useState(getDefaultArchiveYear);

  const [retainMedia, setRetainMedia] = useState(true);
  const [retainKohhranNonOb, setRetainKohhranNonOb] = useState(true);
  const [retainSSKohhranRow, setRetainSSKohhranRow] = useState(true);

  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [plans, setPlans] = useState<RolloverCommitteePlan[] | null>(null);
  const [parsedTitle, setParsedTitle] = useState<string>('');
  const [fellowshipNote, setFellowshipNote] = useState<string[]>([]);
  const [expandedCommitteeId, setExpandedCommitteeId] = useState<string | null>(null);
  const [isFellowshipModalOpen, setIsFellowshipModalOpen] = useState(false);

  if (!isOpen) return null;

  const fetchSecondaryPeople = async () => {
    if (!db || !db.collection) return [];
    const extra: { name?: string; phone?: string; phoneNumber?: string; imageUrl?: string }[] = [];
    const collections = ['elders', 'pastors', 'proPastors', 'ktpLeaders'];
    await Promise.all(
      collections.map(async (col) => {
        try {
          const snap = await db.collection(col).get();
          snap.docs.forEach((doc: any) => {
            const d = doc.data();
            if (d?.name) {
              extra.push({
                name: d.name,
                phone: d.phone,
                phoneNumber: d.phoneNumber,
                imageUrl: d.imageUrl
              });
            }
          });
        } catch {
          // Ignore optional lookup collection failures
        }
      })
    );
    return extra;
  };

  const handleLoadPreview = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoadingPreview(true);

    try {
      const cleanYear = archiveYear.trim();
      if (mode !== 'update_only' && !/^\d{4}$/.test(cleanYear)) {
        throw new Error('Please enter a valid 4-digit archive year (e.g., 2026).');
      }

      if (mode === 'archive_only') {
        const mediaMap = new Map();
        const archivePlans = buildRolloverPlans({
          committees,
          parsedAnnouncement: { announcementTitle: '', sections: {}, fellowshipFound: [] },
          mediaMap,
          archiveYear: cleanYear
        }).map((p) => ({
          ...p,
          selected: p.currentMembers.length > 0
        }));

        setPlans(archivePlans);
        setParsedTitle(`Archive ${cleanYear} Committee Members`);
        setFellowshipNote([]);
        setIsLoadingPreview(false);
        return;
      }

      let rawContent = '';
      let title = 'Pasted Roster';

      if (sourceTab === 'url') {
        const fetched = await fetchAnnouncementContent(announcementInput);
        rawContent = fetched.content;
        title = fetched.title;
      } else {
        if (!pastedContent.trim()) {
          throw new Error('Please paste the announcement text or HTML first.');
        }
        rawContent = pastedContent;
      }

      const parsed = parseAnnouncementCommittees(rawContent, title);
      const matchedCount = Object.keys(parsed.sections).length;
      if (matchedCount === 0) {
        throw new Error(
          'No committee sections could be recognized in that announcement. Check the link or try pasting the full text.'
        );
      }

      const extraPeople = retainMedia ? await fetchSecondaryPeople() : [];
      const mediaMap = retainMedia
        ? buildExistingPersonMediaMap(committees, extraPeople)
        : new Map();

      const nextPlans = buildRolloverPlans({
        committees,
        parsedAnnouncement: parsed,
        mediaMap,
        archiveYear: cleanYear || getDefaultArchiveYear(),
        retainKohhranNonOb,
        retainSundaySchoolKohhranRow: retainSSKohhranRow
      });

      setPlans(nextPlans);
      setParsedTitle(title);
      setFellowshipNote(parsed.fellowshipFound);
    } catch (err: any) {
      console.error('Rollover preview failed:', err);
      setErrorMsg(err?.message || 'Failed to parse announcement.');
      setPlans(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const toggleCommitteeSelection = (committeeId: string) => {
    setPlans((prev) =>
      prev
        ? prev.map((p) =>
            p.committeeId === committeeId ? { ...p, selected: !p.selected } : p
          )
        : prev
    );
  };

  const handleApplyRollover = async () => {
    if (!db || !db.collection || !plans) return;
    const selectedPlans = plans.filter((p) => p.selected);
    if (selectedPlans.length === 0) {
      setErrorMsg('Please select at least one committee to proceed.');
      return;
    }

    setErrorMsg(null);
    setIsApplying(true);

    try {
      const cleanYear = archiveYear.trim() || getDefaultArchiveYear();
      const shouldArchive = mode === 'both' || mode === 'archive_only';
      const shouldUpdate = mode === 'both' || mode === 'update_only';

      const batch = db.batch();
      let archivedCount = 0;
      let updatedCount = 0;

      // Ensure BUNGRAW ENKAWLTU exists in archives metadata if metadata doc is present
      if (shouldArchive) {
        try {
          const metaDoc = await db.collection('archives').doc('metadata').get();
          if (metaDoc.exists) {
            const existingSubs: string[] = metaDoc.data()?.subCategories || [];
            if (!existingSubs.includes('BUNGRAW ENKAWLTU')) {
              batch.set(
                db.collection('archives').doc('metadata'),
                { subCategories: [...existingSubs, 'BUNGRAW ENKAWLTU'] },
                { merge: true }
              );
            }
          }
        } catch {
          // Non-fatal
        }
      }

      for (const plan of selectedPlans) {
        const committee = committees.find((c) => c.id === plan.committeeId);
        if (!committee) continue;

        if (shouldArchive && plan.currentMembers.length > 0) {
          const { docId, entry } = buildCommitteeArchivePayload(committee, cleanYear);
          const archiveRef = db.collection('archives').doc(docId);
          batch.set(archiveRef, entry, { merge: true });
          archivedCount++;
        }

        if (shouldUpdate && plan.newMembers.length > 0) {
          const cleanMembers: CommitteeMember[] = plan.newMembers.map((m) => {
            const memberObj: CommitteeMember = {
              id: m.id,
              name: m.name,
              role: m.role
            };
            if (m.phone) memberObj.phone = m.phone;
            if (m.imageUrl) memberObj.imageUrl = m.imageUrl;
            return memberObj;
          });

          if (committee.id.startsWith('static-')) {
            const newRef = db.collection('committees').doc();
            batch.set(newRef, {
              name: committee.name,
              icon: committee.icon || 'Users',
              description: committee.description || '',
              members: cleanMembers,
              order: committee.order ?? 0
            });
          } else {
            const commRef = db.collection('committees').doc(committee.id);
            batch.update(commRef, { members: cleanMembers });
          }
          updatedCount++;
        }
      }

      await batch.commit();
      await onComplete();

      const parts: string[] = [];
      if (archivedCount > 0) {
        parts.push(`Archived ${archivedCount} committee${archivedCount > 1 ? 's' : ''} under Archives > Rawngbawltu te (${cleanYear})`);
      }
      if (updatedCount > 0) {
        parts.push(`Updated ${updatedCount} committee${updatedCount > 1 ? 's' : ''} with retained phones & photos`);
      }
      setSuccessMsg(parts.join(' • ') || 'Completed successfully.');
    } catch (err: any) {
      console.error('Rollover execution failed:', err);
      setErrorMsg(
        err?.message ||
          'Failed to write changes to Firestore. Please confirm you are signed in as an Admin.'
      );
    } finally {
      setIsApplying(false);
    }
  };

  const selectedPlans = plans?.filter((p) => p.selected) || [];
  const totalArchivedMembers = selectedPlans.reduce(
    (sum, p) => sum + p.currentMembers.length,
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
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-church-600 text-white flex items-center justify-center shadow-sm">
              <RefreshCw size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Year-End Archive & Committee Rollover
              </h2>
              <p className="text-xs text-slate-500">
                Archive current committee members to Rawngbawltu te, import new members, and retain matching phones & photos.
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-grow">
          {/* Step 1: Mode & Archive Year */}
          <div className="grid md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Action Mode
              </label>
              <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
                {(
                  [
                    { id: 'both', label: 'Archive & Update' },
                    { id: 'archive_only', label: 'Archive Only' },
                    { id: 'update_only', label: 'Update Only' }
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
                        ? 'bg-white text-church-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Archive Year (Current Roster)
              </label>
              <input
                type="text"
                value={archiveYear}
                onChange={(e) => {
                  setArchiveYear(e.target.value);
                  setPlans(null);
                }}
                disabled={mode === 'update_only'}
                placeholder="e.g. 2026"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-semibold focus:ring-2 focus:ring-church-500 outline-none disabled:bg-slate-100 disabled:text-slate-400"
              />
            </div>
          </div>

          {/* Step 2: Announcement Source */}
          {mode !== 'archive_only' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSourceTab('url')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      sourceTab === 'url'
                        ? 'bg-church-600 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <LinkIcon size={14} /> Announcement Link / ID
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceTab('paste')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      sourceTab === 'paste'
                        ? 'bg-church-600 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <FileText size={14} /> Paste Text / HTML
                  </button>
                </div>
              </div>

              {sourceTab === 'url' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Announcement URL or Document ID
                  </label>
                  <input
                    type="text"
                    value={announcementInput}
                    onChange={(e) => {
                      setAnnouncementInput(e.target.value);
                      setPlans(null);
                    }}
                    placeholder="https://www.cpibethel.com/announcements/PqOeCM5h9c3uTesMYklR"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-church-500 outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Paste Announcement HTML or Formatted Roster Text
                  </label>
                  <textarea
                    rows={5}
                    value={pastedContent}
                    onChange={(e) => {
                      setPastedContent(e.target.value);
                      setPlans(null);
                    }}
                    placeholder="Paste announcement content here..."
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-church-500 outline-none"
                  />
                </div>
              )}

              {/* Matching Options */}
              <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retainMedia}
                    onChange={(e) => {
                      setRetainMedia(e.target.checked);
                      setPlans(null);
                    }}
                    className="mt-0.5 rounded border-slate-300 text-church-600 focus:ring-church-500"
                  />
                  <span>
                    <strong className="block text-slate-800">Retain phone & photo for matching names</strong>
                    Matches across all existing committees (handles dot/spacing differences like C.Lalmuansanga vs C Lalmuansanga)
                  </span>
                </label>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={retainKohhranNonOb}
                      onChange={(e) => {
                        setRetainKohhranNonOb(e.target.checked);
                        setPlans(null);
                      }}
                      className="rounded border-slate-300 text-church-600 focus:ring-church-500"
                    />
                    <span>Keep other Upa / T.Upa / Pastor members in Kohhran Committee</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={retainSSKohhranRow}
                      onChange={(e) => {
                        setRetainSSKohhranRow(e.target.checked);
                        setPlans(null);
                      }}
                      className="rounded border-slate-300 text-church-600 focus:ring-church-500"
                    />
                    <span>Keep "Kohhran Committee te" entry in Sunday School</span>
                  </label>
                </div>
              </div>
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
              {mode === 'archive_only' ? 'Preview Archive Snapshot' : 'Load & Preview Rollover'}
            </button>

            {parsedTitle && plans && (
              <span className="text-xs text-slate-500 truncate max-w-md">
                Loaded: <strong className="text-slate-700">{parsedTitle}</strong>
              </span>
            )}
          </div>

          {/* Alerts */}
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
                <div className="font-bold">Rollover Completed</div>
                <div className="text-xs mt-0.5">{successMsg}</div>
              </div>
            </div>
          )}

          {/* Preview Results */}
          {plans && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Committees</div>
                  <div className="text-lg font-extrabold text-slate-800">
                    {selectedPlans.length} / {plans.length}
                  </div>
                </div>
                {mode !== 'update_only' && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
                    <div className="text-[11px] font-bold uppercase text-amber-700">To Archive ({archiveYear})</div>
                    <div className="text-lg font-extrabold text-amber-900">
                      {totalArchivedMembers} members
                    </div>
                  </div>
                )}
                {mode !== 'archive_only' && (
                  <>
                    <div className="bg-church-50 border border-church-200 rounded-xl p-3">
                      <div className="text-[11px] font-bold uppercase text-church-700">New Members</div>
                      <div className="text-lg font-extrabold text-church-900">
                        {totalNewMembers} members
                      </div>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                      <div className="text-[11px] font-bold uppercase text-emerald-700">Retained Media</div>
                      <div className="text-sm font-bold text-emerald-900 mt-0.5">
                        {totalRetainedPhones} phones • {totalRetainedImages} photos
                      </div>
                    </div>
                  </>
                )}
              </div>

              {fellowshipNote.length > 0 && mode !== 'archive_only' && (
                <div className="p-3.5 bg-purple-50 border border-purple-200 rounded-xl text-xs text-purple-900 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <strong>Fellowship Roster Detected:</strong> {fellowshipNote.join(', ')}
                    <div className="text-[11px] text-purple-700 mt-0.5">
                      Archive 2026 fellowship photos & members and roll them over for 2027.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsFellowshipModalOpen(true)}
                    className="px-3.5 py-1.5 bg-purple-600 text-white font-bold rounded-lg hover:bg-purple-700 text-xs shadow-sm transition"
                  >
                    Open Fellowship Rollover →
                  </button>
                </div>
              )}

              {/* Committee Plan Rows */}
              <div className="border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
                {plans.map((plan) => {
                  const isExpanded = expandedCommitteeId === plan.committeeId;
                  const noNewMatch = mode !== 'archive_only' && !plan.matchedSectionTitle;

                  return (
                    <div key={plan.committeeId} className="bg-white">
                      <div className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80">
                        <label className="flex items-center gap-3 cursor-pointer flex-grow min-w-0">
                          <input
                            type="checkbox"
                            checked={plan.selected}
                            onChange={() => toggleCommitteeSelection(plan.committeeId)}
                            className="rounded border-slate-300 text-church-600 focus:ring-church-500"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-800 truncate">
                              {plan.committeeName}
                            </div>
                            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                              {mode !== 'update_only' && (
                                <span className="inline-flex items-center gap-1">
                                  <Archive size={11} className="text-amber-600" />
                                  Archive {plan.currentMembers.length} →{' '}
                                  <span className="font-medium text-slate-700">
                                    {plan.archiveSubCategory}
                                    {plan.archiveDepartment ? ` / ${plan.archiveDepartment}` : ''} ({plan.archiveTitle})
                                  </span>
                                </span>
                              )}
                              {mode !== 'archive_only' && (
                                <span className="inline-flex items-center gap-1">
                                  <Users size={11} className="text-church-600" />
                                  {noNewMatch ? (
                                    <span className="text-red-500 font-medium">No matching section in announcement</span>
                                  ) : (
                                    <>
                                      New: <strong>{plan.newMembers.length}</strong>
                                      {retainMedia && (
                                        <span className="text-emerald-700 ml-1">
                                          ({plan.retainedPhoneCount} phones, {plan.retainedImageCount} photos kept)
                                        </span>
                                      )}
                                    </>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </label>

                        {mode !== 'archive_only' && plan.newMembers.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCommitteeId(isExpanded ? null : plan.committeeId)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg shrink-0"
                          >
                            {isExpanded ? 'Hide' : 'Members'}
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        )}
                      </div>

                      {isExpanded && mode !== 'archive_only' && (
                        <div className="bg-slate-50 px-4 py-3 border-t border-slate-100 max-h-64 overflow-y-auto">
                          <div className="grid sm:grid-cols-2 gap-2">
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
                                      <Users size={13} />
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
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-church-600 text-white text-sm font-bold rounded-xl hover:bg-church-700 shadow-sm transition disabled:opacity-50"
            >
              {isApplying ? (
                <Loader size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              {mode === 'archive_only'
                ? `Archive ${selectedPlans.length} Committees`
                : mode === 'update_only'
                  ? `Update ${selectedPlans.length} Committees`
                  : `Archive & Update ${selectedPlans.length} Committees`}
            </button>
          )}
        </div>
      </div>

      <FellowshipRolloverModal
        isOpen={isFellowshipModalOpen}
        onClose={() => setIsFellowshipModalOpen(false)}
      />
    </div>
  );
};
