import fs from "fs";
import path from "path";

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 3500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const FIREBASE_API_KEY = "AIzaSyCby5_5xWpMRPFrzIcDexEkMaxZU6ZYZvo";
const FIREBASE_PROJECT_ID = "bethelpci";
const DEFAULT_CHURCH_LOGO = "https://www.cpibethel.com/pci-logo.jpg";
const PRODUCTION_WEB_DOMAIN = "https://www.cpibethel.com";
const DEFAULT_SITE_TITLE = "Champhai Bethel Kohhran";
const DEFAULT_SITE_DESC =
  "Champhai Bethel Presbyterian Kohhran official website ; inkhawm hunbi, rawngbawlna, record vawnthatna leh kohhran hmalakna hrang hrangte tarlanna.";
const FIRESTORE_DATABASES = ["(default)", "ai-studio-78c67a42-f37a-48bc-bd21-f0cec8d26023"];

export interface ShareMetaResult {
  title: string;
  description: string;
  imageUrl: string;
  url: string;
  ogType: "website" | "article";
}

function cleanHtmlToText(htmlOrText?: string): string {
  if (!htmlOrText) return "";
  return htmlOrText
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/p>|<\/div>|<br\s*\/?>|<\/h[1-6]>|<\/li>|<\/tr>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateText(text: string, maxLen = 220): string {
  const clean = cleanHtmlToText(text);
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 60 ? slice.slice(0, lastSpace) : slice) + "...";
}

function extractAtLeastTwoSentences(contentOrText?: string, minSentences = 2): string {
  const text = cleanHtmlToText(contentOrText);
  if (!text) return "";
  const protectedText = text
    .replace(/\b(Rev|Dr|Prof|Upa|Pu|Pi|Tv|Nl|Ch|vs|v|eg|i\.e|etc)\./gi, "$1§DOT§")
    .replace(/(\d+)\.(\d+)/g, "$1§DOT§$2");
  const parts = protectedText.split(/(?<=[.!?])(?=['"]?\s+|$)/);
  if (!parts || !Array.isArray(parts)) return truncateText(text);
  const sentences = parts
    .map((s) => (s ? s.replace(/§DOT§/g, ".").trim() : ""))
    .filter((s) => s && s.length > 0);
  if (sentences.length >= minSentences) {
    let combined = sentences.slice(0, minSentences).join(" ");
    if (combined.length < 70 && sentences.length > minSentences) {
      combined = sentences.slice(0, minSentences + 1).join(" ");
    }
    return combined.length > 300 ? truncateText(combined, 280) : combined;
  }
  if (sentences.length > 0) {
    const joined = sentences.join(" ");
    return joined.length > 300 ? truncateText(joined, 280) : joined;
  }
  return truncateText(text, 220);
}

function sanitizeImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return null;
  if (trimmed.includes("ui-avatars.com")) return null;

  // Convert Google Drive file sharing links to direct image links
  if (trimmed.includes("drive.google.com") || trimmed.includes("docs.google.com")) {
    const driveMatch = trimmed.match(/\/(?:d|open\?id)=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
      return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
  }

  if (trimmed.startsWith("/")) {
    return `${PRODUCTION_WEB_DOMAIN}${trimmed}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function getYouTubeId(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2] && match[2].length === 11 ? match[2] : null;
}

function getYouTubeThumbnail(url?: string | null): string | null {
  const id = getYouTubeId(url);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

function extractImageFromDoc(data?: any): string | null {
  if (!data) return null;

  const directCandidates = [
    data.imageUrl,
    data.image,
    data.logoUrl,
    data.groupPhotoUrl,
    data.thumbnailUrl,
    data.url,
  ];
  for (const c of directCandidates) {
    const s = sanitizeImageUrl(c);
    if (s) return s;
  }

  const arrayCandidates = [data.imageUrls, data.images, data.leadersImages];
  for (const arr of arrayCandidates) {
    if (Array.isArray(arr)) {
      for (const entry of arr) {
        const candidate = typeof entry === "string" ? entry : entry?.url || entry?.imageUrl;
        const s = sanitizeImageUrl(candidate);
        if (s) return s;
      }
    }
  }

  for (const htmlField of [data.content, data.text, data.description, data.bio]) {
    if (typeof htmlField === "string") {
      const matchHtml = htmlField.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (matchHtml && matchHtml[1]) {
        const s = sanitizeImageUrl(matchHtml[1]);
        if (s) return s;
      }
      const matchMd = htmlField.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i);
      if (matchMd && matchMd[1]) {
        const s = sanitizeImageUrl(matchMd[1]);
        if (s) return s;
      }
    }
  }

  const videoCandidates = [
    data.videoUrl,
    ...(Array.isArray(data.videoUrls) ? data.videoUrls : []),
  ];
  for (const v of videoCandidates) {
    const ytThumb = getYouTubeThumbnail(v);
    if (ytThumb) return ytThumb;
  }

  return null;
}

function parseFirestoreValue(v: any): any {
  if (!v || typeof v !== "object") return v;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return Number(v.doubleValue);
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.nullValue !== undefined) return null;
  if (v.timestampValue !== undefined) return v.timestampValue;
  if (v.arrayValue !== undefined) {
    return (v.arrayValue.values || []).map((item: any) => parseFirestoreValue(item));
  }
  if (v.mapValue !== undefined) {
    return parseFirestoreFields(v.mapValue.fields);
  }
  return v;
}

function parseFirestoreFields(fields: any): any {
  if (!fields) return {};
  const result: any = {};
  for (const [key, val] of Object.entries(fields)) {
    result[key] = parseFirestoreValue(val);
  }
  return result;
}

function docIdFromName(name?: string): string {
  if (!name) return "";
  const parts = name.split("/");
  return parts[parts.length - 1] || "";
}

async function fetchFirestoreDocument(collectionPath: string, id: string): Promise<any | null> {
  if (!id) return null;
  for (const dbId of FIRESTORE_DATABASES) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${dbId}/documents/${collectionPath}/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`;
      const response = await fetchWithTimeout(url, {}, 2500);
      if (response.ok) {
        const json = await response.json();
        if (json && json.fields) {
          return { id: docIdFromName(json.name) || id, ...parseFirestoreFields(json.fields) };
        }
        return null;
      }
      if (response.status === 404 && dbId === "(default)") {
        // Document might only exist in secondary DB or not exist at all; check fallback only if needed
        continue;
      }
    } catch (err) {
      console.error(`Error querying firestore document ${collectionPath}/${id} (${dbId}):`, err);
    }
  }
  return null;
}

async function listFirestoreCollection(collectionPath: string, pageSize = 50): Promise<any[]> {
  for (const dbId of FIRESTORE_DATABASES) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${dbId}/documents/${collectionPath}?pageSize=${pageSize}&key=${FIREBASE_API_KEY}`;
      const response = await fetchWithTimeout(url, {}, 2500);
      if (response.ok) {
        const json = await response.json();
        const docs = (json.documents || [])
          .filter((d: any) => d && d.fields)
          .map((d: any) => ({ id: docIdFromName(d.name), ...parseFirestoreFields(d.fields) }));
        if (docs.length > 0 || dbId === "(default)") return docs;
      }
    } catch (err) {
      console.error(`Error listing collection ${collectionPath} (${dbId}):`, err);
    }
  }
  return [];
}

async function queryFirestoreWhere(
  collectionId: string,
  filters: Array<{ field: string; value: string | null }>,
  limit = 100
): Promise<any[]> {
  const fieldFilters = filters.map((f) => {
    if (f.value === null) {
      return {
        unaryFilter: {
          field: { fieldPath: f.field },
          op: "IS_NULL",
        },
      };
    }
    return {
      fieldFilter: {
        field: { fieldPath: f.field },
        op: "EQUAL",
        value: { stringValue: f.value },
      },
    };
  });

  const where =
    fieldFilters.length === 1
      ? fieldFilters[0]
      : {
          compositeFilter: {
            op: "AND",
            filters: fieldFilters,
          },
        };

  const body = JSON.stringify({
    structuredQuery: {
      from: [{ collectionId }],
      where,
      limit,
    },
  });

  for (const dbId of FIRESTORE_DATABASES) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${dbId}/documents:runQuery?key=${FIREBASE_API_KEY}`;
      const response = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        },
        2500
      );
      if (response.ok) {
        const rows = await response.json();
        if (Array.isArray(rows)) {
          const docs = rows
            .filter((r: any) => r.document && r.document.fields)
            .map((r: any) => ({
              id: docIdFromName(r.document.name),
              ...parseFirestoreFields(r.document.fields),
            }));
          if (docs.length > 0 || dbId === "(default)") return docs;
        }
      }
    } catch (err) {
      console.error(`Error querying ${collectionId} (${dbId}):`, err);
    }
  }
  return [];
}

