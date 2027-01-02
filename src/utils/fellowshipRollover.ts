import { ArchiveEntry, CommitteeImage, CommitteeMember, KTPHruaitute, KTPMember, Ministry } from '../types';
import { db } from '../services/firebase';
import {
  buildExistingPersonMediaMap,
  cleanPhoneValue,
  fetchAnnouncementContent,
  findExistingMediaForName,
  normalizePersonName
} from './committeeRollover';

export interface FellowshipCurrentState {
  id: 'kpvm' | 'pavlai' | 'ktp';
  name: string;
  subCategory: 'KOHHRAN HMEICHHIA' | 'KOHHRAN PAVALAI PAWL' | 'KTP';
  currentYear: string;
  members: CommitteeMember[];
  images: CommitteeImage[];
  ktpRaw?: KTPHruaitute;
}

export interface ParsedFellowshipMemberPreview {
  id: string;
  name: string;
  role: string;
  phone?: string;
  imageUrl?: string;
  retainedPhone: boolean;
  retainedImage: boolean;
}

export interface FellowshipRolloverPlan {
  fellowshipId: 'kpvm' | 'pavlai' | 'ktp';
  name: string;
  subCategory: string;
  selected: boolean;
  archiveYear: string;
  newYear: string;
  archiveDocId: string;
  currentMembersCount: number;
  currentImages: CommitteeImage[];
  archiveDescription: string;
  newMembers: ParsedFellowshipMemberPreview[];
  retainedPhoneCount: number;
  retainedImageCount: number;
  matchedAnnouncementSection?: string;
}

/**
 * Fetches the current 2026 active state of all 3 Fellowships from Firestore.
 */
export const fetchCurrentFellowshipData = async (
  baseYear = '2026'
): Promise<FellowshipCurrentState[]> => {
  if (!db || !db.collection) return [];

  const results: FellowshipCurrentState[] = [];

  // 1. Kohhran Hmeichhia (ministries/kpvm)
  try {
    const khDoc = await db.collection('ministries').doc('kpvm').get();
    if (khDoc.exists) {
      const data = khDoc.data() as Ministry;
      results.push({
        id: 'kpvm',
        name: 'Kohhran Hmeichhia',
        subCategory: 'KOHHRAN HMEICHHIA',
        currentYear: baseYear,
        members: data.members || [],
        images: data.leadersImages || []
      });
    }
  } catch (err) {
    console.error('Failed to load KPVM:', err);
  }

  // 2. Kohhran Pavalai Pawl (ministries/pavlai)
  try {
    const kppDoc = await db.collection('ministries').doc('pavlai').get();
    if (kppDoc.exists) {
      const data = kppDoc.data() as Ministry;
      results.push({
        id: 'pavlai',
        name: 'Kohhran Pavalai Pawl',
        subCategory: 'KOHHRAN PAVALAI PAWL',
        currentYear: baseYear,
        members: data.members || [],
        images: data.leadersImages || []
      });
    }
  } catch (err) {
    console.error('Failed to load Pavlai:', err);
  }

  // 3. KTP (ktpLeaders/2026 or available latest)
  try {
    const ktpDoc = await db.collection('ktpLeaders').doc(baseYear).get();
    if (ktpDoc.exists) {
      const data = ktpDoc.data() as KTPHruaitute;
      const combinedMembers: CommitteeMember[] = [
        ...(data.leaders || []).map((m) => ({ ...m, role: m.role || 'Office Bearer' })),
        ...(data.committeeMembers || []).map((m) => ({ ...m, role: m.role || 'Committee Member' })),
        ...(data.exOfficioMembers || []).map((m) => ({ ...m, role: m.role || 'Ex-Officio' }))
      ];
      results.push({
        id: 'ktp',
        name: 'Kristian Ṭhalai Pawl (KTP)',
        subCategory: 'KTP',
        currentYear: baseYear,
        members: combinedMembers,
        images: data.leadersImages || [],
        ktpRaw: data
      });
    } else {
      // Try fallback to any doc in ktpLeaders
      const allKtp = await db.collection('ktpLeaders').get();
      if (!allKtp.empty) {
        const first = allKtp.docs[0];
        const data = first.data() as KTPHruaitute;
        const combinedMembers: CommitteeMember[] = [
          ...(data.leaders || []).map((m) => ({ ...m, role: m.role || 'Office Bearer' })),
          ...(data.committeeMembers || []).map((m) => ({ ...m, role: m.role || 'Committee Member' })),
          ...(data.exOfficioMembers || []).map((m) => ({ ...m, role: m.role || 'Ex-Officio' }))
        ];
        results.push({
          id: 'ktp',
          name: 'Kristian Ṭhalai Pawl (KTP)',
          subCategory: 'KTP',
          currentYear: first.id,
          members: combinedMembers,
          images: data.leadersImages || [],
          ktpRaw: data
        });
      }
    }
  } catch (err) {
    console.error('Failed to load KTP:', err);
  }

  return results;
};

