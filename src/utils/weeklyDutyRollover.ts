import { ArchiveEntry, ProgramField, WeeklyDuty } from '../types';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface Sunday5pmCycle {
  cycleKey: string;
  cutoffDateStr: string;
  cutoffUtcMs: number;
  nextCutoffUtcMs: number;
  nextCutoffDateStr: string;
  nextCutoffDisplay: string;
}

export interface MonthlyCycle {
  monthKey: string;
  year: number;
  monthIndex: number;
  cutoffDateStr: string;
  prevMonthEndDateStr: string;
  cutoffUtcMs: number;
  nextCutoffUtcMs: number;
  nextCutoffDateStr: string;
  nextCutoffDisplay: string;
}

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const MONTH_ABBR = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];
const TITLE_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const TITLE_MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const pad2 = (n: number): string => String(n).padStart(2, '0');

const formatIstDateStr = (utcMs: number): string => {
  const ist = new Date(utcMs + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = pad2(ist.getUTCMonth() + 1);
  const d = pad2(ist.getUTCDate());
  return `${y}-${m}-${d}`;
};

const formatIstDisplay = (utcMs: number): string => {
  const ist = new Date(utcMs + IST_OFFSET_MS);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayName = days[ist.getUTCDay()];
  const day = pad2(ist.getUTCDate());
  const monthName = months[ist.getUTCMonth()];
  const year = ist.getUTCFullYear();
  const hour24 = ist.getUTCHours();
  const minute = pad2(ist.getUTCMinutes());
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${dayName}, ${day} ${monthName} ${year}, ${hour12}:${minute} ${period} IST`;
};

/**
 * Computes the most recent Sunday 5:00 PM IST (Asia/Kolkata, UTC+05:30) cutoff
 * and the upcoming Sunday 5:00 PM IST cutoff.
 */
export const getLatestSunday5pmCycle = (now: Date = new Date()): Sunday5pmCycle => {
  const nowMs = now.getTime();
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const date = istNow.getUTCDate();
  const dayOfWeek = istNow.getUTCDay(); // 0 = Sunday
  const hour = istNow.getUTCHours();

  let daysSinceCutoff: number;
  if (dayOfWeek === 0) {
    daysSinceCutoff = hour >= 17 ? 0 : 7;
  } else {
    daysSinceCutoff = dayOfWeek;
  }

  const cutoffUtcMs = Date.UTC(year, month, date - daysSinceCutoff, 17, 0, 0, 0) - IST_OFFSET_MS;
  const nextCutoffUtcMs = cutoffUtcMs + ONE_WEEK_MS;
  const cutoffDateStr = formatIstDateStr(cutoffUtcMs);
  const nextCutoffDateStr = formatIstDateStr(nextCutoffUtcMs);

  return {
    cycleKey: `${cutoffDateStr}T17:00+05:30`,
    cutoffDateStr,
    cutoffUtcMs,
    nextCutoffUtcMs,
    nextCutoffDateStr,
    nextCutoffDisplay: formatIstDisplay(nextCutoffUtcMs),
  };
};

/**
 * Computes the current calendar month cycle in IST (resets 1st of every month at 12:00 AM IST).
 */
export const getLatestMonthlyCycle = (now: Date = new Date()): MonthlyCycle => {
  const nowMs = now.getTime();
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const monthIndex = istNow.getUTCMonth();

  const cutoffUtcMs = Date.UTC(year, monthIndex, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const nextCutoffUtcMs = Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const cutoffDateStr = formatIstDateStr(cutoffUtcMs);
  const prevMonthEndDateStr = formatIstDateStr(cutoffUtcMs - 1000);
  const nextCutoffDateStr = formatIstDateStr(nextCutoffUtcMs);

  return {
    monthKey: `${year}-${pad2(monthIndex + 1)}`,
    year,
    monthIndex,
    cutoffDateStr,
    prevMonthEndDateStr,
    cutoffUtcMs,
    nextCutoffUtcMs,
    nextCutoffDateStr,
    nextCutoffDisplay: formatIstDisplay(nextCutoffUtcMs),
  };
};

/**
 * Formats the active Sunday-rollover duty week (Monday to Sunday) in IST, e.g. "Dec 28 - Jan 3".
 */
export const formatDefaultWeekRange = (now: Date = new Date()): string => {
  const cycle = getLatestSunday5pmCycle(now);
  const oneDayMs = 24 * 60 * 60 * 1000;
  const weekStartIst = new Date(cycle.cutoffUtcMs + oneDayMs + IST_OFFSET_MS);
  const weekEndIst = new Date(cycle.cutoffUtcMs + 7 * oneDayMs + IST_OFFSET_MS);

  const startMonth = TITLE_MONTH_ABBR[weekStartIst.getUTCMonth()];
  const startDay = weekStartIst.getUTCDate();
  const endMonth = TITLE_MONTH_ABBR[weekEndIst.getUTCMonth()];
  const endDay = weekEndIst.getUTCDate();

  return `${startMonth} ${startDay} - ${endMonth} ${endDay}`;
};

/**
 * Formats the current calendar month name in IST, e.g. "December" or "January".
 */
export const formatDefaultMonthTitle = (now: Date = new Date()): string => {
  const monthCycle = getLatestMonthlyCycle(now);
  return TITLE_MONTH_NAMES[monthCycle.monthIndex];
};

/**
 * Splits raw pasted text or existing roster lines into clean, unnumbered individual names
 * (one per entry), stripping prefixes like "1)", "7.", "(2)", bullets, tabs, and multi-space column gaps.
 * When every parsed item carries a distinct numeric index (e.g. two-column 1..6 + 7..12 lists),
 * sorts items in numeric order.
 */
export const cleanAndSplitRosterNames = (input: string | string[] | null | undefined): string[] => {
  if (!input) return [];
  const rawLines = Array.isArray(input) ? input : input.split(/\r?\n/);

  interface ParsedEntry {
    name: string;
    orderNum?: number;
  }

  const parsed: ParsedEntry[] = [];
  const markerRegex = /(?:^|\s+)(?:\((\d+)\)|(\d+)\s*[)\].:]|(\d+)\s+[-–—])\s*/g;

  for (const rawLine of rawLines) {
    if (!rawLine || !rawLine.trim()) continue;
    // Split on tabs or 2+ consecutive spaces (common when copying 2-column tables/PDFs)
    const columnChunks = rawLine.split(/\t|[ \u00A0]{2,}/);

    for (const chunk of columnChunks) {
      const trimmedChunk = chunk.trim();
      if (!trimmedChunk) continue;

      markerRegex.lastIndex = 0;
      const matches: { index: number; endIndex: number; num: number }[] = [];
      let m: RegExpExecArray | null;
      while ((m = markerRegex.exec(trimmedChunk)) !== null) {
        const numStr = m[1] || m[2] || m[3];
        const num = parseInt(numStr, 10);
        if (!Number.isNaN(num)) {
          matches.push({
            index: m.index,
            endIndex: m.index + m[0].length,
            num,
          });
        }
      }

      if (matches.length === 0) {
        const cleaned = trimmedChunk
          .replace(/^[•●▪◦▸►‣\-–—*]+\s*/, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleaned) parsed.push({ name: cleaned });
      } else {
        // Capture any unnumbered prefix before the first numbered item
        if (matches[0].index > 0) {
          const leadingText = trimmedChunk
            .slice(0, matches[0].index)
            .replace(/^[•●▪◦▸►‣\-–—*]+\s*/, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (leadingText) parsed.push({ name: leadingText });
        }

        for (let i = 0; i < matches.length; i++) {
          const segStart = matches[i].endIndex;
          const segEnd = i + 1 < matches.length ? matches[i + 1].index : trimmedChunk.length;
          const segText = trimmedChunk
            .slice(segStart, segEnd)
            .replace(/^[•●▪◦▸►‣\-–—*]+\s*/, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (segText) {
            parsed.push({ name: segText, orderNum: matches[i].num });
          }
        }
      }
    }
  }

  if (parsed.length > 1) {
    const allNumbered = parsed.every((p) => typeof p.orderNum === 'number');
    if (allNumbered) {
      const uniqueNums = new Set(parsed.map((p) => p.orderNum));
      if (uniqueNums.size === parsed.length) {
        parsed.sort((a, b) => (a.orderNum as number) - (b.orderNum as number));
      }
    }
  }

  return parsed.map((p) => p.name);
};

/**
 * Parses a human-entered month label such as "December", "Dec 2026", "January 2026"
 */
const parseMonthField = (monthText?: string): { monthIndex: number; year?: number } | null => {
  if (!monthText || !monthText.trim()) return null;
  const lower = monthText.toLowerCase();
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  const parsedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

  for (let i = 0; i < MONTH_NAMES.length; i++) {
    if (lower.includes(MONTH_NAMES[i]) || new RegExp(`\\b${MONTH_ABBR[i]}\\b`).test(lower)) {
      return { monthIndex: i, year: parsedYear };
    }
  }
  return null;
};

/**
 * Returns true if the stored WeeklyDuty belongs to a cycle prior to the latest Sunday 5:00 PM IST cutoff.
 * In strictOnly mode (used for public read-only display), returns true only when metadata proves expiry.
 */
export const isWeeklyDutyExpired = (
  duty: Partial<WeeklyDuty> | null | undefined,
  now: Date = new Date(),
  options?: { strictOnly?: boolean }
): boolean => {
  if (!duty) return false;
  const current = getLatestSunday5pmCycle(now);

  if (duty.lastCycleKey) {
    return duty.lastCycleKey !== current.cycleKey;
  }

  if (duty.updatedAt) {
    const updatedMs = Date.parse(duty.updatedAt);
    if (!Number.isNaN(updatedMs)) {
      return updatedMs < current.cutoffUtcMs;
    }
  }

  return !options?.strictOnly;
};

/**
 * Returns true if the monthly roster (Thawhlawm Chhiartute & Ushers) belongs to a previous month.
 */
export const isMonthlyDutyExpired = (
  duty: Partial<WeeklyDuty> | null | undefined,
  now: Date = new Date(),
  options?: { strictOnly?: boolean }
): boolean => {
  if (!duty) return false;
  const current = getLatestMonthlyCycle(now);

  if (duty.lastMonthlyCycleKey) {
    return duty.lastMonthlyCycleKey !== current.monthKey;
  }

  if (duty.monthlyUpdatedAt) {
    const updatedMs = Date.parse(duty.monthlyUpdatedAt);
    if (!Number.isNaN(updatedMs)) {
      return updatedMs < current.cutoffUtcMs;
    }
  }

  const parsedMonth = parseMonthField(duty.month);
  if (parsedMonth) {
    if (parsedMonth.year !== undefined) {
      if (parsedMonth.year !== current.year || parsedMonth.monthIndex !== current.monthIndex) {
        return true;
      }
      return false;
    }
    return parsedMonth.monthIndex !== current.monthIndex;
  }

  if (!options?.strictOnly && duty.updatedAt) {
    const updatedMs = Date.parse(duty.updatedAt);
    if (!Number.isNaN(updatedMs)) {
      return updatedMs < current.cutoffUtcMs;
    }
  }

  return false;
};

const clearProgramList = (items?: ProgramField[]): ProgramField[] => {
  if (!Array.isArray(items)) return [];
  return items.map((item) => ({
    ...item,
    value: '',
  }));
};

const getDefaultEveningTime = (date: Date = new Date()): string => {
  const m = date.getMonth();
  return m === 10 || m === 11 || m === 0 || m === 1 ? '06:30 PM' : '07:00 PM';
};

const clearMidWeekSection = (section: any, fallbackTitle: string) => {
  if (!section || typeof section !== 'object') {
    return {
      title: fallbackTitle,
      time: getDefaultEveningTime(),
      hruaitu: '',
      tantu: '',
      thupui: '',
      thuhriltu: '',
    };
  }
  return {
    ...section,
    hruaitu: '',
    tantu: '',
    thupui: '',
    thuhriltu: '',
  };
};

export const hasWeeklyDutyContent = (duty: Partial<WeeklyDuty> | null | undefined): boolean => {
  if (!duty) return false;

  const textFields = [
    duty.zaiHruaitu,
    duty.hlaHriltu,
    duty.pianoTumtu,
    duty.lightAndSoundDuty,
    duty.pangparKhawitu,
  ];

  if (textFields.some((val) => typeof val === 'string' && val.trim().length > 0)) {
    return true;
  }

  const programLists = [
    duty.servicePrograms?.sundaySchool,
    duty.servicePrograms?.morning,
    duty.servicePrograms?.evening,
  ];
  if (
    programLists.some(
      (list) =>
        Array.isArray(list) &&
        list.some((item) => typeof item?.value === 'string' && item.value.trim().length > 0)
    )
  ) {
    return true;
  }

  const midWeekSections = [duty.midWeek?.nilai, duty.midWeek?.inrinni];
  if (
    midWeekSections.some((sec) => {
      if (!sec || typeof sec !== 'object') return false;
      return ['hruaitu', 'tantu', 'thupui', 'thuhriltu'].some(
        (k) => typeof sec[k] === 'string' && sec[k].trim().length > 0
      );
    })
  ) {
    return true;
  }

  return false;
};

export const hasMonthlyDutyContent = (duty: Partial<WeeklyDuty> | null | undefined): boolean => {
  if (!duty) return false;
  if (Array.isArray(duty.thawhlawmChiartute) && duty.thawhlawmChiartute.some((n) => n?.trim())) return true;
  if (Array.isArray(duty.ushers) && duty.ushers.some((n) => n?.trim())) return true;
  if (Array.isArray(duty.buhfaithamHralhtute) && duty.buhfaithamHralhtute.some((n) => n?.trim())) return true;
  return false;
};

/**
 * Returns a copy of WeeklyDuty with weekly duty fields cleared to blank for the new week,
 * preserving monthly rosters and service program labels.
 */
export const createBlankWeeklyDuty = (
  duty: Partial<WeeklyDuty>,
  cycleKey?: string,
  now: Date = new Date()
): WeeklyDuty => {
  const activeCycle = cycleKey || getLatestSunday5pmCycle(now).cycleKey;

  return {
    id: duty.id || 'current',
    month: duty.month?.trim() ? duty.month : formatDefaultMonthTitle(now),
    thawhlawmChiartute: Array.isArray(duty.thawhlawmChiartute) ? duty.thawhlawmChiartute : [],
    buhfaithamHralhtute: Array.isArray(duty.buhfaithamHralhtute) ? duty.buhfaithamHralhtute : [],
    ushers: Array.isArray(duty.ushers) ? duty.ushers : [],
    weekRange: formatDefaultWeekRange(now),
    zaiHruaitu: '',
    pianoTumtu: '',
    hlaHriltu: '',
    lightAndSoundDuty: '',
    pangparKhawitu: '',
    serviceTimes: duty.serviceTimes || {
      sundaySchool: '10:30 AM',
      morning: '01:30 PM',
      evening: getDefaultEveningTime(now),
    },
    serviceTitles: duty.serviceTitles || {
      sundaySchool: 'Sunday School',
      morning: 'Chawhnu Inkhawm',
      evening: 'Zan Inkhawm',
    },
    servicePrograms: {
      sundaySchool: clearProgramList(duty.servicePrograms?.sundaySchool),
      morning: clearProgramList(duty.servicePrograms?.morning),
      evening: clearProgramList(duty.servicePrograms?.evening),
    },
    midWeek: {
      nilai: clearMidWeekSection(duty.midWeek?.nilai, 'Nilai Zan Inkhawm'),
      inrinni: clearMidWeekSection(duty.midWeek?.inrinni, 'Inrinni Zan Inkhawm'),
    },
    lastCycleKey: activeCycle,
    lastArchivedCycleKey: duty.lastArchivedCycleKey,
    updatedAt: now.toISOString(),
    lastMonthlyCycleKey: duty.lastMonthlyCycleKey,
    lastMonthlyArchivedCycleKey: duty.lastMonthlyArchivedCycleKey,
    monthlyUpdatedAt: duty.monthlyUpdatedAt,
  };
};

/**
 * Returns a copy of WeeklyDuty with monthly roster fields (Thawhlawm Chhiartute,
 * Ushers, Buhfaitham Hralhtute) cleared to blank for the new month and month title auto-filled,
 * preserving weekly duties.
 */
export const createBlankMonthlyDuty = (
  duty: Partial<WeeklyDuty>,
  monthKey?: string,
  now: Date = new Date()
): WeeklyDuty => {
  const activeMonth = monthKey || getLatestMonthlyCycle(now).monthKey;

  return {
    id: duty.id || 'current',
    month: formatDefaultMonthTitle(now),
    thawhlawmChiartute: [],
    buhfaithamHralhtute: [],
    ushers: [],
    weekRange: duty.weekRange?.trim() ? duty.weekRange : formatDefaultWeekRange(now),
    zaiHruaitu: duty.zaiHruaitu || '',
    pianoTumtu: duty.pianoTumtu || '',
    hlaHriltu: duty.hlaHriltu || '',
    lightAndSoundDuty: duty.lightAndSoundDuty || '',
    pangparKhawitu: duty.pangparKhawitu || '',
    serviceTimes: duty.serviceTimes || {
      sundaySchool: '10:30 AM',
      morning: '01:30 PM',
      evening: getDefaultEveningTime(now),
    },
    serviceTitles: duty.serviceTitles || {
      sundaySchool: 'Sunday School',
      morning: 'Chawhnu Inkhawm',
      evening: 'Zan Inkhawm',
    },
    servicePrograms: duty.servicePrograms || {
      sundaySchool: [],
      morning: [],
      evening: [],
    },
    midWeek: duty.midWeek || {
      nilai: clearMidWeekSection(undefined, 'Nilai Zan Inkhawm'),
      inrinni: clearMidWeekSection(undefined, 'Inrinni Zan Inkhawm'),
    },
    lastCycleKey: duty.lastCycleKey,
    lastArchivedCycleKey: duty.lastArchivedCycleKey,
    updatedAt: duty.updatedAt,
    lastMonthlyCycleKey: activeMonth,
    lastMonthlyArchivedCycleKey: duty.lastMonthlyArchivedCycleKey,
    monthlyUpdatedAt: now.toISOString(),
  };
};

/**
 * Ensures weekRange and month titles are populated with the current cycle's labels if empty.
 */
export const withAutoDutyTitles = (
  duty: WeeklyDuty,
  now: Date = new Date()
): WeeklyDuty => ({
  ...duty,
  weekRange: duty.weekRange?.trim() ? duty.weekRange : formatDefaultWeekRange(now),
  month: duty.month?.trim() ? duty.month : formatDefaultMonthTitle(now),
});

/**
 * Public/UI guard: if weekly or monthly duties are confirmed expired past their cutoff,
 * immediately return blanked fields with updated week/month titles for display even before an admin persists the rollover.
 */
export const applyDutyRolloverViewGuard = (
  duty: WeeklyDuty,
  now: Date = new Date()
): WeeklyDuty => {
  let result = duty;
  if (isWeeklyDutyExpired(result, now, { strictOnly: true })) {
    result = createBlankWeeklyDuty(result, getLatestSunday5pmCycle(now).cycleKey, now);
  }
  if (isMonthlyDutyExpired(result, now, { strictOnly: true })) {
    result = createBlankMonthlyDuty(result, getLatestMonthlyCycle(now).monthKey, now);
  }
  return withAutoDutyTitles(result, now);
};

// Backwards-compatible alias
export const applyWeeklyRolloverViewGuard = applyDutyRolloverViewGuard;

export const buildWeeklyDutyArchiveEntry = (
  duty: Partial<WeeklyDuty>,
  archiveDateStr: string
): Omit<ArchiveEntry, 'id'> => {
  const weekLabel = duty.weekRange?.trim();
  const title = weekLabel
    ? `Weekly Duties: ${weekLabel}`
    : `Weekly Duties Archive (${archiveDateStr})`;

  const lines: string[] = [];
  if (duty.month?.trim()) lines.push(`Month: ${duty.month.trim()}`);
  if (weekLabel) lines.push(`Week: ${weekLabel}`);
  lines.push(`Archived Date: ${archiveDateStr} (Sunday 5:00 PM IST Rollover)`);
  lines.push('');
  lines.push('--- WEEKLY DUTY ASSIGNEES ---');
  if (duty.zaiHruaitu?.trim()) lines.push(`Zai Hruaitu: ${duty.zaiHruaitu.trim()}`);
  if (duty.hlaHriltu?.trim()) lines.push(`Hla Hriltu: ${duty.hlaHriltu.trim()}`);
  if (duty.pianoTumtu?.trim()) lines.push(`Piano Tumtu: ${duty.pianoTumtu.trim()}`);
  if (duty.lightAndSoundDuty?.trim()) lines.push(`Light & Sound: ${duty.lightAndSoundDuty.trim()}`);
  if (duty.pangparKhawitu?.trim()) lines.push(`Biak In Pangpar: ${duty.pangparKhawitu.trim()}`);

  const formatProgramSection = (heading: string, items?: ProgramField[]) => {
    const filled = (items || []).filter((item) => item?.value && item.value.trim().length > 0);
    if (filled.length === 0) return;
    lines.push('');
    lines.push(`--- ${heading} ---`);
    filled.forEach((item) => {
      lines.push(`${item.label || 'Item'}: ${item.value.trim()}`);
    });
  };

  formatProgramSection('SUNDAY SCHOOL PROGRAM', duty.servicePrograms?.sundaySchool);
  formatProgramSection('PATHIANNI CHAWHNU PROGRAM', duty.servicePrograms?.morning);
  formatProgramSection('PATHIANNI ZAN PROGRAM', duty.servicePrograms?.evening);

  const midWeekEntries = [
    { key: 'nilai', label: duty.midWeek?.nilai?.title || 'Nilai Zan' },
    { key: 'inrinni', label: duty.midWeek?.inrinni?.title || 'Inrinni Zan' },
  ];
  const midWeekLines: string[] = [];
  midWeekEntries.forEach(({ key, label }) => {
    const sec = (duty.midWeek as any)?.[key];
    if (!sec) return;
    const fields = [
      sec.hruaitu ? `Hruaitu: ${sec.hruaitu}` : '',
      sec.tantu ? `Tantu: ${sec.tantu}` : '',
      sec.thupui ? `Thupui: ${sec.thupui}` : '',
      sec.thuhriltu ? `Thuhriltu: ${sec.thuhriltu}` : '',
    ].filter(Boolean);
    if (fields.length > 0) {
      midWeekLines.push(`${label}: ${fields.join(' | ')}`);
    }
  });
  if (midWeekLines.length > 0) {
    lines.push('');
    lines.push('--- MID-WEEK SERVICES ---');
    lines.push(...midWeekLines);
  }

  return {
    title,
    date: archiveDateStr,
    category: 'Weekly Program',
    description: lines.join('\n').trim(),
    link: '',
  };
};

export const buildMonthlyDutyArchiveEntry = (
  duty: Partial<WeeklyDuty>,
  archiveDateStr: string
): Omit<ArchiveEntry, 'id'> => {
  const monthLabel = duty.month?.trim();
  const title = monthLabel
    ? `Monthly Duties: ${monthLabel}`
    : `Monthly Duties Archive (${archiveDateStr})`;

  const lines: string[] = [];
  if (monthLabel) lines.push(`Month: ${monthLabel}`);
  lines.push(`Archived Date: ${archiveDateStr} (Monthly Rollover)`);

  if (Array.isArray(duty.thawhlawmChiartute) && duty.thawhlawmChiartute.length > 0) {
    lines.push('');
    lines.push('--- THAWHLAWM CHHIARTUTE (OFFERING COUNTERS) ---');
    duty.thawhlawmChiartute.forEach((name, idx) => {
      if (name?.trim()) lines.push(`${idx + 1}. ${name.trim()}`);
    });
  }

  if (Array.isArray(duty.ushers) && duty.ushers.length > 0) {
    lines.push('');
    lines.push('--- USHERS ---');
    duty.ushers.forEach((name, idx) => {
      if (name?.trim()) lines.push(`${idx + 1}. ${name.trim()}`);
    });
  }

  if (Array.isArray(duty.buhfaithamHralhtute) && duty.buhfaithamHralhtute.length > 0) {
    lines.push('');
    lines.push('--- BUHFAITHAM HRALHTUTE ---');
    duty.buhfaithamHralhtute.forEach((name, idx) => {
      if (name?.trim()) lines.push(`${idx + 1}. ${name.trim()}`);
    });
  }

  return {
    title,
    date: archiveDateStr,
    category: 'Monthly Duty',
    description: lines.join('\n').trim(),
    link: '',
  };
};

export interface RolloverResult {
  rolledOver: boolean;
  archived: boolean;
  duties: WeeklyDuty | null;
  archiveTitle?: string;
}

/**
 * Idempotently archives the outgoing week's duties into `archives` (category: 'Weekly Program')
 * and blanks out weekly fields in `weeklyDuties/current` after every Sunday 5:00 PM IST.
 */
export const archiveAndResetWeeklyDutiesIfDue = async (
  db: any,
  options?: { force?: boolean; now?: Date }
): Promise<RolloverResult> => {
  if (!db?.collection) {
    return { rolledOver: false, archived: false, duties: null };
  }

  const now = options?.now || new Date();
  const cycle = getLatestSunday5pmCycle(now);
  const dutyRef = db.collection('weeklyDuties').doc('current');
  const dutySnap = await dutyRef.get();

  if (!dutySnap.exists) {
    return { rolledOver: false, archived: false, duties: null };
  }

  const currentData = dutySnap.data() as WeeklyDuty;
  const due = Boolean(options?.force) || isWeeklyDutyExpired(currentData, now);

  if (!due) {
    return { rolledOver: false, archived: false, duties: currentData };
  }

  let archived = false;
  let archiveTitle: string | undefined;

  if (hasWeeklyDutyContent(currentData)) {
    const archiveDocId = options?.force
      ? `weekly_duties_manual_${cycle.cutoffDateStr}_${now.getTime()}`
      : `weekly_duties_${cycle.cutoffDateStr}`;

    const archiveRef = db.collection('archives').doc(archiveDocId);
    const shouldWriteArchive = options?.force
      ? true
      : currentData.lastArchivedCycleKey !== cycle.cycleKey && !(await archiveRef.get()).exists;

    if (shouldWriteArchive) {
      const archiveEntry = buildWeeklyDutyArchiveEntry(currentData, cycle.cutoffDateStr);
      await archiveRef.set(archiveEntry, { merge: true });
      archived = true;
      archiveTitle = archiveEntry.title;
    }
  }

  const blanked = createBlankWeeklyDuty(currentData, cycle.cycleKey);
  blanked.lastArchivedCycleKey = archived
    ? cycle.cycleKey
    : currentData.lastArchivedCycleKey || cycle.cycleKey;

  await dutyRef.set(blanked);

  return {
    rolledOver: true,
    archived,
    duties: blanked,
    archiveTitle,
  };
};

/**
 * Idempotently archives the outgoing month's duties (Thawhlawm Chhiartute & Ushers)
 * into `archives` (category: 'Monthly Duty') and blanks out monthly fields on the 1st of each month (IST).
 */
export const archiveAndResetMonthlyDutiesIfDue = async (
  db: any,
  options?: { force?: boolean; now?: Date }
): Promise<RolloverResult> => {
  if (!db?.collection) {
    return { rolledOver: false, archived: false, duties: null };
  }

  const now = options?.now || new Date();
  const monthCycle = getLatestMonthlyCycle(now);
  const dutyRef = db.collection('weeklyDuties').doc('current');
  const dutySnap = await dutyRef.get();

  if (!dutySnap.exists) {
    return { rolledOver: false, archived: false, duties: null };
  }

  const currentData = dutySnap.data() as WeeklyDuty;
  const due = Boolean(options?.force) || isMonthlyDutyExpired(currentData, now);

  if (!due) {
    // Initialize cycle stamp on legacy active-month records without clearing them
    if (!currentData.lastMonthlyCycleKey) {
      const stamped: WeeklyDuty = {
        ...currentData,
        lastMonthlyCycleKey: monthCycle.monthKey,
        monthlyUpdatedAt: currentData.monthlyUpdatedAt || now.toISOString(),
      };
      await dutyRef.set(stamped, { merge: true });
      return { rolledOver: false, archived: false, duties: stamped };
    }
    return { rolledOver: false, archived: false, duties: currentData };
  }

  let archived = false;
  let archiveTitle: string | undefined;

  if (hasMonthlyDutyContent(currentData)) {
    const archiveDocId = options?.force
      ? `monthly_duties_manual_${monthCycle.monthKey}_${now.getTime()}`
      : `monthly_duties_${monthCycle.monthKey}`;

    const archiveRef = db.collection('archives').doc(archiveDocId);
    const shouldWriteArchive = options?.force
      ? true
      : currentData.lastMonthlyArchivedCycleKey !== monthCycle.monthKey &&
        !(await archiveRef.get()).exists;

    if (shouldWriteArchive) {
      const archiveDate = options?.force
        ? formatIstDateStr(now.getTime())
        : monthCycle.prevMonthEndDateStr;
      const archiveEntry = buildMonthlyDutyArchiveEntry(currentData, archiveDate);
      await archiveRef.set(archiveEntry, { merge: true });
      archived = true;
      archiveTitle = archiveEntry.title;
    }
  }

  const blanked = createBlankMonthlyDuty(currentData, monthCycle.monthKey);
  blanked.lastMonthlyArchivedCycleKey = archived
    ? monthCycle.monthKey
    : currentData.lastMonthlyArchivedCycleKey || monthCycle.monthKey;

  await dutyRef.set(blanked);

  return {
    rolledOver: true,
    archived,
    duties: blanked,
    archiveTitle,
  };
};

export const archiveAndResetAllDutiesIfDue = async (
  db: any,
  options?: { now?: Date }
): Promise<{ weekly: RolloverResult; monthly: RolloverResult; latestDuties: WeeklyDuty | null }> => {
  const weekly = await archiveAndResetWeeklyDutiesIfDue(db, options);
  const monthly = await archiveAndResetMonthlyDutiesIfDue(db, options);
  return {
    weekly,
    monthly,
    latestDuties: monthly.duties || weekly.duties,
  };
};
