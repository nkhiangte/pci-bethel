import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { getConstants } from '../constants';
import { WeeklyDuty, Announcement, Staff } from '../types';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { useAuth } from '../contexts/AuthContext';
import { ClipboardList, Users, UserCircle, Radio, Music, ArrowRight, Calendar, Clock, ChevronRight, Edit, Plus, X, BookOpen, Quote, ShieldCheck, Phone, MessageCircle, Loader, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import StaffEditModal from '../components/StaffEditModal';
import SundaySchoolReportWidget from '../components/SundaySchoolReportWidget';
import { ShareButton } from '../components/ShareButton';
import { useWeeklyEvents, parseLocalDate, normalizeTitle, getMizoDayName, getHolidayType } from '../hooks/useWeeklyEvents';
import { sanitizeSundaySchoolReportHtml, getAnnouncementSnippet } from '../utils/sanitizeReport';
import { getPublicShareUrl, updateShareMetaTags, DEFAULT_CHURCH_LOGO } from '../utils/shareUtils';
import {
  applyDutyRolloverViewGuard,
  cleanAndSplitRosterNames,
  formatDefaultMonthTitle,
  formatDefaultWeekRange,
  getLatestMonthlyCycle,
  getLatestSunday5pmCycle,
} from '../utils/weeklyDutyRollover';

const Home: React.FC = () => {
  const { language, t } = useLanguage();
  const { isAdmin } = useAuth();
  const { weeklyDuty: staticDuty, pastors: staticPastors, elders: staticElders, proPastors: staticProPastors } = getConstants(language);
  
  const [weeklyDuty, setWeeklyDuty] = useState<WeeklyDuty>(() => ({
    ...staticDuty,
    weekRange: formatDefaultWeekRange(),
    month: formatDefaultMonthTitle(),
  }));
  const [latestNews, setLatestNews] = useState<Announcement[]>([]);
  const [newsSearch, setNewsSearch] = useState('');
  const [newsPage, setNewsPage] = useState(1);
  const [pastors, setPastors] = useState<Staff[]>([]);
  const [proPastors, setProPastors] = useState<Staff[]>([]);
  const [elders, setElders] = useState<Staff[]>([]);
  const { displayEvents, loading: eventsLoading } = useWeeklyEvents();

  // --- Home Admin & Modal States ---
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Partial<Staff>>({});
  const [targetCollection, setTargetCollection] = useState<'pastors' | 'elders' | 'proPastors'>('pastors');
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [selectedLeader, setSelectedLeader] = useState<Staff | null>(null);
  const [visitorCount, setVisitorCount] = useState<number>(0);

  // --- Data Fetching ---
  const fetchData = useCallback(async () => {
    if (!db || !db.collection) {
        setPastors(staticPastors);
        setProPastors(staticProPastors);
        setElders(staticElders);
        return;
    }

    try {
        const dutyDoc = await db.collection('weeklyDuties').doc('current').get();
        if (dutyDoc.exists) {
            setWeeklyDuty(applyDutyRolloverViewGuard(dutyDoc.data() as WeeklyDuty));
        }

        const newsSnap = await db.collection('announcements').orderBy('date', 'desc').get();
        const newsData = newsSnap.docs.map((doc: any) => {
          const data = doc.data();
          const cleanedContent = (data.category === 'Sunday School' || doc.id.startsWith('ss_report_') || data.reportId)
            ? sanitizeSundaySchoolReportHtml(data.content)
            : data.content;
          return { id: doc.id, ...data, content: cleanedContent };
        }) as Announcement[];
        setLatestNews(newsData);

        const fetchStaff = async (collection: string) => {
            const snap = await db.collection(collection).orderBy('order', 'asc').get();
            const data = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() })) as Staff[];
            return data.filter((p, index, self) => index === self.findIndex((t) => t.name === p.name));
        };

        setPastors(await fetchStaff('pastors') || staticPastors);
        setProPastors(await fetchStaff('proPastors') || staticProPastors);
        setElders(await fetchStaff('elders') || staticElders);

    } catch (e) {
        console.error("Error fetching homepage data:", e);
        setPastors(staticPastors);
        setProPastors(staticProPastors);
        setElders(staticElders);
        setWeeklyDuty({
          ...staticDuty,
          weekRange: formatDefaultWeekRange(),
          month: formatDefaultMonthTitle(),
        });
    }
  }, [staticPastors, staticProPastors, staticElders, staticDuty]);

  useEffect(() => {
    fetchData();
  }, [fetchData, language]);

  useEffect(() => {
    updateShareMetaTags({
      title: 'Champhai Bethel Kohhran',
      description: 'Champhai Bethel Presbyterian Kohhran official website ; inkhawm hunbi, rawngbawlna, record vawnthatna leh kohhran hmalakna hrang hrangte tarlanna.',
      imageUrl: DEFAULT_CHURCH_LOGO,
      url: getPublicShareUrl('/'),
    });
  }, []);

  useEffect(() => {
    const MAX_TIMEOUT_MS = 12 * 60 * 60 * 1000;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const nextWeekly = getLatestSunday5pmCycle().nextCutoffUtcMs;
      const nextMonthly = getLatestMonthlyCycle().nextCutoffUtcMs;
      const earliestNext = Math.min(nextWeekly, nextMonthly);
      const delayMs = Math.min(MAX_TIMEOUT_MS, Math.max(1000, earliestNext - Date.now() + 1500));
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

  useEffect(() => {
    const trackVisitor = async () => {
      if (!db || !db.collection) return;
      
      const statsRef = db.collection('stats').doc('visitors');
      
      try {
        const doc = await statsRef.get().catch(err => handleFirestoreError(err, OperationType.GET, 'stats/visitors'));
        let currentCount = 0;
        
        if (doc.exists) {
          currentCount = doc.data()?.count || 0;
          setVisitorCount(currentCount);
        }

        const sessionKey = 'bethel_v3_visited';
        const hasVisited = sessionStorage.getItem(sessionKey);
        if (!hasVisited) {
          const newCount = currentCount + 1;
          await statsRef.set({ 
            count: newCount,
            lastUpdated: new Date().toISOString()
          }, { merge: true }).catch(err => handleFirestoreError(err, OperationType.WRITE, 'stats/visitors'));
          setVisitorCount(newCount);
          sessionStorage.setItem(sessionKey, 'true');
        }
      } catch (error) {
        console.error("Visitor tracking error:", error);
      }
    };

    trackVisitor();
  }, []);

  // --- Staff Admin Handlers ---
  const handleAddNew = (collection: 'pastors' | 'elders' | 'proPastors') => {
    let defaultRole = collection === 'elders' ? 'Upa' : collection === 'proPastors' ? 'Pro Pastor' : 'Pastor';
    setEditingStaff({ name: '', role: defaultRole, imageUrl: '', description: '', biography: '' });
    setTargetCollection(collection);
    setIsEditModalOpen(true);
  };

  const handleEditClick = (e: React.MouseEvent, staff: Staff, collection: 'pastors' | 'elders' | 'proPastors') => {
    e.stopPropagation();
    setEditingStaff(staff);
    setTargetCollection(collection);
    setIsEditModalOpen(true);
  };

  const handleSaveStaff = async (staff: Staff, collectionName: 'pastors' | 'elders' | 'proPastors') => {
    setIsSaving(true);
    try {
      if (staff.id) {
        await db.collection(collectionName).doc(staff.id).set(staff, { merge: true });
      } else {
        const currentList = collectionName === 'pastors' ? pastors : collectionName === 'elders' ? elders : proPastors;
        const maxOrder = currentList.length > 0 ? Math.max(...currentList.map(s => s.order || 0)) : 0;
        await db.collection(collectionName).add({ ...staff, order: maxOrder + 1 });
      }
      setIsEditModalOpen(false);
      fetchData();
      if (selectedLeader?.id === staff.id) setSelectedLeader(staff);
    } catch (error) { alert(t.stats.saveFail); }
    setIsSaving(false);
  };

  const handleDeleteStaff = async (id: string, collectionName: 'pastors' | 'elders' | 'proPastors') => {
    setIsSaving(true);
    try {
      await db.collection(collectionName).doc(id).delete();
      setShowDeleteConfirm(null);
      setIsEditModalOpen(false);
      fetchData();
      if (selectedLeader?.id === id) setSelectedLeader(null);
    } catch (error) { alert(t.stats.deleteFail); }
    setIsSaving(false);
  };

  const truncateToThreeSentences = (text: string) => {
    if (!text) return '';
    const cleanText = text.replace(/<[^>]*>?/gm, '').replace(/&nbsp;/g, ' ');
    const sentences = cleanText.match(/[^.!?]+[.!?]+(?:\s|$)/g) || [cleanText];
    if (sentences.length <= 3) return cleanText;
    return sentences.slice(0, 3).join('').trim() + '...';
  };

  const filteredNews = useMemo(() => {
    const terms = newsSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return latestNews;
    return latestNews.filter((item) => {
      const plainContent = (item.content || '')
        .replace(/<[^>]*>?/gm, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ');
      const searchable = [
        item.title || '',
        item.category || '',
        item.date || '',
        plainContent,
        ...(item.imageCaptions || []),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => searchable.includes(term));
    });
  }, [latestNews, newsSearch]);

  useEffect(() => {
    setNewsPage(1);
  }, [newsSearch]);

  const newsPerPage = 3;
  const totalNewsPages = Math.ceil(filteredNews.length / newsPerPage);
  const paginatedNews = filteredNews.slice((newsPage - 1) * newsPerPage, newsPage * newsPerPage);

  const getVisiblePageNumbers = (current: number, total: number, maxToShow = 10) => {
    if (total <= maxToShow) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    let start = Math.max(1, current - Math.floor(maxToShow / 2));
    let end = start + maxToShow - 1;
    if (end > total) {
      end = total;
      start = Math.max(1, end - maxToShow + 1);
    }
    const pages: number[] = [];
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  const allPastoralLeaders = [
    ...pastors.map(p => ({ ...p, collection: 'pastors' as const })),
    ...proPastors.map(p => ({ ...p, collection: 'proPastors' as const }))
  ];

  return (
    <div className="space-y-16 py-8 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      
      {/* --- NEWS SECTION --- */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-serif font-bold text-slate-900">{t.home.newsTitle}</h2>
            {isAdmin && (
              <Link to="/announcements" className="p-2 bg-church-50 text-church-600 rounded-full hover:bg-church-100 transition shadow-sm" title={t.announcements.postAnnouncement || 'Edit News'}>
                <Edit size={18} />
              </Link>
            )}
          </div>
          <Link to="/announcements" className="text-sm font-bold text-church-600 hover:text-church-700 flex items-center">
            {t.home.viewAll} <ArrowRight size={16} className="ml-1"/>
          </Link>
        </div>
        
        {latestNews.length > 0 ? (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="mb-5">
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={17} />
                    <input
                      type="text"
                      value={newsSearch}
                      onChange={(e) => setNewsSearch(e.target.value)}
                      placeholder={t.announcements.searchPlaceholder}
                      aria-label={t.announcements.searchPlaceholder}
                      className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-church-500 focus:border-church-500 transition"
                    />
                    {newsSearch && (
                      <button
                        type="button"
                        onClick={() => setNewsSearch('')}
                        aria-label={t.announcements.clearSearch}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded-md transition"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  {newsSearch.trim() !== '' && (
                    <div className="flex items-center justify-between text-xs text-slate-500 mt-2 px-1">
                      <span className="tabular-nums">
                        {filteredNews.length} {t.announcements.resultsCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => setNewsSearch('')}
                        className="font-semibold text-church-600 hover:text-church-700 hover:underline transition"
                      >
                        {t.announcements.clearSearch}
                      </button>
                    </div>
                  )}
                </div>

                {paginatedNews.length > 0 ? (
                <div className="flex flex-col gap-6">
                    {paginatedNews.map((item, index) => (
                        <div key={`${item.id}-${index}`} className="relative group/card">
                            <Link to={`/announcements/${item.id}`} className="flex flex-col sm:flex-row gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200 hover:border-church-400 hover:shadow-sm transition">
                                {item.imageUrls && item.imageUrls.length > 0 ? (
                                    <div className="h-24 w-full sm:w-32 bg-slate-200 overflow-hidden relative shrink-0 rounded-lg">
                                        <img src={item.imageUrls[0]} alt={item.title} className="w-full h-full object-cover group-hover/card:scale-105 transition duration-500" />
                                    </div>
                                ) : item.imageUrl ? (
                                    <div className="h-24 w-full sm:w-32 bg-slate-200 overflow-hidden relative shrink-0 rounded-lg">
                                        <img src={item.imageUrl} alt={item.title} className="w-full h-full object-cover group-hover/card:scale-105 transition duration-500" />
                                    </div>
                                ) : (
                                    <div className="h-24 w-full sm:w-32 bg-church-50 flex items-center justify-center shrink-0 rounded-lg border border-church-200">
                                         <Radio size={24} className="text-church-600" />
                                    </div>
                                )}
                                <div className="flex-1 flex flex-col justify-center">
                                    <div className="flex items-center flex-wrap gap-2 mb-1">
                                        <span className="text-[10px] font-bold text-church-700 bg-church-100 border border-church-200 px-2 py-0.5 rounded uppercase tracking-wider">{item.category}</span>
                                        <span className="text-xs font-bold text-slate-500">{item.date}</span>
                                    </div>
                                    <h3 className="font-bold text-slate-900 mb-1 line-clamp-2 leading-snug group-hover/card:text-church-700 transition-colors">{item.title}</h3>
                                    <p className="text-slate-600 text-sm leading-relaxed mb-2 line-clamp-3">
                                        {getAnnouncementSnippet(item)}
                                    </p>
                                    <div className="flex items-center justify-between mt-auto pt-2 border-t border-slate-100">
                                        <span className="inline-flex items-center text-xs font-black text-church-600 uppercase tracking-widest gap-1">
                                            {language === 'en' ? 'Read More' : 'Chhiar Zawm Rawh'}
                                            <ArrowRight size={14} className="group-hover/card:translate-x-1 transition-transform duration-300" />
                                        </span>
                                        <div onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                                            <ShareButton 
                                                title={item.title}
                                                date={item.date}
                                                category={item.category}
                                                imageUrl={item.imageUrls?.[0] || item.imageUrl}
                                                imageUrls={item.imageUrls}
                                                content={item.content}
                                                text={item.content}
                                                url={getPublicShareUrl(`/announcements/${item.id}`)}
                                                variant="outline"
                                                size="sm"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </Link>
                            {isAdmin && (
                                <Link to={`/announcements`} className="absolute top-2 right-2 p-1.5 bg-white text-church-600 rounded-full shadow-sm opacity-0 group-hover/card:opacity-100 transition-opacity border border-slate-100 hover:bg-slate-50 z-20">
                                    <Edit size={14} />
                                </Link>
                            )}
                        </div>
                    ))}
                </div>
                ) : (
                  <div className="text-center py-10 px-4">
                    <Search className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="text-slate-600 font-medium text-sm">{t.announcements.noSearchResults}</p>
                    <button
                      type="button"
                      onClick={() => setNewsSearch('')}
                      className="mt-3 px-4 py-1.5 text-xs font-semibold text-church-600 bg-church-50 hover:bg-church-100 rounded-lg transition"
                    >
                      {t.announcements.clearSearch}
                    </button>
                  </div>
                )}
                
                {/* Pagination Controls */}
                {totalNewsPages > 1 && (
                    <div className="flex flex-wrap justify-center items-center gap-2 mt-8 pt-6 border-t border-slate-100">
                        {newsPage > 1 && (
                            <button 
                                onClick={() => setNewsPage(p => Math.max(1, p - 1))}
                                className="px-4 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 transition text-sm font-bold shadow-sm"
                            >
                                {language === 'en' ? 'Previous' : 'Hmasa'}
                            </button>
                        )}
                        
                        <div className="flex gap-1">
                            {getVisiblePageNumbers(newsPage, totalNewsPages, 10).map((pageNum) => (
                                <button
                                    key={pageNum}
                                    onClick={() => setNewsPage(pageNum)}
                                    className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold transition shadow-sm border ${
                                        newsPage === pageNum 
                                            ? 'bg-church-600 text-white border-church-700' 
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                    {pageNum}
                                </button>
                            ))}
                        </div>

                        {newsPage < totalNewsPages && (
                            <button 
                                onClick={() => setNewsPage(p => Math.min(totalNewsPages, p + 1))}
                                className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-church-600 hover:bg-slate-50 transition text-sm font-bold shadow-sm"
                            >
                                {language === 'en' ? 'Next' : 'A dawt leh'}
                            </button>
                        )}
                    </div>
                )}
            </div>
        ) : (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-200">
                <p className="text-slate-500 italic">{t.home.noAnnouncements}</p>
            </div>
        )}
      </section>

      {/* --- EVENTS (HUN RUATNA) SECTION --- */}
      <section>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-serif font-bold text-slate-900">{t.events.title}</h2>
            {isAdmin && (
              <Link to="/events" className="p-2 bg-church-50 text-church-600 rounded-full hover:bg-church-100 transition shadow-sm" title={t.events.title}>
                <Edit size={18} />
              </Link>
            )}
          </div>
          <Link to="/events" className="text-sm font-bold text-church-600 hover:text-church-700 flex items-center">
            {t.home.viewAll} <ArrowRight size={16} className="ml-1"/>
          </Link>
        </div>

        {eventsLoading ? (
             <div className="text-center py-12 bg-white rounded-2xl border border-slate-200">
                <Loader className="animate-spin h-8 w-8 mx-auto text-church-500" />
            </div>
        ) : displayEvents.length > 0 ? (
            <div className="relative h-[400px] overflow-hidden rounded-2xl bg-white shadow-sm border border-slate-100 p-6 group">
                <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-white to-transparent z-10 pointer-events-none"></div>
                <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-white to-transparent z-10 pointer-events-none"></div>
                
                <div className="flex flex-col gap-6 animate-scroll-vertical group-hover:[animation-play-state:paused] w-full">
                    {[...displayEvents, ...displayEvents].map((event, index) => {
                        const dateObj = parseLocalDate(event.date);
                        const isSunday = dateObj.getDay() === 0;
                        const normTitle = normalizeTitle(event.title);
                        const isSept = dateObj.getMonth() === 8;
                        const holidayType = event.holidayType ?? getHolidayType(event.date);
                        const isBeihrual = !holidayType && (event.isBeihrual || (!isSunday && (normTitle.includes('beihrual') || (isSept && event.time.includes('PM')))));
                        const isNilaiZan = normTitle.includes('nilai');
                        const isSundaySchool = normTitle.includes('sunday school');
                        const speakerLabel = isSundaySchool ? "Zirtirtu" : ((isBeihrual || isNilaiZan) ? t.events.thupuiHawngtu : t.events.thuhriltu);
                        const topicLabel = isSundaySchool ? "Zirlai" : t.events.thupui;
                        
                        return (
                            <Link key={`${event.id}-${index}`} to="/events" className={`group/card flex flex-col md:flex-row gap-4 bg-slate-50 rounded-xl border hover:shadow-sm transition overflow-hidden shrink-0 ${holidayType === 'christmas' ? 'border-rose-200 hover:border-rose-300' : holidayType === 'newYear' ? 'border-amber-200 hover:border-amber-400' : 'border-slate-100 hover:border-church-200'}`}>
                                <div className={`${holidayType === 'christmas' ? 'bg-rose-50 border-rose-200' : holidayType === 'newYear' ? 'bg-amber-50 border-amber-200' : 'bg-church-50 border-slate-100'} p-6 flex flex-col items-center justify-center md:w-32 border-b md:border-b-0 md:border-r shrink-0`}>
                                    <span className={`${holidayType === 'christmas' ? 'text-rose-700' : holidayType === 'newYear' ? 'text-amber-800' : 'text-church-600'} font-bold text-[10px] uppercase tracking-wider`}>{dateObj.toLocaleString('default', { month: 'short' })}</span>
                                    <span className="text-slate-900 font-bold text-2xl my-1 leading-none">{dateObj.getDate()}</span>
                                    <span className="text-slate-700 text-[10px] font-bold uppercase">{getMizoDayName(dateObj, true)}</span>
                                </div>
                                <div className="p-4 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                        <h3 className="text-lg font-bold text-slate-900">{event.title}</h3>
                                        {holidayType === 'christmas' && (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                                {t.events.christmas}
                                            </span>
                                        )}
                                        {holidayType === 'newYear' && (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                                {t.events.newYear}
                                            </span>
                                        )}
                                        {isBeihrual && (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                                {t.events.beihrual}
                                            </span>
                                        )}
                                    </div>
                                    {event.program && (
                                        <div className="space-y-0.5 mb-2 mt-1">
                                            {event.program.hruaitu && (
                                                <p className="text-sm text-slate-700 font-medium line-clamp-1">
                                                    <span className="font-semibold text-slate-900">{t.events.hruaitu}:</span> {event.program.hruaitu}
                                                </p>
                                            )}
                                            {event.program.tantu?.trim() && (
                                                <p className="text-sm text-slate-700 font-medium line-clamp-1">
                                                    <span className="font-semibold text-slate-900">{t.events.tantu}:</span> {event.program.tantu.trim()}
                                                </p>
                                            )}
                                            {event.program.thuhriltu && (
                                                <p className="text-sm text-slate-700 font-medium line-clamp-1">
                                                    <span className="font-semibold text-slate-900">{speakerLabel}:</span> {event.program.thuhriltu}
                                                </p>
                                            )}
                                            {event.program.thupui && (
                                                <p className="text-sm text-slate-700 font-medium line-clamp-1">
                                                    <span className="font-semibold text-slate-900">{topicLabel}:</span> {event.program.thupui}
                                                </p>
                                            )}
                                            {event.program.specialItems?.trim() && (
                                                <p className="text-sm text-church-800 font-medium line-clamp-1">
                                                    <span className="font-semibold text-slate-900">{t.events.specialItems}:</span> {event.program.specialItems.trim()}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                    <div className="flex items-center gap-4 text-xs font-bold text-slate-400 mt-2">
                                        <span className="flex items-center"><Clock size={12} className="mr-1 text-church-500" /> {event.time}</span>
                                        <span className="flex items-center"><Calendar size={12} className="mr-1 text-church-500" /> {dateObj.toLocaleDateString()}</span>
                                    </div>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </div>
        ) : (
             <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-200">
                <p className="text-slate-500 italic">Hun ruatna a awm rih lo.</p>
            </div>
        )}
      </section>

      {/* --- SUNDAY SCHOOL WEEKLY REPORT SECTION --- */}
      <SundaySchoolReportWidget />

      {/* --- WEEKLY DUTY SECTION --- */}
      <section>
        <div className="flex items-center justify-between mb-6">
            <div>
                <div className="flex items-center gap-3">
                    <h2 className="text-2xl font-serif font-bold text-slate-900">{t.home.inkhawmRawngbawlna}</h2>
                    {isAdmin && (
                        <Link to="/admin/duties" className="p-2 bg-church-50 text-church-600 rounded-full hover:bg-church-100 transition shadow-sm" title={t.home.editDuties}>
                            <Edit size={18} />
                        </Link>
                    )}
                </div>
                <p className="text-slate-500 text-sm mt-1">{weeklyDuty.weekRange}</p>
            </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <Link to="/monthly-duties" className="lg:col-span-8 bg-white border border-slate-200 rounded-[2.5rem] shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col group relative">
                <div className="bg-church-900 text-white p-6 flex items-center justify-between gap-3 border-b-2 border-church-400/60">
                    <div className="flex items-center gap-3">
                        <ClipboardList size={22} className="text-church-300 group-hover:text-white transition-colors shrink-0" />
                        <div>
                            <h4 className="text-sm font-black uppercase tracking-[0.2em]">{t.home.ministersMonth}</h4>
                            <p className="text-xs text-church-200 mt-0.5">{weeklyDuty.month || formatDefaultMonthTitle()}</p>
                        </div>
                    </div>
                    <ArrowRight size={18} className="text-church-300 group-hover:translate-x-1 group-hover:text-white transition-all"/>
                </div>
                
                <div className="p-8 md:p-10 grid md:grid-cols-12 gap-y-12 md:gap-x-12">
                    <div className="md:col-span-4 space-y-4">
                        <div className="flex items-center gap-2 pb-2 border-b-2 border-church-200">
                            <Users size={16} className="text-church-600" />
                            <h5 className="text-[11px] font-black text-slate-600 uppercase tracking-widest">{t.home.offeringCounters}</h5>
                        </div>
                        <div className="divide-y divide-slate-100">
                            {(() => {
                              const cleanCounters = cleanAndSplitRosterNames(weeklyDuty.thawhlawmChiartute);
                              return cleanCounters.length > 0 ? (
                                cleanCounters.map((name, i) => (
                                    <div key={i} className="flex items-center gap-3 py-1.5 group">
                                        <div className="w-1.5 h-1.5 rounded-full bg-church-500 group-hover:bg-church-700 transition-colors shrink-0"></div>
                                        <span className="text-sm font-bold text-slate-800">{name}</span>
                                    </div>
                                ))
                              ) : (
                                <p className="text-xs italic text-slate-400 py-2">-</p>
                              );
                            })()}
                        </div>
                    </div>

                    <div className="md:col-span-8 space-y-4">
                        <div className="flex items-center gap-2 pb-2 border-b-2 border-church-200">
                            <UserCircle size={16} className="text-church-600" />
                            <h5 className="text-[11px] font-black text-slate-600 uppercase tracking-widest">{t.home.ushers}</h5>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0 border-t border-slate-100">
                            {(() => {
                              const cleanUshers = cleanAndSplitRosterNames(weeklyDuty.ushers);
                              return cleanUshers.length > 0 ? (
                                cleanUshers.map((name, i) => (
                                    <div key={i} className="flex items-center gap-2.5 py-1.5 border-b border-slate-100 group hover:bg-slate-50 transition-colors px-1">
                                        <span className="text-[10px] font-black text-church-600 w-5 shrink-0">{i + 1}.</span>
                                        <span className="text-[12px] font-bold text-slate-700 truncate">{name}</span>
                                    </div>
                                ))
                              ) : (
                                <p className="text-xs italic text-slate-400 py-2">-</p>
                              );
                            })()}
                        </div>
                    </div>
                </div>
            </Link>

            <Link to="/weekly-duties" className="lg:col-span-4 bg-white border border-slate-200 rounded-[2.5rem] shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col group relative">
                <div className="bg-slate-50 border-b border-slate-200 p-6 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <Radio size={22} className="text-church-700 shrink-0" />
                        <div>
                            <h4 className="text-sm font-black text-slate-800 uppercase tracking-[0.2em]">{t.home.ministersWeek}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">{weeklyDuty.weekRange || formatDefaultWeekRange()}</p>
                        </div>
                    </div>
                    <ArrowRight size={18} className="text-slate-400 group-hover:translate-x-1 group-hover:text-church-700 transition-all" />
                </div>
                <div className="p-8 space-y-6">
                    <div className="grid grid-cols-1 gap-y-6">
                        <div className="group">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">{t.home.worshipLeader}</label>
                            <p className="text-sm font-black text-slate-800 group-hover:text-church-700 transition-colors">{weeklyDuty.zaiHruaitu || '-'}</p>
                            <div className="h-0.5 w-full bg-slate-50 mt-2"></div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">{t.home.pianist}</label>
                                <p className="text-sm font-black text-slate-800">{weeklyDuty.pianoTumtu || '-'}</p>
                            </div>
                            <div>
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">{t.home.songConductor}</label>
                                <p className="text-sm font-black text-slate-800">{weeklyDuty.hlaHriltu || '-'}</p>
                            </div>
                        </div>
                        <div className="group">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">{t.home.lightSound}</label>
                            <p className="text-sm font-black text-slate-800">{weeklyDuty.lightAndSoundDuty || '-'}</p>
                            <div className="h-0.5 w-full bg-slate-50 mt-2"></div>
                        </div>
                        <div>
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-2 flex items-center gap-1.5">
                                <Music size={10} className="text-church-400"/> {t.home.floralDecoration}
                            </label>
                            <p className="text-sm font-bold text-slate-700 bg-church-50/50 p-2 rounded-lg border border-church-100 text-center">{weeklyDuty.pangparKhawitu || '-'}</p>
                        </div>
                    </div>
                </div>
            </Link>
        </div>
      </section>

      {/* --- LEADERS SECTION --- */}
      <section className="bg-gradient-to-b from-transparent to-slate-50/50 rounded-[3rem] py-8">
         <div className="text-center mb-10 relative">
            <h2 className="text-2xl font-serif font-bold text-slate-900">{t.home.puipate}</h2>
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">{t.home.clickBio}</p>
            <div className="h-1 w-24 gold-lustre-bar mx-auto mt-3 rounded-full"></div>
         </div>
         
         {/* Pastors & Pro Pastors */}
         <div className="mb-12">
             <div className="flex justify-center gap-8 flex-wrap relative">
                {isAdmin && (
                    <div className="absolute right-0 top-0 flex flex-col gap-2 z-10 md:flex-row">
                        <button onClick={() => handleAddNew('pastors')} className="text-xs font-bold text-white bg-church-600 px-3 py-1 rounded-full hover:bg-church-700 flex items-center shadow-sm">
                            <Plus size={12} className="mr-1"/> {t.home.addPastor}
                        </button>
                        <button onClick={() => handleAddNew('proPastors')} className="text-xs font-bold text-white bg-blue-600 px-3 py-1 rounded-full hover:bg-blue-700 flex items-center shadow-sm">
                            <Plus size={12} className="mr-1"/> {t.home.addProPastor}
                        </button>
                    </div>
                )}
                {allPastoralLeaders.length === 0 ? (
                    <p className="text-slate-500 italic">{t.home.noPastorData}</p>
                ) : (
                    allPastoralLeaders.map(p => (
                    <div key={p.id} className="text-center group relative cursor-pointer" onClick={() => setSelectedLeader(p)}>
                        <div className="w-32 h-32 md:w-40 md:h-40 rounded-full overflow-hidden border-4 border-white shadow-lg mx-auto mb-4 relative bg-slate-200">
                            <img 
                                src={p.imageUrl} 
                                alt={p.name} 
                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" 
                                style={{
                                    objectPosition: `${p.imagePositionX ?? 50}% ${p.imagePositionY ?? 0}%`,
                                    transform: `scale(${p.imageScale ?? 1})`
                                }}
                            />
                        </div>
                        <h3 className="font-bold text-lg text-slate-900">{p.name}</h3>
                        <p className="text-sm text-church-600 font-medium uppercase tracking-wider">{p.role}</p>
                        {isAdmin && (
                            <button onClick={(e) => handleEditClick(e, p, p.collection)} className="absolute top-0 right-0 p-1.5 bg-white text-church-600 rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
                                <Edit size={14} />
                            </button>
                        )}
                    </div>
                    ))
                )}
             </div>
         </div>

         {/* Elders Grid */}
         <div className="relative">
             {isAdmin && (
                <div className="text-center mb-6">
                    <button onClick={() => handleAddNew('elders')} className="text-xs font-bold text-white bg-church-600 px-3 py-1 rounded-full hover:bg-church-700 flex items-center mx-auto shadow-sm">
                        <Plus size={12} className="mr-1"/> {t.home.addElder}
                    </button>
                </div>
             )}
             <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-8">
                {elders.map(e => (
                <div key={e.id} className="text-center group cursor-pointer relative" onClick={() => setSelectedLeader(e)}>
                    <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-white shadow-md mx-auto mb-3 bg-slate-200">
                        <img 
                            src={e.imageUrl} 
                            alt={e.name} 
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110" 
                            style={{
                                objectPosition: `${e.imagePositionX ?? 50}% ${e.imagePositionY ?? 0}%`,
                                transform: `scale(${e.imageScale ?? 1})`
                            }}
                        />
                    </div>
                    <h4 className="font-bold text-sm text-slate-800 leading-tight group-hover:text-church-700 transition-colors">{e.name}</h4>
                    <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-1">{e.role}</p>
                    {isAdmin && (
                        <button onClick={(event) => handleEditClick(event, e, 'elders')} className="absolute top-0 right-4 p-1 bg-white text-church-600 rounded-full shadow-sm opacity-0 group-hover:opacity-100 transition-opacity">
                            <Edit size={12} />
                        </button>
                    )}
                </div>
                ))}
             </div>
         </div>
         
         <div className="text-center mt-12">
            <Link to="/about" className="inline-flex items-center px-6 py-3 bg-white border border-slate-200 rounded-full text-sm font-bold text-slate-700 hover:bg-slate-50 hover:text-church-700 transition shadow-sm">
               {t.home.viewAllLeaders} <ChevronRight size={16} className="ml-2" />
            </Link>
         </div>
      </section>

      {/* --- MODALS --- */}

      {isEditModalOpen && (
          <StaffEditModal
            staff={editingStaff}
            onClose={() => setIsEditModalOpen(false)}
            onSave={handleSaveStaff}
            onDelete={handleDeleteStaff}
            isLoading={isSaving}
            showDeleteConfirm={showDeleteConfirm}
            setShowDeleteConfirm={setShowDeleteConfirm}
            collectionName={targetCollection}
          />
      )}

      {selectedLeader && (
        <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setSelectedLeader(null)}>
            <div className="bg-white rounded-[2.5rem] shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300" onClick={e => e.stopPropagation()}>
                <div className="relative min-h-[14rem] md:min-h-[16rem] shrink-0 bg-church-900 text-white flex items-end overflow-hidden">
                    <img src={selectedLeader.imageUrl} className="absolute inset-0 w-full h-full object-cover opacity-40" alt="Profile BG" style={{ objectPosition: `${selectedLeader.imagePositionX ?? 50}% ${selectedLeader.imagePositionY ?? 0}%` }}/>
                    <div className="absolute inset-0 bg-gradient-to-t from-church-900 via-church-900/60 to-transparent"></div>
                    <button onClick={() => setSelectedLeader(null)} className="absolute top-8 right-8 p-3 bg-white/10 hover:bg-white/20 rounded-full transition text-white border border-white/20 z-20"><X size={24} /></button>
                    <div className="relative z-10 p-6 md:p-8 flex flex-col md:flex-row items-center md:items-end gap-6 w-full">
                        <div className="w-24 h-24 md:w-32 md:h-32 rounded-[2rem] overflow-hidden border-4 border-white shadow-2xl bg-white shrink-0">
                            <img src={selectedLeader.imageUrl} alt={selectedLeader.name} className="w-full h-full object-cover" style={{ objectPosition: `${selectedLeader.imagePositionX ?? 50}% ${selectedLeader.imagePositionY ?? 0}%` }}/>
                        </div>
                        <div className="text-center md:text-left flex-1">
                            <h2 className="text-2xl md:text-4xl font-serif font-black mb-2 leading-tight">{selectedLeader.name}</h2>
                            <p className="text-church-200">{selectedLeader.role}</p>
                        </div>
                    </div>
                </div>
                <div className="p-8 md:p-12 overflow-y-auto bg-white flex-1">
                    {selectedLeader.biography ? (
                        <article 
                            className="prose-slate max-w-none font-serif text-slate-700 leading-relaxed ql-editor !p-0"
                            dangerouslySetInnerHTML={{ __html: selectedLeader.biography }}
                        />
                    ) : <p className="text-center text-slate-500 italic">{t.home.noBiography}</p>}
                </div>
            </div>
        </div>
      )}

      {/* Visitor Counter Section */}
      <section className="py-12 border-t border-slate-100 bg-slate-50/50">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex flex-col items-center justify-center">
            <div className="w-12 h-12 bg-church-50 text-church-600 rounded-2xl flex items-center justify-center mb-4">
              <Users size={24} />
            </div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-1">{t.nav.visitors}</p>
            <div className="text-3xl font-black text-slate-900 tabular-nums">
              {visitorCount.toLocaleString()}
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};

export default Home;