/**
 * Builds a readable description for a Fellowship archive entry.
 */
export const formatFellowshipArchiveDescription = (
  fellowship: FellowshipCurrentState,
  year: string
): string => {
  const lines: string[] = [];

  if (fellowship.id === 'ktp' && fellowship.ktpRaw) {
    const { leaders = [], committeeMembers = [], exOfficioMembers = [], groupLeaders = [] } =
      fellowship.ktpRaw;

    if (leaders.length > 0) {
      lines.push('Hruaitute (Office Bearers):');
      for (const ob of leaders) {
        lines.push(`${ob.role || 'Office Bearer'} : ${ob.name}`);
      }
    }

    if (committeeMembers.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push(`Committee Members (${committeeMembers.length}):`);
      for (const cm of committeeMembers) {
        lines.push(cm.name);
      }
    }

    if (exOfficioMembers.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push('Ex-Officio:');
      for (const ex of exOfficioMembers) {
        lines.push(ex.role ? `${ex.name} (${ex.role})` : ex.name);
      }
    }

    if (groupLeaders.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push('Group Hruaitute:');
      for (const grp of groupLeaders) {
        const memStr = (grp.members || [])
          .map((m) => `${m.role ? m.role + ': ' : ''}${m.name}`)
          .join(', ');
        lines.push(`${grp.groupName}: ${memStr}`);
      }
    }
  } else {
    const members = fellowship.members || [];
    const officeBearers: CommitteeMember[] = [];
    const regularMembers: CommitteeMember[] = [];
    const representatives: CommitteeMember[] = [];

    for (const m of members) {
      const roleLower = (m.role || '').toLowerCase();
      if (roleLower.includes('aiawh') || roleLower.includes('ex-officio') || roleLower.includes('ex officio')) {
        representatives.push(m);
      } else if (
        roleLower === 'member' ||
        roleLower === 'committee member' ||
        !roleLower
      ) {
        regularMembers.push(m);
      } else {
        officeBearers.push(m);
      }
    }

    if (officeBearers.length > 0) {
      lines.push('Hruaitute:');
      for (const ob of officeBearers) {
        lines.push(`${ob.role} : ${ob.name}`);
      }
    }

    if (regularMembers.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push(`Members (${regularMembers.length}):`);
      for (const rm of regularMembers) {
        lines.push(rm.name);
      }
    }

    if (representatives.length > 0) {
      if (lines.length > 0) lines.push('');
      lines.push('Kohhran Committee Aiawh:');
      for (const rep of representatives) {
        lines.push(rep.role && rep.role !== 'Member' ? `${rep.name} (${rep.role})` : rep.name);
      }
    }
  }

  if (lines.length === 0) {
    return `Archive record for ${fellowship.name} ${year}`;
  }

  return lines.join('\n');
};

/**
 * Builds the ArchiveEntry document payload for saving a fellowship to Archives.
 */