function sortGalleryItems(items: any[]): any[] {
  return [...items].sort((a, b) => {
    const orderA = a.order !== undefined && a.order !== null ? Number(a.order) : 999999;
    const orderB = b.order !== undefined && b.order !== null ? Number(b.order) : 999999;
    if (orderA !== orderB) return orderA - orderB;
    return String(b.date || "").localeCompare(String(a.date || ""));
  });
}

function sortFoldersByDate(folders: any[]): any[] {
  return [...folders].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

function pickFirstGalleryImage(items: any[]): string | null {
  for (const item of sortGalleryItems(items)) {
    const img = sanitizeImageUrl(item.imageUrl) || getYouTubeThumbnail(item.videoUrl);
    if (img) return img;
  }
  return null;
}

const GALLERY_CATEGORY_MAP: Record<string, string> = {
  committees: "Committees",
  "kohhran-chetna": "Kohhran Chetna",
  "kohhran-hunpui": "Kohhran Hunpui",
  inkhawmpui: "Inkhawmpui",
  videos: "Videos",
};

async function resolveGalleryFolderItemsRecursive(folderId: string, depth = 0): Promise<{ items: any[]; subfolders: any[] }> {
  const [directItems, subfolders] = await Promise.all([
    queryFirestoreWhere("gallery", [{ field: "folderId", value: folderId }], 60),
    queryFirestoreWhere("gallery_folders", [{ field: "parentId", value: folderId }], 30),
  ]);
  if (directItems.length > 0 || depth >= 2 || subfolders.length === 0) {
    return { items: directItems, subfolders };
  }
  const sortedSubs = sortFoldersByDate(subfolders);
  for (const sub of sortedSubs.slice(0, 5)) {
    const nested = await resolveGalleryFolderItemsRecursive(sub.id, depth + 1);
    if (nested.items.length > 0) {
      return { items: nested.items, subfolders };
    }
  }
  return { items: directItems, subfolders };
}

async function resolveGalleryRoute(
  segments: string[],
  targetUrl: string,
  ktpMode = false
): Promise<ShareMetaResult> {
  if (ktpMode) {
    const folderId = segments[2];
    const categoryName = "Kristian Ṭhalai Pawl (KTP)";

    if (folderId) {
      const [folder, tree] = await Promise.all([
        fetchFirestoreDocument("gallery_folders", folderId),
        resolveGalleryFolderItemsRecursive(folderId),
      ]);
      const sortedItems = sortGalleryItems(tree.items);
      const image = pickFirstGalleryImage(sortedItems) || DEFAULT_CHURCH_LOGO;
      const folderTitle = folder?.name || "KTP Picture Gallery";
      const descParts: string[] = [];
      if (folder?.description) descParts.push(cleanHtmlToText(folder.description));
      if (folder?.date) descParts.push(`Date: ${folder.date}`);
      const itemTitles = sortedItems
        .map((i) => i.title)
        .filter(Boolean)
        .slice(0, 5);
      if (sortedItems.length > 0) {
        descParts.push(
          `${sortedItems.length} media item${sortedItems.length === 1 ? "" : "s"}${itemTitles.length ? ` (${itemTitles.join(", ")})` : ""}`
        );
      } else if (tree.subfolders.length > 0) {
        const subNames = sortFoldersByDate(tree.subfolders).map((f) => f.name).filter(Boolean).slice(0, 5);
        descParts.push(`Albums: ${subNames.join(", ")}`);
      } else {
        descParts.push(`${folderTitle} — Kristian Ṭhalai Pawl (KTP) Picture Gallery.`);
      }

      return {
        title: `${folderTitle} · KTP Gallery - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(descParts.join(" · "), 240),
        imageUrl: image,
        url: targetUrl,
        ogType: "article",
      };
    }

    const [folders, items] = await Promise.all([
      queryFirestoreWhere("gallery_folders", [{ field: "category", value: categoryName }], 40),
      queryFirestoreWhere("gallery", [{ field: "category", value: categoryName }], 60),
    ]);
    const sortedFolders = sortFoldersByDate(folders);
    const image = pickFirstGalleryImage(items) || DEFAULT_CHURCH_LOGO;
    const folderNames = sortedFolders.map((f) => f.name).filter(Boolean).slice(0, 6);
    const desc = folderNames.length
      ? `Kristian Ṭhalai Pawl (KTP) Picture Gallery albums: ${folderNames.join(", ")}.`
      : "Kristian Ṭhalai Pawl (KTP) thlalak leh video dahkhawmna — Champhai Bethel Kohhran.";

    return {
      title: `KTP Picture Gallery - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(desc, 240),
      imageUrl: image,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Standard /gallery/:categoryPath?/:folderId?
  const categorySlug = segments[1];
  const folderId = segments[2];
  const categoryName = categorySlug ? GALLERY_CATEGORY_MAP[categorySlug] || categorySlug : undefined;

  if (folderId) {
    const [folder, tree] = await Promise.all([
      fetchFirestoreDocument("gallery_folders", folderId),
      resolveGalleryFolderItemsRecursive(folderId),
    ]);
    const sortedItems = sortGalleryItems(tree.items);
    const image = pickFirstGalleryImage(sortedItems) || DEFAULT_CHURCH_LOGO;
    const folderTitle = folder?.name || categoryName || "Gallery Album";
    const resolvedCategory = folder?.category || categoryName;
    const descParts: string[] = [];
    if (folder?.description) descParts.push(cleanHtmlToText(folder.description));
    if (folder?.date) descParts.push(`Date: ${folder.date}`);
    if (resolvedCategory) descParts.push(resolvedCategory);
    const itemTitles = sortedItems
      .map((i) => i.title)
      .filter(Boolean)
      .slice(0, 5);
    if (sortedItems.length > 0) {
      descParts.push(
        `${sortedItems.length} photo/video${sortedItems.length === 1 ? "" : "s"}${itemTitles.length ? `: ${itemTitles.join(", ")}` : ""}`
      );
    } else if (tree.subfolders.length > 0) {
      const subNames = sortFoldersByDate(tree.subfolders).map((f) => f.name).filter(Boolean).slice(0, 5);
      descParts.push(`${tree.subfolders.length} albums: ${subNames.join(", ")}`);
    }

    return {
      title: `${folderTitle} - ${DEFAULT_SITE_TITLE}`,
      description:
        truncateText(descParts.join(" · "), 240) ||
        `${folderTitle} photos and videos from ${DEFAULT_SITE_TITLE}.`,
      imageUrl: image,
      url: targetUrl,
      ogType: "article",
    };
  }

  if (categoryName) {
    const [folders, items] = await Promise.all([
      queryFirestoreWhere("gallery_folders", [{ field: "category", value: categoryName }], 40),
      queryFirestoreWhere("gallery", [{ field: "category", value: categoryName }], 60),
    ]);
    const sortedFolders = sortFoldersByDate(folders);
    const image = pickFirstGalleryImage(items) || DEFAULT_CHURCH_LOGO;
    const folderNames = sortedFolders.map((f) => f.name).filter(Boolean).slice(0, 6);
    const desc = folderNames.length
      ? `${categoryName} Gallery (${sortedFolders.length} albums, ${items.length} items): ${folderNames.join(", ")}.`
      : `${categoryName} thlalak leh video dahkhawmna — ${DEFAULT_SITE_TITLE}.`;

    return {
      title: `${categoryName} · Gallery - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(desc, 240),
      imageUrl: image,
      url: targetUrl,
      ogType: "website",
    };
  }

  // /gallery root
  const [recentItems, recentFolders] = await Promise.all([
    listFirestoreCollection("gallery", 30),
    listFirestoreCollection("gallery_folders", 20),
  ]);
  const image = pickFirstGalleryImage(recentItems) || DEFAULT_CHURCH_LOGO;
  const albumNames = sortFoldersByDate(recentFolders).map((f) => f.name).filter(Boolean).slice(0, 5);
  const desc = albumNames.length
    ? `Kohhran thlalak leh video dahkhawmna (Committees, Kohhran Chetna, Kohhran Hunpui, Inkhawmpui, Videos): ${albumNames.join(", ")}.`
    : `Kohhran thlalak leh video dahkhawmna — ${DEFAULT_SITE_TITLE}.`;

  return {
    title: `Kohhran Gallery - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(desc, 240),
    imageUrl: image,
    url: targetUrl,
    ogType: "website",
  };
}

async function resolveAnnouncementMeta(id: string | undefined, targetUrl: string): Promise<ShareMetaResult> {
  if (id) {
    const doc = await fetchFirestoreDocument("announcements", id);
    if (doc) {
      const image = extractImageFromDoc(doc) || DEFAULT_CHURCH_LOGO;
      const excerpt =
        extractAtLeastTwoSentences(doc.content || doc.text) ||
        `${doc.category ? `${doc.category} · ` : ""}${doc.date ? `${doc.date} · ` : ""}${doc.title || ""}`;
      return {
        title: `${doc.title || "Announcement"} - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(excerpt, 240) || "Kohhran Hriattirna & Thupuan.",
        imageUrl: image,
        url: targetUrl,
        ogType: "article",
      };
    }
  }

  const docs = await listFirestoreCollection("announcements", 15);
  docs.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  let image: string | null = null;
  for (const d of docs) {
    image = extractImageFromDoc(d);
    if (image) break;
  }
  const latest = docs[0];
  const titles = docs.slice(0, 3).map((d) => d.title).filter(Boolean);
  const desc = latest
    ? `${titles.join(" · ")}${latest.content ? ` — ${extractAtLeastTwoSentences(latest.content)}` : ""}`
    : "Champhai Bethel Kohhran Hriattirna leh Thupuan thar ber te.";

  return {
    title: `Announcements & Hriattirna - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(desc, 240),
    imageUrl: image || DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

async function resolveArticleMeta(id: string | undefined, targetUrl: string): Promise<ShareMetaResult> {
  if (id) {
    const doc = await fetchFirestoreDocument("articles", id);
    if (doc) {
      const image = extractImageFromDoc(doc) || DEFAULT_CHURCH_LOGO;
      const excerpt =
        extractAtLeastTwoSentences(doc.content || doc.text) ||
        `${doc.author ? `By ${doc.author} · ` : ""}${doc.category || ""} ${doc.date || ""}`.trim();
      return {
        title: `${doc.title || "Article"} - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(excerpt, 240) || "Champhai Bethel Kohhran Article.",
        imageUrl: image,
        url: targetUrl,
        ogType: "article",
      };
    }
  }

  const docs = await listFirestoreCollection("articles", 15);
  docs.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  let image: string | null = null;
  for (const d of docs) {
    image = extractImageFromDoc(d);
    if (image) break;
  }
  const titles = docs.slice(0, 3).map((d) => (d.author ? `${d.title} (${d.author})` : d.title)).filter(Boolean);
  const desc = titles.length
    ? `Articles & Sermons: ${titles.join(" · ")}.`
    : "Champhai Bethel Kohhran thusawi leh thuziak dahkhawmna.";

  return {
    title: `Articles & Sermons - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(desc, 240),
    imageUrl: image || DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

async function resolveCommitteeMeta(id: string | undefined, targetUrl: string): Promise<ShareMetaResult> {
  if (id) {
    const [doc, directImages, galleryCommitteesFolders] = await Promise.all([
      fetchFirestoreDocument("committees", id),
      listFirestoreCollection(`committees/${encodeURIComponent(id)}/committeeImages`, 10),
      queryFirestoreWhere("gallery_folders", [{ field: "category", value: "Committees" }], 30),
    ]);

    if (doc) {
      let image: string | null = null;
      for (const imgDoc of directImages) {
        image = extractImageFromDoc(imgDoc);
        if (image) break;
      }
      if (!image && doc.name) {
        const matchedFolder = galleryCommitteesFolders.find(
          (f) => String(f.name || "").toLowerCase() === String(doc.name).toLowerCase()
        );
        if (matchedFolder) {
          const linkedItems = await queryFirestoreWhere("gallery", [{ field: "folderId", value: matchedFolder.id }], 20);
          image = pickFirstGalleryImage(linkedItems);
        }
      }
      if (!image) {
        image = extractImageFromDoc(doc);
      }

      const members: any[] = Array.isArray(doc.members) ? doc.members : [];
      const keyLeaders = members
        .slice(0, 3)
        .map((m) => (m?.role ? `${m.role}: ${m.name}` : m?.name))
        .filter(Boolean);
      const descParts: string[] = [];
      if (doc.description) descParts.push(cleanHtmlToText(doc.description));
      if (keyLeaders.length > 0) descParts.push(keyLeaders.join(", "));
      if (members.length > 0) descParts.push(`Total members: ${members.length}`);

      return {
        title: `${doc.name} - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(descParts.join(" · "), 240) || `${doc.name} — ${DEFAULT_SITE_TITLE}.`,
        imageUrl: image || DEFAULT_CHURCH_LOGO,
        url: targetUrl,
        ogType: "website",
      };
    }
  }

  const committees = await listFirestoreCollection("committees", 30);
  committees.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  let image: string | null = null;
  for (const c of committees) {
    image = extractImageFromDoc(c);
    if (image) break;
  }
  if (!image) {
    const galleryImgs = await queryFirestoreWhere("gallery", [{ field: "category", value: "Committees" }], 10);
    image = pickFirstGalleryImage(galleryImgs);
  }
  const names = committees.map((c) => c.name).filter(Boolean).slice(0, 8);
  const desc = names.length
    ? `Kohhran Committee hrang hrangte: ${names.join(", ")}.`
    : `Kohhran Committee hrang hrangte — ${DEFAULT_SITE_TITLE}.`;

  return {
    title: `Kohhran Committees - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(desc, 240),
    imageUrl: image || DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

async function resolveMissionariesMeta(id: string | null, targetUrl: string): Promise<ShareMetaResult> {
  if (id) {
    const doc = await fetchFirestoreDocument("missionaries", id);
    if (doc) {
      const image = extractImageFromDoc(doc) || DEFAULT_CHURCH_LOGO;
      const parts = [doc.qualification, doc.field, doc.period, cleanHtmlToText(doc.bio)].filter(Boolean);
      return {
        title: `${doc.name} · Missionary - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(parts.join(" · "), 240) || `Missionary supported by ${DEFAULT_SITE_TITLE}.`,
        imageUrl: image,
        url: targetUrl,
        ogType: "article",
      };
    }
  }

  const list = await listFirestoreCollection("missionaries", 30);
  let image: string | null = null;
  for (const m of list) {
    image = extractImageFromDoc(m);
    if (image) break;
  }
  const names = list.map((m) => (m.field ? `${m.name} (${m.field})` : m.name)).filter(Boolean).slice(0, 5);
  const desc = names.length
    ? `Champhai Bethel Kohhran Missionary chawm te (${list.length}): ${names.join(", ")}.`
    : `Champhai Bethel Kohhran Missionary chawm te chanchin.`;

  return {
    title: `Missionaries - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(desc, 240),
    imageUrl: image || DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

async function resolveMinistryMeta(
  ministryId: string,
  segments: string[],
  targetUrl: string
): Promise<ShareMetaResult> {
  const section = segments[1] || "";

  // Special KTP subroutes
  if (ministryId === "ktp" && section === "gallery") {
    return resolveGalleryRoute(segments, targetUrl, true);
  }
  if (ministryId === "ktp" && section === "productions") {
    const folderId = segments[2];
    if (folderId) {
      const [folder, items] = await Promise.all([
        fetchFirestoreDocument("production_folders", folderId),
        queryFirestoreWhere("productions", [{ field: "folderId", value: folderId }], 30),
      ]);
      const sorted = sortGalleryItems(items);
      const image = pickFirstGalleryImage(sorted) || DEFAULT_CHURCH_LOGO;
      const folderName = folder?.name || "KTP Productions";
      const titles = sorted.map((i) => i.title).filter(Boolean).slice(0, 4);
      const desc = titles.length
        ? `${folderName}${folder?.date ? ` (${folder.date})` : ""}: ${titles.join(", ")}.`
        : `${folderName} — KTP Productions, ${DEFAULT_SITE_TITLE}.`;
      return {
        title: `${folderName} · KTP Productions - ${DEFAULT_SITE_TITLE}`,
        description: truncateText(desc, 240),
        imageUrl: image,
        url: targetUrl,
        ogType: "article",
      };
    }
    const [folders, items] = await Promise.all([
      listFirestoreCollection("production_folders", 20),
      listFirestoreCollection("productions", 25),
    ]);
    const image = pickFirstGalleryImage(items) || DEFAULT_CHURCH_LOGO;
    const names = folders.map((f) => f.name).filter(Boolean).slice(0, 5);
    return {
      title: `KTP Productions - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(
        names.length ? `KTP Productions: ${names.join(", ")}.` : "Kristian Ṭhalai Pawl Productions — Champhai Bethel Kohhran.",
        240
      ),
      imageUrl: image,
      url: targetUrl,
      ogType: "website",
    };
  }

  const ministry = await fetchFirestoreDocument("ministries", ministryId);
  let image = extractImageFromDoc(ministry);

  if (ministryId === "ktp" && (!image || section === "leaders" || section === "whoswho")) {
    const ktpLeaders = await fetchFirestoreDocument("ktpLeaders", "2026");
    const leaderImg = extractImageFromDoc(ktpLeaders);
    if (leaderImg) image = leaderImg;
  }

  const ministryName =
    ministry?.name ||
    (ministryId === "ktp" ? "Kristian Ṭhalai Pawl (KTP)" : ministryId === "kpvm" ? "Kohhran Hmeichhia" : "Kohhran Pavalai Pawl (KPP)");

  const sectionLabelMap: Record<string, string> = {
    leaders: "Hruaitute",
    "sub-committees": "Sub-Committees",
    "project-budget": "Project & Budget",
    members: "Member List",
    history: "Our History",
    reports: "Reports",
    whoswho: "Who's Who",
    gallery: "Picture Gallery",
  };
  const sectionLabel = sectionLabelMap[section] || "";

  let extraDesc = "";
  if (ministryId === "ktp" && section === "history") {
    const hist = await fetchFirestoreDocument("ktpContent", "history");
    if (hist?.text) extraDesc = extractAtLeastTwoSentences(hist.text);
  }

  const parts = [
    extraDesc || cleanHtmlToText(ministry?.description),
    ministry?.leader,
    ministry?.schedule,
  ].filter(Boolean);

  return {
    title: `${sectionLabel ? `${sectionLabel} · ` : ""}${ministryName} - ${DEFAULT_SITE_TITLE}`,
    description: truncateText(parts.join(" · "), 240) || `${ministryName} — ${DEFAULT_SITE_TITLE}.`,
    imageUrl: image || DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

function toWhatsAppSafeImageUrl(rawImageUrl?: string | null): string {
  const normalized = sanitizeImageUrl(rawImageUrl) || DEFAULT_CHURCH_LOGO;
  if (
    normalized === DEFAULT_CHURCH_LOGO ||
    normalized.startsWith(`${PRODUCTION_WEB_DOMAIN}/api/og-image`)
  ) {
    return normalized;
  }
  const encoded = Buffer.from(normalized, "utf8").toString("base64url");
  return `${PRODUCTION_WEB_DOMAIN}/api/og-image?u=${encoded}`;
}

async function resolveShareMetaInternal(rawPathAndQuery: string): Promise<ShareMetaResult> {
  const parsed = new URL(rawPathAndQuery.startsWith("http") ? rawPathAndQuery : `${PRODUCTION_WEB_DOMAIN}${rawPathAndQuery.startsWith("/") ? "" : "/"}${rawPathAndQuery}`);
  const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  const segments = pathname.split("/").filter(Boolean);
  const searchParams = parsed.searchParams;

  // Strip internal rewrite params when forming canonical target URL
  const cleanSearch = new URLSearchParams(searchParams.toString());
  cleanSearch.delete("path");
  cleanSearch.delete("bot");
  cleanSearch.delete("articleId");
  const cleanQs = cleanSearch.toString();
  const targetUrl = `${PRODUCTION_WEB_DOMAIN}${pathname}${cleanQs ? `?${cleanQs}` : ""}`;

  const rootSegment = segments[0] || "";

  // Home page
  if (segments.length === 0) {
    return {
      title: DEFAULT_SITE_TITLE,
      description: DEFAULT_SITE_DESC,
      imageUrl: DEFAULT_CHURCH_LOGO,
      url: `${PRODUCTION_WEB_DOMAIN}/`,
      ogType: "website",
    };
  }

  // Announcements
  if (rootSegment === "announcements") {
    return resolveAnnouncementMeta(segments[1] || searchParams.get("id") || undefined, targetUrl);
  }

  // Articles
  if (rootSegment === "articles") {
    return resolveArticleMeta(segments[1] || searchParams.get("id") || searchParams.get("articleId") || undefined, targetUrl);
  }

  // Gallery
  if (rootSegment === "gallery") {
    return resolveGalleryRoute(segments, targetUrl, false);
  }

  // Committees
  if (rootSegment === "committees") {
    return resolveCommitteeMeta(segments[1], targetUrl);
  }

  // Ministries (KTP, KPP, Kohhran Hmeichhia, generic Fellowship)
  if (rootSegment === "ktp") {
    return resolveMinistryMeta("ktp", segments, targetUrl);
  }
  if (rootSegment === "kpp") {
    return resolveMinistryMeta("pavlai", segments, targetUrl);
  }
  if (rootSegment === "kohhran-hmeichhia") {
    return resolveMinistryMeta("kpvm", segments, targetUrl);
  }
  if (rootSegment === "fellowship" && segments[1]) {
    return resolveMinistryMeta(segments[1], segments.slice(1), targetUrl);
  }

  // Missionaries
  if (rootSegment === "missionaries") {
    return resolveMissionariesMeta(searchParams.get("id"), targetUrl);
  }

  // About
  if (rootSegment === "about") {
    const [about, pastors, proPastors, elders] = await Promise.all([
      fetchFirestoreDocument("settings", "aboutPage"),
      listFirestoreCollection("pastors", 10),
      listFirestoreCollection("proPastors", 10),
      listFirestoreCollection("elders", 15),
    ]);
    const allStaff = [...pastors, ...proPastors, ...elders].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    let image: string | null = null;
    for (const s of allStaff) {
      image = extractImageFromDoc(s);
      if (image) break;
    }
    const pageTitle = about?.mizo_title || about?.en_title || "Kan Kohhran Chanchin";
    const bodyText =
      extractAtLeastTwoSentences(about?.mizo_historyText || about?.en_historyText) ||
      about?.mizo_subtitle ||
      about?.en_subtitle ||
      "Champhai Bethel Presbyterian Kohhran chanchin, thil tum leh hruaitute.";

    return {
      title: `${pageTitle} - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(bodyText, 240),
      imageUrl: image || DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Upa Bial
  if (rootSegment === "upa-bial") {
    const bials = await listFirestoreCollection("upaBials", 20);
    bials.sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
    let image: string | null = null;
    for (const b of bials) {
      image = extractImageFromDoc(b);
      if (image) break;
    }
    const leaders = bials.slice(0, 5).map((b) => `Bial ${b.number}: ${b.leader}`).filter(Boolean);
    const desc = leaders.length
      ? `Upa Bial (${bials.length}): ${leaders.join(", ")}.`
      : `Champhai Bethel Kohhran Upa Bial leh bial viltu Upa te.`;
    return {
      title: `Upa Bial - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(desc, 240),
      imageUrl: image || DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Sunday School
  if (rootSegment === "sundayschool") {
    const deptId = segments[1];
    if (deptId && deptId !== "dashboard") {
      const dept = await fetchFirestoreDocument("sundaySchoolDepartments", deptId);
      if (dept) {
        const image = extractImageFromDoc(dept) || DEFAULT_CHURCH_LOGO;
        const parts = [
          dept.ageGroup,
          dept.leader ? `Leader: ${dept.leader}` : "",
          dept.lessonName ? `Zirlai: ${dept.lessonName}` : "",
          cleanHtmlToText(dept.description),
        ].filter(Boolean);
        return {
          title: `${dept.name || deptId} · Sunday School - ${DEFAULT_SITE_TITLE}`,
          description: truncateText(parts.join(" · "), 240) || "Sunday School Department — Champhai Bethel Kohhran.",
          imageUrl: image,
          url: targetUrl,
          ogType: "website",
        };
      }
    }
    const depts = await listFirestoreCollection("sundaySchoolDepartments", 15);
    let image: string | null = null;
    for (const d of depts) {
      image = extractImageFromDoc(d);
      if (image) break;
    }
    return {
      title: `Sunday School - ${DEFAULT_SITE_TITLE}`,
      description: "Champhai Bethel Kohhran Sunday School Department hrang hrangte, zirtirtute leh zirlai programme.",
      imageUrl: image || DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Events & Calendar
  if (rootSegment === "events" || rootSegment === "calendar" || rootSegment === "inkhawm-chanvo") {
    const duty = await fetchFirestoreDocument("weeklyDuties", "current");
    const dutyParts: string[] = [];
    if (duty?.weekRange) dutyParts.push(`Kar hun: ${duty.weekRange}`);
    if (duty?.zaiHruaitu) dutyParts.push(`Zai Hruaitu: ${duty.zaiHruaitu}`);
    if (duty?.pianoTumtu) dutyParts.push(`Piano: ${duty.pianoTumtu}`);
    if (duty?.hlaHriltu) dutyParts.push(`Hla Hriltu: ${duty.hlaHriltu}`);
    const pageTitle =
      rootSegment === "calendar"
        ? "Kohhran Calendar"
        : rootSegment === "inkhawm-chanvo"
          ? "Inkhawm Chanvo"
          : "Inkhawm Programme & Events";
    const desc =
      dutyParts.length > 0
        ? `${pageTitle} — ${dutyParts.join(" · ")}.`
        : `${pageTitle} — Champhai Bethel Kohhran kar tin inkhawm programme leh chanvo neitu te.`;

    return {
      title: `${pageTitle} - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(desc, 240),
      imageUrl: DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Bethel Bulletin
  if (rootSegment === "bethel") {
    const [pdfs, folders] = await Promise.all([
      listFirestoreCollection("bethelPdfs", 10),
      listFirestoreCollection("bethelFolders", 10),
    ]);
    pdfs.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const latestNames = pdfs.slice(0, 4).map((p) => p.name).filter(Boolean);
    const folderNames = folders.slice(0, 4).map((f) => f.name).filter(Boolean);
    const desc = latestNames.length
      ? `Bethel Chanchinbu thar te: ${latestNames.join(", ")}.`
      : folderNames.length
        ? `Bethel Chanchinbu archive: ${folderNames.join(", ")}.`
        : "Champhai Bethel Kohhran Chanchinbu 'Bethel' PDF dahkhawmna.";
    return {
      title: `Bethel Chanchinbu - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(desc, 240),
      imageUrl: DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Archives
  if (rootSegment === "archives") {
    const archives = await listFirestoreCollection("archives", 20);
    let image: string | null = null;
    for (const a of archives) {
      image = extractImageFromDoc(a);
      if (image) break;
    }
    const titles = archives.slice(0, 4).map((a) => a.title).filter(Boolean);
    return {
      title: `Kohhran Archives - ${DEFAULT_SITE_TITLE}`,
      description: truncateText(
        titles.length ? `Kohhran Archives: ${titles.join(", ")}.` : "Champhai Bethel Kohhran thil hlui leh chanchin pawimawh vawnthatna.",
        240
      ),
      imageUrl: image || DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  // Other named pages (specific titles & descriptions, logo fallback since no page images)
  const staticPages: Record<string, { title: string; desc: string }> = {
    records: {
      title: "Kohhran Records",
      desc: "Baptism, Inneihna, Mitthi, Inkhawmpui, Gospel Camping leh Pem Dawnsawn record te.",
    },
    statistics: {
      title: "Kohhran Statistics",
      desc: "Champhai Bethel Kohhran member, chhungkua leh department hrang hrang statistics.",
    },
    directory: {
      title: "Kohhran Directory",
      desc: "Kohhran hruaitute, committee member te leh department hrang hrang biakpawhna directory.",
    },
    library: {
      title: "Kohhran Library",
      desc: "PCI Champhai Bethel Kohhran Library lehkhabu catalog leh hawh/kirna.",
    },
    thawhlawm: {
      title: "Pathian Ram Thawhlawm",
      desc: "Online-a Pathian Ram leh Kohhran thawhlawm pekna leh record.",
    },
    rawngbawltute: {
      title: "Thla Tina Rawngbawltute",
      desc: "Thla tina kohhran rawngbawlna chanvo neitu te leh duty list.",
    },
    contact: {
      title: "Contact & Location",
      desc: "Champhai Bethel Presbyterian Kohhran biakpawhna address, phone leh email.",
    },
    privacy: {
      title: "Privacy Policy",
      desc: "Champhai Bethel Kohhran website leh mobile app Privacy Policy.",
    },
  };

  if (staticPages[rootSegment]) {
    return {
      title: `${staticPages[rootSegment].title} - ${DEFAULT_SITE_TITLE}`,
      description: staticPages[rootSegment].desc,
      imageUrl: DEFAULT_CHURCH_LOGO,
      url: targetUrl,
      ogType: "website",
    };
  }

  return {
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESC,
    imageUrl: DEFAULT_CHURCH_LOGO,
    url: targetUrl,
    ogType: "website",
  };
}

export async function resolveShareMeta(rawPathAndQuery: string): Promise<ShareMetaResult> {
  const meta = await resolveShareMetaInternal(rawPathAndQuery);
  return {
    ...meta,
    imageUrl: toWhatsAppSafeImageUrl(meta.imageUrl),
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function detectImageMimeType(url: string): string {
  try {
    const cleanPath = decodeURIComponent(url.split("?")[0]).toLowerCase();
    if (cleanPath.endsWith(".png")) return "image/png";
    if (cleanPath.endsWith(".webp")) return "image/webp";
    if (cleanPath.endsWith(".gif")) return "image/gif";
  } catch {
    // ignore decode error
  }
  return "image/jpeg";
}

const INDEX_HTML_CACHE: Record<string, { html: string; fetchedAt: number }> = {};

async function getIndexHtmlTemplate(req: any): Promise<string | null> {
  try {
    const distPath = path.join(process.cwd(), "dist", "index.html");
    if (fs.existsSync(distPath)) {
      return fs.readFileSync(distPath, "utf8");
    }
  } catch {
    // ignore fs read errors on serverless
  }

  const rawHost = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").trim();
  const isLocal = !rawHost || rawHost.includes("localhost") || rawHost.startsWith("127.0.0.1");
  const origin = isLocal ? PRODUCTION_WEB_DOMAIN : `https://${rawHost}`;
  const cached = INDEX_HTML_CACHE[origin];
  if (cached && Date.now() - cached.fetchedAt < 300_000) {
    return cached.html;
  }

  try {
    const resp = await fetchWithTimeout(`${origin}/index.html`, { headers: { Accept: "text/html" } }, 3500);
    if (resp.ok) {
      const html = await resp.text();
      if (html && html.includes("<head") && html.includes("</head>")) {
        INDEX_HTML_CACHE[origin] = { html, fetchedAt: Date.now() };
        return html;
      }
    }
  } catch (err) {
    console.error("Failed to fetch /index.html template:", err);
  }

  return cached?.html || null;
}

export function injectMetaIntoHtml(html: string, meta: ShareMetaResult): string {
  const safeTitle = escapeHtml(meta.title || DEFAULT_SITE_TITLE);
  const safeDesc = escapeHtml(meta.description || DEFAULT_SITE_DESC);
  const rawImage = meta.imageUrl || DEFAULT_CHURCH_LOGO;
  const safeImage = escapeHtml(rawImage);
  const safeUrl = escapeHtml(meta.url || PRODUCTION_WEB_DOMAIN);
  const mimeType = detectImageMimeType(rawImage);
  const isDefaultLogo = rawImage === DEFAULT_CHURCH_LOGO;

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*>/i, `<meta name="description" content="${safeDesc}" />`)
    .replace(/<meta\s+[^>]*property=["']og:type["'][^>]*>/i, `<meta property="og:type" content="${meta.ogType}" />`)
    .replace(/<meta\s+[^>]*property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${safeUrl}" />`)
    .replace(/<meta\s+[^>]*property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`)
    .replace(/<meta\s+[^>]*property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${safeDesc}" />`)
    .replace(/<meta\s+[^>]*property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${safeImage}" />`)
    .replace(/<meta\s+[^>]*property=["']og:image:secure_url["'][^>]*>/i, `<meta property="og:image:secure_url" content="${safeImage}" />`)
    .replace(/<meta\s+[^>]*property=["']og:image:type["'][^>]*>/i, `<meta property="og:image:type" content="${mimeType}" />`)
    .replace(/<meta\s+[^>]*itemprop=["']image["'][^>]*>/i, `<meta itemprop="image" content="${safeImage}" />`)
    .replace(/<link\s+[^>]*rel=["']image_src["'][^>]*>/i, `<link rel="image_src" href="${safeImage}" />`)
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${safeUrl}" />`)
    .replace(/<meta\s+[^>]*name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`)
    .replace(/<meta\s+[^>]*name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${safeDesc}" />`)
    .replace(/<meta\s+[^>]*name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${safeImage}" />`);

  if (!isDefaultLogo) {
    out = out
      .replace(/<meta\s+[^>]*property=["']og:image:width["'][^>]*>\s*/gi, "")
      .replace(/<meta\s+[^>]*property=["']og:image:height["'][^>]*>\s*/gi, "");
  }

  return out;
}

function renderLightweightShareHtml(meta: ShareMetaResult, includeRedirect: boolean): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.imageUrl);
  const safeUrl = escapeHtml(meta.url);
  const mimeType = meta.imageUrl.includes("/api/og-image")
    ? "image/jpeg"
    : detectImageMimeType(meta.imageUrl);
  const isDefaultLogo = meta.imageUrl === DEFAULT_CHURCH_LOGO;
  const dimensionTags = isDefaultLogo
    ? `  <meta property="og:image:width" content="600" />\n  <meta property="og:image:height" content="600" />\n`
    : "";
  const safeJsUrl = JSON.stringify(meta.url).replace(/</g, "\\u003c");
  const redirectScript = includeRedirect
    ? `  <script>\n    if (typeof window !== 'undefined' && window.location) {\n      window.location.replace(${safeJsUrl});\n    }\n  </script>\n`
    : "";

  return `<!DOCTYPE html>
<html lang="en" prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:type" content="${meta.ogType}" />
  <meta property="og:site_name" content="Champhai Bethel Kohhran" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeUrl}" />
  <meta property="og:image" content="${safeImage}" />
  <meta property="og:image:secure_url" content="${safeImage}" />
  <meta property="og:image:type" content="${mimeType}" />
${dimensionTags}  <meta property="og:image:alt" content="${safeTitle}" />
  <meta itemprop="name" content="${safeTitle}" />
  <meta itemprop="description" content="${safeDesc}" />
  <meta itemprop="image" content="${safeImage}" />
  <link rel="image_src" href="${safeImage}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${safeImage}" />
  <link rel="canonical" href="${safeUrl}" />
${redirectScript}</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 2rem; text-align: center; background: #f8fafc; color: #334155;">
  <div style="max-width: 500px; margin: 40px auto; background: white; padding: 24px; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
    <img src="${safeImage}" alt="${safeTitle}" style="max-width: 100%; height: auto; border-radius: 8px; margin-bottom: 16px;" />
    <h1 style="font-size: 1.25rem; font-weight: 600; margin-bottom: 8px;">${safeTitle}</h1>
    <p style="font-size: 0.875rem; line-height: 1.5; color: #64748b; margin-bottom: 20px;">${safeDesc}</p>
    <a href="${safeUrl}" style="display: inline-block; background: #9A6304; color: white; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-weight: 500;">Chhiar zawm rawh / Open in App</a>
  </div>
</body>
</html>`;
}

export default async function handler(req: any, res: any) {
  try {
    const qPath = (req.query?.path as string) || "";
    const qBot = (req.query?.bot as string) === "1";
    const qType = (req.query?.type as string) || "";
    const qId = (req.query?.id as string) || (req.query?.articleId as string) || "";

    let isPageRewrite = Boolean(qPath);
    let resolvedInput = "/";
    if (req.url) {
      const u = new URL(req.url, PRODUCTION_WEB_DOMAIN);
      const paramPath = qPath || u.searchParams.get("path") || "";

      if (paramPath) {
        isPageRewrite = true;
        const cleanParams = new URLSearchParams(u.searchParams.toString());
        cleanParams.delete("path");
        cleanParams.delete("bot");
        const qs = cleanParams.toString();
        const normPath = paramPath.startsWith("/") ? paramPath : `/${paramPath}`;
        resolvedInput = `${normPath}${qs ? `?${qs}` : ""}`;
      } else if (u.pathname !== "/api/share") {
        isPageRewrite = true;
        resolvedInput = `${u.pathname}${u.search}`;
      } else if (qType || qId) {
        const col = qType && qType.startsWith("art") ? "articles" : "announcements";
        resolvedInput = `/${col}${qId ? `/${qId}` : ""}`;
      }
    } else if (qPath) {
      isPageRewrite = true;
      resolvedInput = qPath.startsWith("/") ? qPath : `/${qPath}`;
    } else if (qType || qId) {
      const col = qType && qType.startsWith("art") ? "articles" : "announcements";
      resolvedInput = `/${col}${qId ? `/${qId}` : ""}`;
    }

    let html: string;
    if (isPageRewrite && !qBot) {
      const [meta, template] = await Promise.all([
        resolveShareMeta(resolvedInput),
        getIndexHtmlTemplate(req),
      ]);
      html = template ? injectMetaIntoHtml(template, meta) : renderLightweightShareHtml(meta, false);
    } else {
      const meta = await resolveShareMeta(resolvedInput);
      html = renderLightweightShareHtml(meta, !isPageRewrite);
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400");
    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(html);
  } catch (error: any) {
    console.error("Error generating share preview:", error);
    const fallbackTemplate = await getIndexHtmlTemplate(req).catch(() => null);
    if (fallbackTemplate) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (req.method === "HEAD") return res.status(200).end();
      return res.status(200).send(fallbackTemplate);
    }
    return res.status(500).send("Error generating preview");
  }
}
