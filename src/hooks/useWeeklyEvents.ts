import { useState, useCallback, useEffect } from 'react';
import { db } from '../services/firebase';
import { Event } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

export const getDatesForWeek = () => {
  const now = new Date();
  const day = now.getDay(); 
  const hour = now.getHours();
  const minute = now.getMinutes();
  
  let diffToMonday;
  
  if (day === 0) { // Sunday
    if (hour > 19 || (hour === 19 && minute >= 30)) {
      diffToMonday = 1; // Transition to next week after 7:30 PM Sunday
    } else {
      diffToMonday = -6; // Previous Monday
    }
  } else {
    diffToMonday = 1 - day; 
  }
  
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);

  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dates.push(d);
  }
  return dates; 
};

export const formatDateForInput = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

export const parseLocalDate = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const MIZO_DAYS_FULL = [
    'Pathianni',
    'Thawhṭanni',
    'Thawhlehni',
    'Nilaini',
    'Ningani',
    'Zirtawpni',
    'Inrinni'
];

export const MIZO_DAYS_SHORT = [
    'Pathianni',
    'Thawhṭan',
    'Thawhleh',
    'Nilai',
    'Ningani',
    'Zirtawp',
    'Inrinni'
];

export const getMizoDayName = (dateOrStrOrIndex: Date | string | number, short = false): string => {
    let dayIdx = 0;
    if (typeof dateOrStrOrIndex === 'number') {
        dayIdx = dateOrStrOrIndex;
    } else if (typeof dateOrStrOrIndex === 'string') {
        dayIdx = parseLocalDate(dateOrStrOrIndex).getDay();
    } else if (dateOrStrOrIndex instanceof Date) {
        dayIdx = dateOrStrOrIndex.getDay();
    }
    const arr = short ? MIZO_DAYS_SHORT : MIZO_DAYS_FULL;
    return arr[((dayIdx % 7) + 7) % 7];
};

export const isSeptemberDate = (dateOrStr: Date | string) => {
    const d = typeof dateOrStr === 'string' ? parseLocalDate(dateOrStr) : dateOrStr;
    return d.getMonth() === 8; // September is month 8 (0-indexed)
};

export const isChristmasDate = (dateOrStr: Date | string) => {
    const d = typeof dateOrStr === 'string' ? parseLocalDate(dateOrStr) : dateOrStr;
    return d.getMonth() === 11 && d.getDate() >= 24 && d.getDate() <= 26;
};

export const isNewYearDate = (dateOrStr: Date | string) => {
    const d = typeof dateOrStr === 'string' ? parseLocalDate(dateOrStr) : dateOrStr;
    const m = d.getMonth();
    const day = d.getDate();
    return (m === 11 && day === 31) || (m === 0 && (day === 1 || day === 2));
};

export const getHolidayType = (dateOrStr: Date | string): 'christmas' | 'newYear' | undefined => {
    if (isChristmasDate(dateOrStr)) return 'christmas';
    if (isNewYearDate(dateOrStr)) return 'newYear';
    return undefined;
};

export const isFestiveDate = (dateOrStr: Date | string) => {
    return !!getHolidayType(dateOrStr);
};

// Evening services start at 06:30 PM in Nov (10), Dec (11), Jan (0), and Feb (1); 07:00 PM otherwise
export const isWinterTimeMonth = (dateOrStr: Date | string): boolean => {
    const d = typeof dateOrStr === 'string' ? parseLocalDate(dateOrStr) : dateOrStr;
    const m = d.getMonth();
    return m === 10 || m === 11 || m === 0 || m === 1;
};

export const getEveningServiceTime = (dateOrStr: Date | string): string => {
    return isWinterTimeMonth(dateOrStr) ? '06:30 PM' : '07:00 PM';
};

export const normalizeTitle = (title: string) => {
    return title.toLowerCase().replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
};