export const buildFellowshipArchivePayload = (
  fellowship: FellowshipCurrentState,
  year: string
): { docId: string; entry: Omit<ArchiveEntry, 'id'> } => {
  const docSlug =
    fellowship.id === 'kpvm' ? 'kh' : fellowship.id === 'pavlai' ? 'kpp' : 'ktp';
  const docId = `${docSlug}-${year}`;

  const imageUrls = (fellowship.images || [])
    .map((img) => img.url?.trim())
    .filter((u): u is string => Boolean(u));

  const entry: Omit<ArchiveEntry, 'id'> = {
    title: year,
    date: `${year}-01-01`,
    category: 'Rawngbawltu te',
    subCategory: fellowship.subCategory,
    description: formatFellowshipArchiveDescription(fellowship, year),
    link: '',
    imageUrls,
    tenureYears: year
  };

  return { docId, entry };
};

/**
 * Parses an archive description string into structured CommitteeMember objects.
 */
export const parseArchiveDescriptionToMembers = (description: string): CommitteeMember[] => {
  if (!description) return [];
  const lines = description.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const members: CommitteeMember[] = [];
  let section: 'Hruaitute' | 'Members' | 'Aiawh' = 'Members';

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.startsWith('hruaitute')) {
      section = 'Hruaitute';
      continue;
    }
    if (lower.startsWith('members') || lower.startsWith('committee members')) {
      section = 'Members';
      continue;
    }
    if (lower.includes('aiawh') || lower.includes('ex-officio') || lower.includes('ex officio')) {
      section = 'Aiawh';
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < 35) {
      const role = line.slice(0, colonIdx).trim();
      const name = line.slice(colonIdx + 1).trim();
      if (name) {
        members.push({ id: `arch_${members.length}_${name.replace(/\s+/g, '_')}`, name, role });
      }
    } else {
      const match = line.match(/^(.*?)\s*\((.*?)\)$/);
      if (match) {
        members.push({ id: `arch_${members.length}_${match[1].trim().replace(/\s+/g, '_')}`, name: match[1].trim(), role: match[2].trim() });
      } else {
        const role = section === 'Aiawh' ? 'Kohhran Committee Aiawh' : 'Member';
        members.push({ id: `arch_${members.length}_${line.replace(/\s+/g, '_')}`, name: line, role });
      }
    }
  }

  return members;
};

/**
 * Loads members and photos for a given year for Kohhran Hmeichhia (kpvm) or Kohhran Pavalai Pawl (pavlai).
 * Checks yearlyData on the ministry document, active fields, or falls back to archives.
 */
