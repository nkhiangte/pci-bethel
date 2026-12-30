import { ArchiveEntry, Committee, CommitteeMember } from '../types';
import { db } from '../services/firebase';
import firebaseConfig from '../../firebase-applet-config.json';

export interface ExistingPersonMedia {
  phone?: string;
  imageUrl?: string;
  sourceName: string;
}

export interface ParsedCommitteeMemberPreview {
  id: string;
  name: string;
  role: string;
  phone?: string;
  imageUrl?: string;
  retainedPhone: boolean;
  retainedImage: boolean;
}

export interface RolloverCommitteePlan {
  committeeId: string;
  committeeName: string;
  matchedSectionTitle: string;
  selected: boolean;
  currentMembers: CommitteeMember[];
  newMembers: ParsedCommitteeMemberPreview[];
  archiveSubCategory: string;
  archiveDepartment?: string;
  archiveTitle: string;
  archiveDocId: string;
  retainedPhoneCount: number;
  retainedImageCount: number;
}

export interface ParsedAnnouncementResult {
  announcementTitle: string;
  sections: Record<string, { title: string; members: { name: string; role: string }[] }>;
  fellowshipFound: string[];
}

const ROLE_ONLY_PARENTHETICAL_RE =
  /\s*\((Bialtu Pastor|Kohhran Secretary|Evangelist|Asst\.?\s*Leader[^)]*|Leader[^)]*|Treasurer[^)]*|Fin\.?\s*Secretary[^)]*|Secretary[^)]*|Ramthar agent|Kohhran H\s*aiawh|KTP\s*aiawh)\)\s*$/i;

/**
 * Normalizes a Mizo/English person name for matching across committees and announcements.
 * Handles dot differences ("C.Lalmuansanga" == "C Lalmuansanga"), T.Upa vs T Upa,
 * Mizo 'ṭ'/'Ṭ' vs 't', and optional trailing role parentheticals.
 */
export const normalizePersonName = (rawName: string, stripRoleParen = false): string => {
  if (!rawName) return '';
  let text = rawName.replace(/\u00a0/g, ' ').trim();
  if (stripRoleParen) {
    text = text.replace(ROLE_ONLY_PARENTHETICAL_RE, '').trim();
  }
  text = text
    .replace(/[ṭṬ]/g, 't')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  // Normalize "t upa" variations
  text = text.replace(/\bt\s+upa\b/g, 't upa');
  return text;
};

export const cleanPhoneValue = (phone: unknown): string | undefined => {
  if (phone === null || phone === undefined) return undefined;
  const s = String(phone).trim();
  if (!s || s === '-' || s.toLowerCase() === 'n/a') return undefined;
  return s;
};