export const timeToMinutes = (timeStr: string) => {
    if (!timeStr) return 0;
    const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!match) return 0;
    
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const modifier = match[3].toUpperCase();

    if (hours === 12) {
        hours = modifier === 'AM' ? 0 : 12;
    } else if (modifier === 'PM') {
        hours += 12;
    }
    
    return hours * 60 + minutes;
};

// Generates annual recurring templates for Christmas (Dec 24-26) and New Year (Dec 31-Jan 2)
export const getFestiveDayTemplates = (date: Date) => {
    const month = date.getMonth();
    const day = date.getDate();
    const dayOfWeek = date.getDay();
    const eveningTime = getEveningServiceTime(date);
    const templates: { name: string; time: string; dayOfWeek: number; holidayType?: 'christmas' | 'newYear' }[] = [];

    if (month === 11 && day === 24) {
        if (dayOfWeek === 0) {
            templates.push({ name: 'Sunday School', time: '10:30 AM', dayOfWeek: 0 });
            templates.push({ name: 'Chawhnu Inkhawm', time: '01:30 PM', dayOfWeek: 0 });
        }
        templates.push({ name: 'Urlawk Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'christmas' });
    } else if (month === 11 && day === 25) {
        templates.push({ name: 'Krismas Chawhma Inkhawm', time: '10:30 AM', dayOfWeek, holidayType: 'christmas' });
        templates.push({ name: 'Krismas Chawhnu Inkhawm', time: '01:30 PM', dayOfWeek, holidayType: 'christmas' });
        templates.push({ name: 'Krismas Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'christmas' });
    } else if (month === 11 && day === 26) {
        templates.push({ name: 'Krismas Chawhma Inkhawm', time: '10:30 AM', dayOfWeek, holidayType: 'christmas' });
        templates.push({ name: 'Krismas Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'christmas' });
    } else if (month === 11 && day === 31) {
        if (dayOfWeek === 0) {
            templates.push({ name: 'Sunday School', time: '10:30 AM', dayOfWeek: 0 });
            templates.push({ name: 'Chawhnu Inkhawm', time: '01:30 PM', dayOfWeek: 0 });
        }
        templates.push({ name: 'Kumhlui Thlah Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'newYear' });
    } else if (month === 0 && day === 1) {
        templates.push({ name: 'Kumthar Chawhma Inkhawm', time: '10:30 AM', dayOfWeek, holidayType: 'newYear' });
        templates.push({ name: 'Kumthar Chawhnu Inkhawm', time: '01:30 PM', dayOfWeek, holidayType: 'newYear' });
        templates.push({ name: 'Kumthar Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'newYear' });
    } else if (month === 0 && day === 2) {
        templates.push({ name: 'Kumthar Chawhma Inkhawm', time: '10:30 AM', dayOfWeek, holidayType: 'newYear' });
        templates.push({ name: 'Kumthar Zan Inkhawm', time: eveningTime, dayOfWeek, holidayType: 'newYear' });
    }

    return templates;
};

// Generates the standard template for September Beihrual for a specific day
export const getSeptemberDayTemplates = (date: Date, _language: 'en' | 'mizo' = 'mizo') => {
    const dayOfWeek = date.getDay();
    const templates: { name: string; time: string; dayOfWeek: number; isBeihrual: boolean }[] = [];

    if (dayOfWeek === 0) {
        // Sunday: Regular services as before (Sunday School, Chawhnu Inkhawm, Zan Inkhawm)
        templates.push({ name: 'Sunday School', time: '10:30 AM', dayOfWeek: 0, isBeihrual: false });
        templates.push({ name: 'Chawhnu Inkhawm', time: '01:30 PM', dayOfWeek: 0, isBeihrual: false });
        templates.push({ name: 'Zan Inkhawm', time: '07:00 PM', dayOfWeek: 0, isBeihrual: false });
    } else if (dayOfWeek === 1) {
        templates.push({ name: 'Thawhṭan Zan Beihrual', time: '07:00 PM', dayOfWeek: 1, isBeihrual: true });
    } else if (dayOfWeek === 2) {
        templates.push({ name: 'Thawhleh Zan Beihrual', time: '07:00 PM', dayOfWeek: 2, isBeihrual: true });
    } else if (dayOfWeek === 3) {
        templates.push({ name: 'Nilai Zan Beihrual', time: '07:00 PM', dayOfWeek: 3, isBeihrual: true });
    } else if (dayOfWeek === 4) {
        templates.push({ name: 'Ningani Zan Beihrual', time: '07:00 PM', dayOfWeek: 4, isBeihrual: true });
    } else if (dayOfWeek === 5) {
        templates.push({ name: 'Zirtawp Zan Beihrual', time: '07:00 PM', dayOfWeek: 5, isBeihrual: true });
    } else if (dayOfWeek === 6) {
        templates.push({ name: 'Inrinni Zan Beihrual', time: '07:00 PM', dayOfWeek: 6, isBeihrual: true });
    }

    return templates;
};

const mergeEventsWithReal = (
    eventsMap: Map<string, Event[]>,
    virtualEvents: Event[],
    realEvents: Event[]
): Event[] => {
    virtualEvents.forEach(event => {
        const list = eventsMap.get(event.date) || [];
        list.push(event);
        eventsMap.set(event.date, list);
    });

    realEvents.forEach(event => {
        const key = event.date;
        let list = eventsMap.get(key) || [];
        const normReal = normalizeTitle(event.title);
        const isSunday = parseLocalDate(event.date).getDay() === 0;
        const inferredHoliday = event.holidayType ?? getHolidayType(event.date);

        if (event.isCancelled) {
            list = list.filter(item => normalizeTitle(item.title) !== normReal);
        } else {
            const existingIdx = list.findIndex(item => normalizeTitle(item.title) === normReal);
            const resolvedHoliday = existingIdx !== -1
                ? (event.holidayType ?? list[existingIdx].holidayType ?? inferredHoliday)
                : inferredHoliday;
            const resolvedBeihrual = resolvedHoliday
                ? false
                : (event.isBeihrual ?? (!isSunday && isSeptemberDate(event.date) && (event.time || '').includes('PM') && (timeToMinutes(event.time) >= 18 * 60 || event.title.toLowerCase().includes('beihrual'))));

            if (existingIdx !== -1) {
                list[existingIdx] = {
                    ...list[existingIdx],
                    ...event,
                    holidayType: resolvedHoliday,
                    isBeihrual: resolvedBeihrual
                };
            } else {
                list.push({
                    ...event,
                    holidayType: resolvedHoliday,
                    isBeihrual: resolvedBeihrual
                });
            }
        }
        eventsMap.set(key, list);
    });

    const finalEvents = Array.from(eventsMap.values()).flat();
    finalEvents.sort((a, b) => {
        const dateDiff = a.date.localeCompare(b.date);
        if (dateDiff !== 0) return dateDiff;
        return timeToMinutes(a.time) - timeToMinutes(b.time);
    });

    return finalEvents;
};

export const useWeeklyEvents = () => {
    const { language, t } = useLanguage();
    const [displayEvents, setDisplayEvents] = useState<Event[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchEvents = useCallback(async () => {
        setLoading(true);
        const weekDates = getDatesForWeek();
        const virtualEvents: Event[] = [];
        const basePrograms = t.home.weeklyProgram;
        const allDaysOrder = [1, 2, 3, 4, 5, 6, 0]; // Monday to Sunday order
        
        allDaysOrder.forEach(dayIndex => {
            const dateForDay = weekDates.find(d => d.getDay() === dayIndex);
            if (!dateForDay) return;

            const dateStr = formatDateForInput(dateForDay);
            const isFestive = isFestiveDate(dateForDay);
            const isSept = isSeptemberDate(dateForDay);

            if (isFestive) {
                // Christmas (Dec 24-26) & New Year (Dec 31-Jan 2): automatically appear every year
                const festiveTemplates = getFestiveDayTemplates(dateForDay);
                festiveTemplates.forEach((template, tIdx) => {
                    virtualEvents.push({
                        id: `virtual_festive_${dateStr}_${tIdx}`,
                        title: template.name,
                        date: dateStr,
                        time: template.time,
                        location: 'Biak In',
                        description: '',
                        type: 'Service',
                        isRecurringTemplate: true,
                        isBeihrual: false,
                        holidayType: template.holidayType,
                        dayOfWeek: dayIndex,
                        program: {}
                    });
                });
            } else if (isSept) {
                // In September: Every night has Beihrual Inkhawm!
                const septTemplates = getSeptemberDayTemplates(dateForDay, language);
                septTemplates.forEach((template, tIdx) => {
                    virtualEvents.push({
                        id: `virtual_${template.name}_${dateStr}_${tIdx}`,
                        title: template.name,
                        date: dateStr,
                        time: template.time,
                        location: 'Biak In',
                        description: '',
                        type: 'Service',
                        isRecurringTemplate: true,
                        isBeihrual: template.isBeihrual,
                        dayOfWeek: dayIndex,
                        program: {}
                    });
                });
            } else {
                // Regular months: standard weekly program (06:30 PM in Nov-Feb, 07:00 PM in Mar-Oct)
                const dailyTemplates = basePrograms.filter((p: any) => p.dayOfWeek === dayIndex);
                const winterAdjustedEvening = getEveningServiceTime(dateForDay);
                dailyTemplates.forEach((template: any, tIdx: number) => {
                    const resolvedTime = template.time === '07:00 PM' ? winterAdjustedEvening : template.time;
                    virtualEvents.push({
                        id: `virtual_${template.name}_${dateStr}_${tIdx}`,
                        title: template.name,
                        date: dateStr,
                        time: resolvedTime,
                        location: 'Biak In',
                        description: '',
                        type: 'Service',
                        isRecurringTemplate: true,
                        isBeihrual: false,
                        dayOfWeek: dayIndex,
                        program: {}
                    });
                });
            }
        });

        let realEvents: Event[] = [];
        try {
          if (db && db.collection) {
            const snapshot = await db.collection('events')
                .where('date', '>=', formatDateForInput(weekDates[0]))
                .where('date', '<=', formatDateForInput(weekDates[6]))
                .get();
            if (!snapshot.empty) {
                realEvents = snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() })) as Event[];
            }
          }
        } catch (e) {
          console.error("Fetch DB error:", e);
        }
        
        const mergedEventsMap = new Map<string, Event[]>();
        weekDates.forEach(d => mergedEventsMap.set(formatDateForInput(d), []));

        const finalEvents = mergeEventsWithReal(mergedEventsMap, virtualEvents, realEvents);
        setDisplayEvents(finalEvents);
        setLoading(false);
    }, [t.home.weeklyProgram, language]);

    useEffect(() => {
        fetchEvents();
    }, [fetchEvents]);

    return { displayEvents, loading, fetchEvents };
};

// Hook for fetching annual Christmas (Dec 24-26 of yearParam) & New Year (Dec 31 of yearParam - Jan 2 of yearParam + 1)
export const useFestiveEvents = (yearParam?: number) => {
    const currentYear = yearParam || new Date().getFullYear();
    const [events, setEvents] = useState<Event[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchFestiveEvents = useCallback(async () => {
        setLoading(true);
        const festiveDates: Date[] = [
            new Date(currentYear, 11, 24),
            new Date(currentYear, 11, 25),
            new Date(currentYear, 11, 26),
            new Date(currentYear, 11, 31),
            new Date(currentYear + 1, 0, 1),
            new Date(currentYear + 1, 0, 2),
        ];

        const virtualFestiveEvents: Event[] = [];
        const eventsMap = new Map<string, Event[]>();

        festiveDates.forEach(date => {
            const dateStr = formatDateForInput(date);
            eventsMap.set(dateStr, []);
            const templates = getFestiveDayTemplates(date);
            templates.forEach((tmpl, idx) => {
                if (!tmpl.holidayType) return;
                virtualFestiveEvents.push({
                    id: `virtual_festive_${dateStr}_${idx}`,
                    title: tmpl.name,
                    date: dateStr,
                    time: tmpl.time,
                    location: 'Biak In',
                    description: '',
                    type: 'Service',
                    isRecurringTemplate: true,
                    isBeihrual: false,
                    holidayType: tmpl.holidayType,
                    dayOfWeek: tmpl.dayOfWeek,
                    program: { hruaitu: '', tantu: '', thuhriltu: '', thupui: '' }
                });
            });
        });

        let realEvents: Event[] = [];
        try {
            if (db && db.collection) {
                const [decSnap, janSnap] = await Promise.all([
                    db.collection('events')
                        .where('date', '>=', `${currentYear}-12-24`)
                        .where('date', '<=', `${currentYear}-12-31`)
                        .get(),
                    db.collection('events')
                        .where('date', '>=', `${currentYear + 1}-01-01`)
                        .where('date', '<=', `${currentYear + 1}-01-02`)
                        .get()
                ]);
                const decEvents = decSnap.empty ? [] : (decSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as Event[]);
                const janEvents = janSnap.empty ? [] : (janSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as Event[]);
                realEvents = [...decEvents, ...janEvents].filter(ev => eventsMap.has(ev.date));
            }
        } catch (e) {
            console.error("Error fetching festive events:", e);
        }

        const mergedList = mergeEventsWithReal(eventsMap, virtualFestiveEvents, realEvents);
        setEvents(mergedList);
        setLoading(false);
    }, [currentYear]);

    useEffect(() => {
        fetchFestiveEvents();
    }, [fetchFestiveEvents]);

    return { events, loading, fetchFestiveEvents };
};

// Hook for fetching all 30 days of September Beihrual
export const useSeptemberBeihrual = (yearParam?: number) => {
    const { language } = useLanguage();
    const currentYear = yearParam || new Date().getFullYear();
    const [events, setEvents] = useState<Event[]>([]);
    const [loading, setLoading] = useState(true);

    const fetchSeptemberMonth = useCallback(async () => {
        setLoading(true);
        const allSeptEvents: Event[] = [];
        
        // 30 days in September
        for (let day = 1; day <= 30; day++) {
            const date = new Date(currentYear, 8, day); // Month 8 is September
            const dateStr = formatDateForInput(date);
            const templates = getSeptemberDayTemplates(date, language);
            
            templates.forEach((t, idx) => {
                allSeptEvents.push({
                    id: `virtual_sept_${day}_${idx}`,
                    title: t.name,
                    date: dateStr,
                    time: t.time,
                    location: 'Biak In',
                    type: 'Service',
                    isRecurringTemplate: true,
                    isBeihrual: t.isBeihrual,
                    dayOfWeek: t.dayOfWeek,
                    program: { hruaitu: '', tantu: '', thuhriltu: '', thupui: '' }
                });
            });
        }

        let realEvents: Event[] = [];
        try {
            if (db && db.collection) {
                const startDateStr = `${currentYear}-09-01`;
                const endDateStr = `${currentYear}-09-30`;
                const snap = await db.collection('events')
                    .where('date', '>=', startDateStr)
                    .where('date', '<=', endDateStr)
                    .get();
                if (!snap.empty) {
                    realEvents = snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) as Event[];
                }
            }
        } catch (e) {
            console.error("Error fetching September events:", e);
        }

        const eventsMap = new Map<string, Event[]>();
        for (let day = 1; day <= 30; day++) {
            const dateStr = `${currentYear}-09-${String(day).padStart(2, '0')}`;
            eventsMap.set(dateStr, []);
        }

        const mergedList = mergeEventsWithReal(eventsMap, allSeptEvents, realEvents);
        setEvents(mergedList);
        setLoading(false);
    }, [currentYear, language]);

    useEffect(() => {
        fetchSeptemberMonth();
    }, [fetchSeptemberMonth]);

    return { events, loading, fetchSeptemberMonth };
};