export const fetchMinistryDataForYear = async (
  ministryId: string,
  year: string,
  currentDocData?: any
): Promise<{ members: CommitteeMember[]; leadersImages: CommitteeImage[] } | null> => {
  if (!db || !db.collection) return null;

  try {
    const ministryDoc =
      currentDocData || (await db.collection('ministries').doc(ministryId).get()).data();

    // 1. Check if ministry document has stored yearlyData
    if (ministryDoc?.yearlyData?.[year]) {
      const yd = ministryDoc.yearlyData[year];
      return {
        members: yd.members || [],
        leadersImages: yd.leadersImages || []
      };
    }

    // 2. For current/new term (2027) if no yearlyData override, return active doc data
    if (year === '2027') {
      return {
        members: ministryDoc?.members || [],
        leadersImages: ministryDoc?.leadersImages || []
      };
    }

    // Prepare known media map from current active members
    const knownMap = new Map<string, { phone?: string; imageUrl?: string }>();
    (ministryDoc?.members || []).forEach((m: any) => {
      if (m.name) {
        const clean = m.name.trim().toLowerCase().replace(/^(pu|pi|tv|nl)\.?\s+/i, '');
        knownMap.set(clean, { phone: m.phone, imageUrl: m.imageUrl });
      }
    });

    // 3. Look up archives for this year (e.g. kh-2026, kpp-2026)
    const docSlug = ministryId === 'kpvm' ? 'kh' : 'kpp';
    const candidateDocIds = [`${docSlug}-${year}`, `${docSlug}-${year}-2026`, `${docSlug}-2025-2026`];

    for (const docId of candidateDocIds) {
      try {
        const archSnap = await db.collection('archives').doc(docId).get();
        if (archSnap.exists) {
          const arch = archSnap.data() || {};
          const members = parseArchiveDescriptionToMembers(arch.description || '');
          // Enrich with known phone numbers and photos
          members.forEach((m) => {
            const clean = m.name.trim().toLowerCase().replace(/^(pu|pi|tv|nl)\.?\s+/i, '');
            const match = knownMap.get(clean);
            if (match) {
              if (match.phone && !m.phone) m.phone = match.phone;
              if (match.imageUrl && !m.imageUrl) m.imageUrl = match.imageUrl;
            }
          });

          const leadersImages: CommitteeImage[] = (arch.imageUrls || []).map((url: string, idx: number) => ({
            id: `arch_img_${idx}`,
            url,
            uploadedAt: arch.date || `${year}-01-01`
          }));
          return { members, leadersImages };
        }
      } catch {
        // Continue
      }
    }

    // 4. Query archives collection directly if not matching candidate ID
    try {
      const subCategory = ministryId === 'kpvm' ? 'KOHHRAN HMEICHHIA' : 'KOHHRAN PAVALAI PAWL';
      const snap = await db.collection('archives').where('subCategory', '==', subCategory).get();
      const matchDoc = snap.docs.find(d => {
        const data = d.data();
        return data.title === year || data.tenureYears === year || d.id === `${docSlug}-${year}`;
      });
      if (matchDoc) {
        const arch = matchDoc.data();
        const members = parseArchiveDescriptionToMembers(arch.description || '');
        members.forEach((m) => {
          const clean = m.name.trim().toLowerCase().replace(/^(pu|pi|tv|nl)\.?\s+/i, '');
          const match = knownMap.get(clean);
          if (match) {
            if (match.phone && !m.phone) m.phone = match.phone;
            if (match.imageUrl && !m.imageUrl) m.imageUrl = match.imageUrl;
          }
        });
        const leadersImages: CommitteeImage[] = (arch.imageUrls || []).map((url: string, idx: number) => ({
          id: `arch_img_${idx}`,
          url,
          uploadedAt: arch.date || `${year}-01-01`
        }));
        return { members, leadersImages };
      }
    } catch {
      // Continue
    }

    // 5. Fallback if active data belongs to this year
    if (ministryDoc?.members) {
      return {
        members: ministryDoc.members || [],
        leadersImages: ministryDoc.leadersImages || []
      };
    }
  } catch (err) {
    console.error('Error in fetchMinistryDataForYear:', err);
  }

  return null;
};

/**
 * Returns available years for a ministry (e.g. ['2027', '2026', ...])
 */
export const getAvailableMinistryYears = async (ministryId: string): Promise<string[]> => {
  const yearsSet = new Set<string>(['2027', '2026']);
  if (!db || !db.collection) return Array.from(yearsSet);

  try {
    const minDoc = await db.collection('ministries').doc(ministryId).get();
    if (minDoc.exists) {
      const yData = (minDoc.data() as any)?.yearlyData;
      if (yData && typeof yData === 'object') {
        Object.keys(yData).forEach((y) => {
          if (y) yearsSet.add(y);
        });
      }
    }

    const subCategory = ministryId === 'kpvm' ? 'KOHHRAN HMEICHHIA' : 'KOHHRAN PAVALAI PAWL';
    const snap = await db.collection('archives').where('subCategory', '==', subCategory).get();
    snap.docs.forEach((doc) => {
      const title = doc.data().title;
      const tenureYears = doc.data().tenureYears;
      if (tenureYears && /^\d{4}/.test(tenureYears)) {
        yearsSet.add(tenureYears);
      } else if (title && /^\d{4}/.test(title)) {
        yearsSet.add(title);
      }
    });
  } catch (err) {
    console.error('Error fetching available ministry years:', err);
  }

  return Array.from(yearsSet).sort((a, b) => b.localeCompare(a));
};

/**
 * Parses fellowship sections from announcement HTML or plain text.
 */
export const parseFellowshipAnnouncementSections = (
  content: string
): Record<
  'kpvm' | 'pavlai' | 'ktp',
  {
    title: string;
    officeBearers: { name: string; role: string }[];
    members: { name: string; role: string }[];
    representatives: { name: string; role: string }[];
    allMembers: { name: string; role: string }[];
  } | null