export const extractAnnouncementId = (input: string): string => {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/announcements\/([A-Za-z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed.replace(/^\/+|\/+$/g, '');
};

export const fetchAnnouncementContent = async (
  idOrUrl: string
): Promise<{ id: string; title: string; content: string; date?: string }> => {
  const annId = extractAnnouncementId(idOrUrl);
  if (!annId) {
    throw new Error('Please enter a valid announcement link or ID.');
  }

  // 1. Try active Firestore instance first
  if (db && db.collection) {
    try {
      const doc = await db.collection('announcements').doc(annId).get();
      if (doc.exists) {
        const data = doc.data() || {};
        return {
          id: annId,
          title: data.title || 'Announcement',
          content: data.content || '',
          date: data.date
        };
      }
    } catch (err) {
      console.warn('Primary db announcement lookup failed, trying fallback:', err);
    }
  }

  // 2. Fallback to public (default) Firestore REST API on the same Firebase project
  const projectId = firebaseConfig?.projectId || 'bethelpci';
  const restUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/announcements/${encodeURIComponent(annId)}`;
  const res = await fetch(restUrl);
  if (!res.ok) {
    throw new Error(`Could not find announcement "${annId}". You can also paste the announcement text/HTML manually.`);
  }
  const json = await res.json();
  const fields = json?.fields || {};
  const content = fields.content?.stringValue || '';
  if (!content) {
    throw new Error('Announcement was found, but its content is empty.');
  }
  return {
    id: annId,
    title: fields.title?.stringValue || 'Announcement',
    content,
    date: fields.date?.stringValue
  };
};

const singularizeRole = (rawRole: string): string => {
  const r = rawRole.replace(/\s+/g, ' ').trim();
  if (/^Asst\.?\s*Secretaries/i.test(r)) {
    return r.replace(/^Asst\.?\s*Secretaries/i, 'Asst. Secretary');
  }
  if (/^Secretaries/i.test(r)) {
    return r.replace(/^Secretaries/i, 'Secretary');
  }
  if (/^Vice\s*Chairmen/i.test(r)) {
    return r.replace(/^Vice\s*Chairmen/i, 'Vice Chairman');
  }
  if (/^Chairmen/i.test(r)) {
    return r.replace(/^Chairmen/i, 'Chairman');
  }
  return r;
};

/**
 * Splits a comma-separated list of names ONLY on commas outside parentheses.
 */
const splitNamesOutsideParens = (text: string): string[] => {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
};

/**
 * Extracts clean member name and moves trailing role annotations like (Bialtu Pastor) into role.
 * Keeps disambiguating notes like (Bial 8) / (Bial 9) inside the member name.
 */
const extractNameAndRoleNote = (
  rawPerson: string,
  baseRole: string
): { name: string; role: string } => {
  const trimmed = rawPerson.replace(/\s+/g, ' ').trim();
  const match = trimmed.match(ROLE_ONLY_PARENTHETICAL_RE);
  if (match && match[1]) {
    const cleanName = trimmed.replace(ROLE_ONLY_PARENTHETICAL_RE, '').trim();
    const note = match[1].trim();
    const combinedRole =
      baseRole && baseRole !== 'Member'
        ? `${baseRole} (${note})`
        : note;
    return { name: cleanName, role: combinedRole };
  }
  return { name: trimmed, role: baseRole };
};

const normalizeCommitteeHeadingKey = (heading: string): string => {
  const clean = heading
    .replace(/\u00a0/g, ' ')
    .replace(/^\d+\.\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (clean.includes('executive body')) return 'Kohhran Committee';
  if (clean === 'sunday school') return 'Sunday School';
  if (clean.includes('finance')) return 'Finance Committee';
  if (clean.includes('ramthar')) return 'Ramthar Committee';
  if (clean.includes('building')) return 'Building Committee';
  if (clean.includes('social front')) return 'Social Front Committee';
  if (clean.includes('refreshment')) return 'Refreshment Committee';
  if (clean.includes('kristian chhungkua')) return 'Kristian Chhungkua Committee';
  if (clean.includes('worship')) return 'Worship Committee';
  if (clean.includes('masihi sangati')) return 'Masihi Sangati Committee';
  if (clean.includes('reception') || clean.includes('ushering')) {
    return 'Reception, Ushering & Decoration Committee';
  }
  if (clean.includes('archive') && clean.includes('library')) {
    return 'Archive & Library Committee';
  }
  if (clean === 'bsi' || clean.includes('bible society')) {
    return 'Bible Society of India (BSI)';
  }
  if (clean.includes('bungraw enkawltu')) return 'Bungraw Enkawltu Committee';
  return clean;
};

const parseStandardCommitteeList = (
  ulEl: Element
): { name: string; role: string }[] => {
  const results: { name: string; role: string }[] = [];
  let subSection: 'Hruaitute' | 'Members' | 'Ex-Officio' = 'Members';

  const items = Array.from(ulEl.querySelectorAll(':scope > li'));
  for (const li of items) {
    const rawText = (li.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawText) continue;

    const lower = rawText.toLowerCase();
    if (lower === 'hruaitute') {
      subSection = 'Hruaitute';
      continue;
    }
    if (lower === 'members' || lower === 'member') {
      subSection = 'Members';
      continue;
    }
    if (lower === 'ex-officio' || lower === 'ex officio') {
      subSection = 'Ex-Officio';
      continue;
    }
    if (lower === 'kohhran committee aiawh') {
      subSection = 'Members';
      continue;
    }

    const colonIdx = rawText.indexOf(':');
    if (colonIdx > 0 && colonIdx < 45) {
      const rolePart = singularizeRole(rawText.slice(0, colonIdx));
      const namesPart = rawText.slice(colonIdx + 1).trim();
      const splitNames = splitNamesOutsideParens(namesPart);
      for (const person of splitNames) {
        if (!person) continue;
        const extracted = extractNameAndRoleNote(person, rolePart);
        results.push(extracted);
      }
    } else {
      const baseRole = subSection === 'Ex-Officio' ? 'Ex-Officio' : 'Member';
      const extracted = extractNameAndRoleNote(rawText, baseRole);
      results.push(extracted);
    }
  }

  return results;
};

const parseSundaySchoolList = (ulEl: Element): { name: string; role: string }[] => {
  const results: { name: string; role: string }[] = [];
  let mode: 'hotute' | 'puitling' | 'naupang' = 'hotute';
  let currentDept = '';

  const items = Array.from(ulEl.querySelectorAll(':scope > li'));
  for (const li of items) {
    const rawText = (li.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawText) continue;
    const lower = rawText.toLowerCase();

    if (lower === 'hotute') {
      mode = 'hotute';
      continue;
    }
    if (lower.includes('puitling sunday school')) {
      mode = 'puitling';
      continue;
    }
    if (lower.includes('naupang sunday school')) {
      mode = 'naupang';
      continue;
    }

    if (mode === 'hotute') {
      const colonIdx = rawText.indexOf(':');
      if (colonIdx > 0) {
        const rolePart = singularizeRole(rawText.slice(0, colonIdx));
        const namesPart = rawText.slice(colonIdx + 1).trim();
        for (const person of splitNamesOutsideParens(namesPart)) {
          if (!person) continue;
          results.push(extractNameAndRoleNote(person, rolePart));
        }
      }
    } else if (mode === 'naupang') {
      if (/dept\.?$/i.test(rawText) && !rawText.includes(':')) {
        currentDept = rawText;
        continue;
      }
      if (currentDept && /^leader\s*:/i.test(rawText)) {
        const leaderName = rawText.replace(/^leader\s*:/i, '').trim();
        if (leaderName) {
          results.push({
            name: leaderName,
            role: `Leader, ${currentDept}`
          });
        }
      }
    }
  }

  return results;
};

/**
 * Parses either HTML announcement content or plain pasted text into committee sections.
 */
export const parseAnnouncementCommittees = (
  content: string,
  announcementTitle = 'Announcement'
): ParsedAnnouncementResult => {
  const sections: Record<string, { title: string; members: { name: string; role: string }[] }> = {};
  const fellowshipFound: string[] = [];

  // Wrap plain text into pseudo-HTML if no tags are present
  const hasHtmlTags = /<(h[1-4]|ul|li|p)\b/i.test(content);
  let html = content;
  if (!hasHtmlTags) {
    const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const rebuilt: string[] = [];
    let inList = false;
    for (const line of lines) {
      const isHeading =
        /^\d+\.\s*Executive Body/i.test(line) ||
        /^(Sunday School|Finance Committee|Ramthar Committee|Building Committee|Social Front|Refreshment Committee|Kristian Chhungkua Committee|Worship Committee|Masihi Sangati|Reception,?\s*Ushering|Archive\s*&\s*Library|BSI|Bungraw Enkawltu)$/i.test(
          line
        );
      if (isHeading) {
        if (inList) {
          rebuilt.push('</ul>');
          inList = false;
        }
        rebuilt.push(`<h3>${line}</h3><ul>`);
        inList = true;
      } else {
        if (!inList) {
          rebuilt.push('<ul>');
          inList = true;
        }
        rebuilt.push(`<li>${line}</li>`);
      }
    }
    if (inList) rebuilt.push('</ul>');
    html = rebuilt.join('');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const children = Array.from(doc.body.children);

  let currentHeading = '';
  let currentH2 = '';

  for (const el of children) {
    const tag = el.tagName.toLowerCase();
    const text = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

    if (tag === 'h2') {
      currentH2 = text;
      if (/executive body/i.test(text)) {
        currentHeading = text;
      } else {
        currentHeading = '';
      }
    } else if (tag === 'h3') {
      currentHeading = text;
    } else if (tag === 'ul' && currentHeading) {
      const lowerHeading = currentHeading.toLowerCase();
      if (
        lowerHeading.includes('kohhran hmeichhia') ||
        lowerHeading.includes('ktp') ||
        lowerHeading.includes('pavalai')
      ) {
        fellowshipFound.push(currentHeading);
        continue;
      }

      // Skip "2. Thuhriltute" / "4. Tantute" subsections (their h3s are Sunday School, Pathianni Chawhnu, etc.)
      if (
        /thuhriltute|tantute|ṭantute|chanchinbu|auditors|tawngtai|ṭawngṭai/i.test(currentH2)
      ) {
        continue;
      }

      const mappedName = normalizeCommitteeHeadingKey(currentHeading);
      if (mappedName === 'Sunday School') {
        const ssMembers = parseSundaySchoolList(el);
        if (ssMembers.length > 0) {
          sections[mappedName] = { title: currentHeading, members: ssMembers };
        }
      } else {
        const parsedMembers = parseStandardCommitteeList(el);
        if (parsedMembers.length > 0) {
          sections[mappedName] = { title: currentHeading, members: parsedMembers };
        }
      }
    }
  }

  return {
    announcementTitle,
    sections,
    fellowshipFound
  };
};

/**
 * Builds a lookup index of phone numbers and photos across all committees and optional secondary records.
 */
export const buildExistingPersonMediaMap = (
  committees: Committee[],
  extraPeople: { name?: string; phone?: string; phoneNumber?: string; imageUrl?: string }[] = []
): Map<string, ExistingPersonMedia> => {
  const map = new Map<string, ExistingPersonMedia>();

  const registerPerson = (
    rawName: string | undefined,
    phoneRaw: unknown,
    imageUrlRaw: string | undefined
  ) => {
    if (!rawName) return;
    const phone = cleanPhoneValue(phoneRaw);
    const imageUrl = imageUrlRaw?.trim() || undefined;
    if (!phone && !imageUrl) return;

    const keys = [
      normalizePersonName(rawName, false),
      normalizePersonName(rawName, true)
    ].filter(Boolean);

    for (const key of keys) {
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { phone, imageUrl, sourceName: rawName });
      } else {
        map.set(key, {
          phone: existing.phone || phone,
          imageUrl: existing.imageUrl || imageUrl,
          sourceName: existing.sourceName
        });
      }
    }
  };

  // Primary priority: existing committee members
  for (const c of committees) {
    for (const m of c.members || []) {
      registerPerson(m.name, m.phone, m.imageUrl);
    }
  }

  // Secondary fallback: pastors / elders / KTP leaders etc.
  for (const p of extraPeople) {
    registerPerson(p.name, p.phone || p.phoneNumber, p.imageUrl);
  }

  return map;
};

export const findExistingMediaForName = (
  name: string,
  mediaMap: Map<string, ExistingPersonMedia>
): ExistingPersonMedia | undefined => {
  const exactKey = normalizePersonName(name, false);
  const strippedKey = normalizePersonName(name, true);
  return mediaMap.get(exactKey) || mediaMap.get(strippedKey);
};

export const getArchiveTargetForCommittee = (
  committeeName: string
): { subCategory: string; department?: string; slug: string; titlePrefix?: string } => {
  const lower = committeeName.toLowerCase();
  if (lower.includes('kohhran committee')) {
    return { subCategory: 'Executive Body', slug: 'eb', titlePrefix: 'Executive Body' };
  }
  if (lower === 'sunday school' || lower.includes('sunday school')) {
    return {
      subCategory: 'SUNDAY SCHOOL',
      department: 'Committee',
      slug: 'ss-committee',
      titlePrefix: 'Sunday School Committee'
    };
  }
  if (lower.includes('finance')) return { subCategory: 'FINANCE', slug: 'finance' };
  if (lower.includes('ramthar')) return { subCategory: 'Ramthar', slug: 'ramthar' };
  if (lower.includes('building')) return { subCategory: 'BUILDING', slug: 'building' };
  if (lower.includes('social front')) return { subCategory: 'SOCIAL FRONT', slug: 'socialfront' };
  if (lower.includes('refreshment')) return { subCategory: 'REFRESHMENT', slug: 'refreshment' };
  if (lower.includes('kristian chhungkua')) return { subCategory: 'KRISTIAN CHHUNGKUA', slug: 'kck' };
  if (lower.includes('worship')) return { subCategory: 'WORSHIP', slug: 'worship' };
  if (lower.includes('masihi')) return { subCategory: 'MASIHI SANGATI', slug: 'masihi' };
  if (lower.includes('reception') || lower.includes('ushering')) {
    return { subCategory: 'RECEPTION, USHERING & DECORATION', slug: 'rud' };
  }
  if (lower.includes('archive') || lower.includes('library')) {
    return { subCategory: 'ARCHIVE & LIBRARY', slug: 'archlib' };
  }
  if (lower.includes('bsi') || lower.includes('bible society')) {
    return { subCategory: 'BSI', slug: 'bsi' };
  }
  if (lower.includes('bungraw')) {
    return { subCategory: 'BUNGRAW ENKAWLTU', slug: 'bungraw' };
  }
  return {
    subCategory: committeeName.toUpperCase(),
    slug: committeeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  };
};

export const formatCommitteeArchiveDescription = (
  committee: Committee,
  archiveYear: string
): string => {
  const members = committee.members || [];
  if (members.length === 0) {
    return `No member records for ${archiveYear}.`;
  }

  const isKohhran = committee.name.toLowerCase() === 'kohhran committee';
  const officeBearers: CommitteeMember[] = [];
  const exOfficio: CommitteeMember[] = [];
  const regularMembers: CommitteeMember[] = [];

  for (const m of members) {
    const role = (m.role || 'Member').trim();
    const roleLower = role.toLowerCase();
    if (roleLower.includes('ex-officio') || roleLower.includes('ex officio')) {
      exOfficio.push(m);
    } else if (
      roleLower === 'member' ||
      roleLower === 'committee member' ||
      (isKohhran && (roleLower === 'upa' || roleLower === 't upa' || roleLower === 't.upa' || roleLower === 'probationary pastor'))
    ) {
      regularMembers.push(m);
    } else {
      officeBearers.push(m);
    }
  }

  const lines: string[] = [];

  if (officeBearers.length > 0) {
    lines.push('Hruaitute:');
    for (const ob of officeBearers) {
      lines.push(`${ob.role} : ${ob.name}`);
    }
  }

  if (regularMembers.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push(isKohhran ? 'Committee Members:' : `Members (${regularMembers.length}):`);
    for (const rm of regularMembers) {
      lines.push(isKohhran && rm.role ? `${rm.name} (${rm.role})` : rm.name);
    }
  }

  if (exOfficio.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('Ex-Officio:');
    for (const ex of exOfficio) {
      lines.push(ex.role && ex.role.toLowerCase() !== 'ex-officio' ? `${ex.name} (${ex.role})` : ex.name);
    }
  }

  return lines.join('\n');
};

export const buildCommitteeArchivePayload = (
  committee: Committee,
  archiveYear: string
): { docId: string; entry: Omit<ArchiveEntry, 'id'> } => {
  const target = getArchiveTargetForCommittee(committee.name);
  const title = target.titlePrefix
    ? `${target.titlePrefix} ${archiveYear}`
    : archiveYear;

  const entry: Omit<ArchiveEntry, 'id'> = {
    title,
    date: `${archiveYear}-01-01`,
    category: 'Rawngbawltu te',
    subCategory: target.subCategory,
    description: formatCommitteeArchiveDescription(committee, archiveYear),
    link: '',
    tenureYears: archiveYear,
    ...(target.department ? { department: target.department } : {})
  };

  return {
    docId: `${target.slug}-${archiveYear}`,
    entry
  };
};

export const buildRolloverPlans = (params: {
  committees: Committee[];
  parsedAnnouncement: ParsedAnnouncementResult;
  mediaMap: Map<string, ExistingPersonMedia>;
  archiveYear: string;
  retainKohhranNonOb?: boolean;
  retainSundaySchoolKohhranRow?: boolean;
}): RolloverCommitteePlan[] => {
  const {
    committees,
    parsedAnnouncement,
    mediaMap,
    archiveYear,
    retainKohhranNonOb = true,
    retainSundaySchoolKohhranRow = true
  } = params;

  return committees.map((committee, cIdx) => {
    const target = getArchiveTargetForCommittee(committee.name);
    const matchedSection = parsedAnnouncement.sections[committee.name];

    const finalMembersRaw: { name: string; role: string }[] = matchedSection
      ? [...matchedSection.members]
      : [];

    // For Kohhran Committee: announcement section "1. Executive Body" lists the 6 Office Bearers.
    // Retain existing Upas, T.Upas, and Probationary Pastor who aren't already in the 6 OBs.
    if (
      committee.name.toLowerCase() === 'kohhran committee' &&
      matchedSection &&
      retainKohhranNonOb
    ) {
      const obKeys = new Set(
        finalMembersRaw.map(m => normalizePersonName(m.name, true))
      );
      for (const existing of committee.members || []) {
        const key = normalizePersonName(existing.name, true);
        if (!obKeys.has(key)) {
          const r = (existing.role || '').trim();
          const demotedRole =
            /chairman|secretary|treasurer|finance/i.test(r)
              ? existing.name.toLowerCase().startsWith('t upa') || existing.name.toLowerCase().startsWith('t.upa')
                ? 'T Upa'
                : existing.name.toLowerCase().includes('pastor')
                  ? 'Pastor'
                  : 'Upa'
              : r || 'Upa';
          finalMembersRaw.push({ name: existing.name, role: demotedRole });
        }
      }
    }

    // For Sunday School: optionally retain "Kohhran Committee te" row if it existed
    if (
      committee.name.toLowerCase() === 'sunday school' &&
      matchedSection &&
      retainSundaySchoolKohhranRow
    ) {
      const hasKc = finalMembersRaw.some(m =>
        m.name.toLowerCase().includes('kohhran committee')
      );
      if (!hasKc) {
        finalMembersRaw.splice(
          Math.min(6, finalMembersRaw.length),
          0,
          { name: 'Kohhran Committee te', role: 'Member' }
        );
      }
    }

    let retainedPhoneCount = 0;
    let retainedImageCount = 0;
    const nowSeed = Date.now();

    const newMembers: ParsedCommitteeMemberPreview[] = finalMembersRaw.map((item, idx) => {
      const match = findExistingMediaForName(item.name, mediaMap);
      const phone = match?.phone;
      const imageUrl = match?.imageUrl;
      if (phone) retainedPhoneCount++;
      if (imageUrl) retainedImageCount++;

      return {
        id: `${nowSeed}_${cIdx}_${idx}`,
        name: item.name,
        role: item.role,
        phone,
        imageUrl,
        retainedPhone: Boolean(phone),
        retainedImage: Boolean(imageUrl)
      };
    });

    const archivePayload = buildCommitteeArchivePayload(committee, archiveYear);

    return {
      committeeId: committee.id,
      committeeName: committee.name,
      matchedSectionTitle: matchedSection?.title || '',
      selected: Boolean(matchedSection),
      currentMembers: committee.members || [],
      newMembers,
      archiveSubCategory: target.subCategory,
      archiveDepartment: target.department,
      archiveTitle: archivePayload.entry.title,
      archiveDocId: archivePayload.docId,
      retainedPhoneCount,
      retainedImageCount
    };
  });
};