> => {
  const parser = new DOMParser();
  const html = content.replace(/\u00a0/g, ' ').replace(/&nbsp;/gi, ' ');
  const doc = parser.parseFromString(html, 'text/html');

  const result: Record<'kpvm' | 'pavlai' | 'ktp', any> = {
    kpvm: null,
    pavlai: null,
    ktp: null
  };

  const headings = Array.from(doc.querySelectorAll('h2, h3'));
  for (const h of headings) {
    const text = (h.textContent || '').replace(/\s+/g, ' ').trim();
    const lower = text.toLowerCase();

    let targetId: 'kpvm' | 'pavlai' | 'ktp' | null = null;
    if (lower.includes('kohhran hmeichhia')) targetId = 'kpvm';
    else if (lower.includes('pavalai')) targetId = 'pavlai';
    else if (lower.includes('ktp') || lower.includes('kristian ṭhalai') || lower.includes('kristian thalai')) {
      targetId = 'ktp';
    }

    if (!targetId) continue;

    // Find the next UL sibling
    let nextEl = h.nextElementSibling;
    while (nextEl && nextEl.tagName.toLowerCase() !== 'ul' && !/^h[1-3]$/i.test(nextEl.tagName)) {
      nextEl = nextEl.nextElementSibling;
    }

    if (!nextEl || nextEl.tagName.toLowerCase() !== 'ul') continue;

    const officeBearers: { name: string; role: string }[] = [];
    const regularMembers: { name: string; role: string }[] = [];
    const representatives: { name: string; role: string }[] = [];

    let currentSection: 'Hruaitute' | 'Members' | 'Aiawh' = 'Members';

    const items = Array.from(nextEl.querySelectorAll(':scope > li'));
    for (const li of items) {
      const liText = (li.textContent || '').replace(/\s+/g, ' ').trim();
      if (!liText) continue;

      const lowerLi = liText.toLowerCase();
      if (lowerLi === 'hruaitute') {
        currentSection = 'Hruaitute';
        continue;
      }
      if (lowerLi === 'members' || lowerLi === 'member') {
        currentSection = 'Members';
        continue;
      }
      if (lowerLi.includes('kohhran committee aiawh') || lowerLi.includes('aiawh')) {
        currentSection = 'Aiawh';
        continue;
      }

      const colonIdx = liText.indexOf(':');
      if (colonIdx > 0 && colonIdx < 35) {
        const role = liText.slice(0, colonIdx).trim();
        const namesStr = liText.slice(colonIdx + 1).trim();
        const names = namesStr
          .split(/,\s*/)
          .map((n) => n.trim())
          .filter(Boolean);

        for (const n of names) {
          if (currentSection === 'Aiawh') {
            representatives.push({ name: n, role: `Kohhran Committee Aiawh (${role})` });
          } else {
            officeBearers.push({ name: n, role });
          }
        }
      } else {
        if (currentSection === 'Aiawh') {
          representatives.push({ name: liText, role: 'Kohhran Committee Aiawh' });
        } else if (currentSection === 'Hruaitute') {
          officeBearers.push({ name: liText, role: 'Office Bearer' });
        } else {
          regularMembers.push({ name: liText, role: 'Member' });
        }
      }
    }

    const allMembers = [...officeBearers, ...regularMembers, ...representatives];
    result[targetId] = {
      title: text,
      officeBearers,
      members: regularMembers,
      representatives,
      allMembers
    };
  }

  return result;
};

/**
 * Fetches all committee members (for retaining phones/photos of ex-officio representatives like Upa PC Lalhmingliana).
 */
export const fetchAllCommitteePeopleForMedia = async (): Promise<
  { name: string; phone?: string; imageUrl?: string }[]
> => {
  if (!db || !db.collection) return [];
  const people: { name: string; phone?: string; imageUrl?: string }[] = [];
  try {
    const snap = await db.collection('committees').get();
    snap.docs.forEach((doc) => {
      const members = (doc.data() as any)?.members || [];
      members.forEach((m: any) => {
        if (m?.name) {
          people.push({
            name: m.name,
            phone: cleanPhoneValue(m.phone),
            imageUrl: m.imageUrl
          });
        }
      });
    });
  } catch (err) {
    console.warn('Could not load committees for media retention:', err);
  }
  return people;
};

/**
 * Finds media for a name, including minor Mizo spelling variations (e.g. "Lalthangpui" vs "Lalthangpuii").
 */
const findFellowshipMediaFuzzy = (
  name: string,
  mediaMap: Map<string, { phone?: string; imageUrl?: string; sourceName: string }>
) => {
  const direct = findExistingMediaForName(name, mediaMap);
  if (direct) return direct;

  const norm = normalizePersonName(name, true);
  if (norm.endsWith('i')) {
    const withoutTrailingI = norm.slice(0, -1);
    const match = mediaMap.get(withoutTrailingI);
    if (match) return match;
  } else {
    const withTrailingI = `${norm}i`;
    const match = mediaMap.get(withTrailingI);
    if (match) return match;
  }

  // Fallback check removing leading honorifics (pu, pi, tv, nl, upa, t upa)
  const stripHonorific = (s: string) =>
    s.replace(/^(t\s+upa|upa|rev|pu|pi|tv|nl)\.?\s+/i, '').trim();
  const baseTarget = stripHonorific(norm);
  for (const [k, val] of mediaMap.entries()) {
    if (stripHonorific(k) === baseTarget) {
      return val;
    }
  }
  return undefined;
};

/**
 * Builds the complete preview plan for archiving and rolling over Fellowships.
 */
export const buildFellowshipRolloverPlans = (params: {
  currentFellowships: FellowshipCurrentState[];
  parsedSections: Record<string, any>;
  archiveYear: string;
  newYear: string;
  extraMediaPeople?: { name: string; phone?: string; imageUrl?: string }[];
}): FellowshipRolloverPlan[] => {
  const { currentFellowships, parsedSections, archiveYear, newYear, extraMediaPeople = [] } = params;

  // Build person media map from all existing fellowship members + committees
  const allExistingPeople: { name: string; phone?: string; imageUrl?: string }[] = [];
  for (const f of currentFellowships) {
    for (const m of f.members) {
      if (m.name) {
        allExistingPeople.push({
          name: m.name,
          phone: m.phone,
          imageUrl: m.imageUrl
        });
      }
    }
  }
  allExistingPeople.push(...extraMediaPeople);

  const mediaMap = buildExistingPersonMediaMap([], allExistingPeople);

  return currentFellowships.map((fellowship) => {
    const parsed = parsedSections[fellowship.id];
    const rawNewList: { name: string; role: string }[] = parsed ? parsed.allMembers : [];

    let retainedPhoneCount = 0;
    let retainedImageCount = 0;
    const nowSeed = Date.now();

    const newMembers: ParsedFellowshipMemberPreview[] = rawNewList.map((item, idx) => {
      const match = findFellowshipMediaFuzzy(item.name, mediaMap);
      const phone = match?.phone;
      const imageUrl = match?.imageUrl;
      if (phone) retainedPhoneCount++;
      if (imageUrl) retainedImageCount++;

      return {
        id: `${fellowship.id}_${nowSeed}_${idx}`,
        name: item.name,
        role: item.role,
        phone,
        imageUrl,
        retainedPhone: Boolean(phone),
        retainedImage: Boolean(imageUrl)
      };
    });

    const archivePayload = buildFellowshipArchivePayload(fellowship, archiveYear);

    return {
      fellowshipId: fellowship.id,
      name: fellowship.name,
      subCategory: fellowship.subCategory,
      selected: Boolean(parsed || fellowship.members.length > 0),
      archiveYear,
      newYear,
      archiveDocId: archivePayload.docId,
      currentMembersCount: fellowship.members.length,
      currentImages: fellowship.images || [],
      archiveDescription: archivePayload.entry.description,
      newMembers,
      retainedPhoneCount,
      retainedImageCount,
      matchedAnnouncementSection: parsed?.title
    };
  });
};

/**
 * Checks whether Kohhran Hmeichhia's active list is still showing the 2026 roster instead of 2027.
 */
export const isKohhranHmeichhiaStillOn2026 = (members: CommitteeMember[]): boolean => {
  if (!members || members.length === 0) return false;
  const chair = members.find((m) => (m.role || '').toLowerCase() === 'chairman');
  const sec = members.find((m) => (m.role || '').toLowerCase().includes('sec'));
  return Boolean(
    chair &&
      normalizePersonName(chair.name) === 'pi r ramengzuali' &&
      sec &&
      normalizePersonName(sec.name) === 'pi r lalromawii'
  );
};

/**
 * Directly archives the existing 2026 roster (into yearlyData.2026 & archives/kh-2026) and updates
 * ministries/kpvm (or pavlai) to the 2027 roster from announcement PqOeCM5h9c3uTesMYklR,
 * retaining matching phone numbers and profile photos from both the fellowship and committees.
 */
export const applyMinistry2027RolloverFromAnnouncement = async (params: {
  ministryId: 'kpvm' | 'pavlai';
  currentMembers: CommitteeMember[];
  currentImages: CommitteeImage[];
  announcementId?: string;
}): Promise<{ members: CommitteeMember[]; leader: string; retainedCount: number }> => {
  const {
    ministryId,
    currentMembers,
    currentImages,
    announcementId = 'PqOeCM5h9c3uTesMYklR'
  } = params;

  if (!db || !db.collection) {
    throw new Error('Database is not available.');
  }

  const fetched = await fetchAnnouncementContent(announcementId);
  const parsedSections = parseFellowshipAnnouncementSections(fetched.content);
  const section = parsedSections[ministryId];
  if (!section || !section.allMembers || section.allMembers.length === 0) {
    throw new Error(`Could not find ${ministryId === 'kpvm' ? 'Kohhran Hmeichhia' : 'Kohhran Pavalai Pawl'} section in the 2027 announcement.`);
  }

  const extraCommitteePeople = await fetchAllCommitteePeopleForMedia();
  const existingPeople = [
    ...currentMembers.map((m) => ({
      name: m.name,
      phone: m.phone,
      imageUrl: m.imageUrl
    })),
    ...extraCommitteePeople
  ];

  const mediaMap = buildExistingPersonMediaMap([], existingPeople);
  const nowSeed = Date.now();
  let retainedCount = 0;

  const updatedMembers: CommitteeMember[] = section.allMembers.map((item, idx) => {
    const match = findFellowshipMediaFuzzy(item.name, mediaMap);
    const phone = match?.phone || '';
    const imageUrl = match?.imageUrl || '';
    if (phone || imageUrl) retainedCount++;
    return {
      id: `${ministryId}_2027_${nowSeed}_${idx}`,
      name: item.name,
      role: item.role,
      phone,
      imageUrl
    };
  });

  const chairMember =
    updatedMembers.find((m) => /chairman|leader/i.test(m.role))?.name || '';

  const batch = db.batch();

  // Preserve 2026 archive entry (merge so existing archived photo/details are kept safely)
  const subCategory =
    ministryId === 'kpvm' ? 'KOHHRAN HMEICHHIA' : 'KOHHRAN PAVALAI PAWL';
  const name =
    ministryId === 'kpvm' ? 'Kohhran Hmeichhia' : 'Kohhran Pavalai Pawl';
  const { docId, entry } = buildFellowshipArchivePayload(
    {
      id: ministryId,
      name,
      subCategory,
      currentYear: '2026',
      members: currentMembers,
      images: currentImages
    },
    '2026'
  );
  const archiveRef = db.collection('archives').doc(docId);
  batch.set(archiveRef, entry, { merge: true });

  // Update ministry doc with 2026 preserved in yearlyData.2026 and 2027 active
  const ministryRef = db.collection('ministries').doc(ministryId);
  const updatePayload: Record<string, any> = {
    members: updatedMembers,
    [`yearlyData.2026.members`]: currentMembers,
    [`yearlyData.2026.leadersImages`]: currentImages,
    [`yearlyData.2027.members`]: updatedMembers
  };
  if (chairMember) {
    updatePayload.leader = chairMember;
  }

  batch.update(ministryRef, updatePayload);
  await batch.commit();

  return {
    members: updatedMembers,
    leader: chairMember,
    retainedCount
  };
};
