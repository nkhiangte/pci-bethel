// Utility functions for robust sharing across WhatsApp, Social Media, and Web Share API
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

export const DEFAULT_CHURCH_LOGO = "https://www.cpibethel.com/pci-logo.jpg";
export const PRODUCTION_WEB_DOMAIN = "https://www.cpibethel.com";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.pcibethel.app";

/**
 * Returns a publicly accessible URL for sharing.
 * Always resolves to the canonical public website URL (e.g. https://www.cpibethel.com/articles?id=...)
 * even when called inside the native Android app, so that WhatsApp, Facebook, and Twitter
 * crawlers unfurl the actual article thumbnail, title, and excerpt.
 */
export function getPublicShareUrl(pathOrUrl?: string): string {
  let input = pathOrUrl;
  if (!input && typeof window !== 'undefined') {
    input = window.location.pathname + window.location.search + window.location.hash;
  }
  if (!input) return PRODUCTION_WEB_DOMAIN;

  input = input.trim();

  // If already full http/https or capacitor URL
  if (/^https?:\/\//i.test(input) || /^capacitor:\/\//i.test(input)) {
    // If it points to localhost / 127.0.0.1 / capacitor
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(input) || /^capacitor:\/\/localhost/i.test(input)) {
      return input
        .replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, PRODUCTION_WEB_DOMAIN)
        .replace(/^capacitor:\/\/localhost/i, PRODUCTION_WEB_DOMAIN);
    }
    return input;
  }

  // If relative path
  const normalizedPath = input.startsWith('/') ? input : `/${input}`;

  return `${PRODUCTION_WEB_DOMAIN}${normalizedPath}`;
}

/**
 * Executes a native share dialog via Capacitor Share Plugin (on Android / iOS)
 * or Web Share API (on supporting browsers).
 */
export async function performNativeShare({
  title,
  text,
  url,
  dialogTitle,
}: {
  title: string;
  text?: string;
  url?: string;
  dialogTitle?: string;
}): Promise<boolean> {
  const publicUrl = getPublicShareUrl(url);

  // 1. Try Capacitor Native Share Sheet (Works on Android & iOS apps)
  try {
    if (Capacitor.isNativePlatform()) {
      const alreadyHasUrl = text && text.includes(publicUrl);
      await Share.share({
        title,
        text,
        url: alreadyHasUrl ? undefined : publicUrl,
        dialogTitle: dialogTitle || title,
      });
      return true;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError' || err?.message?.includes('canceled') || err?.message?.includes('dismissed')) {
      return true;
    }
    console.warn("Capacitor share fallback:", err);
  }

  // 2. Try Browser Web Share API (navigator.share)
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({
        title,
        text,
        url: publicUrl,
      });
      return true;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return true;
      }
      console.warn("navigator.share fallback:", err);
    }
  }

  return false;
}

/**
 * Strips HTML tags and decodes common HTML entities into clean readable text
 */
export function cleanHtmlToText(htmlOrText?: string): string {
  if (!htmlOrText) return '';
  return htmlOrText
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/p>|<\/div>|<br\s*\/?>|<\/h[1-6]>|<\/li>|<\/tr>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts at least two sentences from article text or HTML content.
 * Gracefully handles honorifics, abbreviations, and punctuation.
 */
export function extractAtLeastTwoSentences(contentOrText?: string, minSentences = 2): string {
  const text = cleanHtmlToText(contentOrText);
  if (!text) return '';

  // Protect common abbreviations and titles from false sentence splitting
  // (e.g. Rev., Dr., Upa., Pu., Pi., Tv., Nl., etc. and numerical decimals)
  const protectedText = text
    .replace(/\b(Rev|Dr|Prof|Upa|Pu|Pi|Tv|Nl|Ch|vs|v|eg|i\.e|etc)\./gi, '$1§DOT§')
    .replace(/(\d+)\.(\d+)/g, '$1§DOT§$2');

  // Split by sentence terminators (. ! ?) followed by quotes, whitespace, or end of string
  const parts = protectedText.split(/(?<=[.!?])(?=['"]?\s+|$)/);

  const sentences = parts
    .map(s => s.replace(/§DOT§/g, '.').trim())
    .filter(s => s.length > 0);

  if (sentences.length >= minSentences) {
    let combined = sentences.slice(0, minSentences).join(' ');
    // If the two sentences are exceptionally brief (e.g., fewer than 70 chars total),
    // include a third sentence if one is available
    if (combined.length < 70 && sentences.length > minSentences) {
      combined = sentences.slice(0, minSentences + 1).join(' ');
    }
    return combined;
  }

  if (sentences.length > 0) {
    return sentences.join(' ');
  }

  // Fallback for text with no punctuation: cut around 180-200 characters at a whole word
  if (text.length <= 200) {
    return text;
  }
  const slice = text.slice(0, 200);
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > 50 ? slice.slice(0, lastSpace) : slice) + '...';
}

export function getYouTubeThumbFromUrl(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
  return match && match[2] && match[2].length === 11
    ? `https://img.youtube.com/vi/${match[2]}/hqdefault.jpg`
    : null;
}

/**
 * Extracts the first image embedded in an article's HTML content,
 * explicit image URLs, or falls back to the official church logo.
 */
export function extractFirstImage(data: {
  imageUrl?: string;
  image?: string;
  content?: string;
  text?: string;
  imageUrls?: string[];
  images?: string[];
  videoUrl?: string;
  videoUrls?: string[];
}): { url: string; isLogo: boolean } {
  const sanitizeUrl = (rawUrl?: string): string | null => {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null;
    if (trimmed.includes('ui-avatars.com')) return null;
    if (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com')) {
      const driveMatch = trimmed.match(/\/(?:d|open\?id)=([a-zA-Z0-9_-]+)/);
      if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
      }
    }
    if (trimmed.startsWith('/')) {
      return `${PRODUCTION_WEB_DOMAIN}${trimmed}`;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return null;
  };

  const img1 = sanitizeUrl(data.imageUrl) || sanitizeUrl(data.image);
  if (img1) return { url: img1, isLogo: false };

  if (data.imageUrls && Array.isArray(data.imageUrls)) {
    for (const u of data.imageUrls) {
      const sanitized = sanitizeUrl(u);
      if (sanitized) return { url: sanitized, isLogo: false };
    }
  }
  if (data.images && Array.isArray(data.images)) {
    for (const u of data.images) {
      const sanitized = sanitizeUrl(u);
      if (sanitized) return { url: sanitized, isLogo: false };
    }
  }

  if (data.content && typeof data.content === 'string') {
    const match = data.content.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match && match[1]) {
      const sanitized = sanitizeUrl(match[1]);
      if (sanitized) return { url: sanitized, isLogo: false };
    }
  }

  if (data.text && typeof data.text === 'string') {
    const matchHtml = data.text.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (matchHtml && matchHtml[1]) {
      const sanitized = sanitizeUrl(matchHtml[1]);
      if (sanitized) return { url: sanitized, isLogo: false };
    }
    const matchMd = data.text.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i);
    if (matchMd && matchMd[1]) {
      const sanitized = sanitizeUrl(matchMd[1]);
      if (sanitized) return { url: sanitized, isLogo: false };
    }
  }

  const videoCandidates = [
    data.videoUrl,
    ...(Array.isArray(data.videoUrls) ? data.videoUrls : []),
  ];
  for (const v of videoCandidates) {
    const thumb = getYouTubeThumbFromUrl(v);
    if (thumb) return { url: thumb, isLogo: false };
  }

  return { url: DEFAULT_CHURCH_LOGO, isLogo: true };
}

/**
 * Formats a clean, high-impact share message including title, author,
 * at least two sentences of the article, and "Read more" with the URL link.
 */
export function generateShareMessage({
  title,
  author,
  excerpt,
  targetUrl,
  language = 'mizo',
}: {
  title: string;
  author?: string;
  excerpt?: string;
  targetUrl: string;
  language?: string;
}): string {
  const parts: string[] = [];

  // Title with bold formatting for WhatsApp / markdown
  parts.push(`*${title.trim()}*`);
  if (author && author.trim()) {
    parts.push(`_By ${author.trim()}_`);
  }

  // Two sentences excerpt
  if (excerpt && excerpt.trim()) {
    parts.push('');
    parts.push(excerpt.trim());
  }

  // Church footer
  parts.push('');
  parts.push('Champhai Bethel Kohhran');

  // Read more link - placed at the end so WhatsApp immediately unfurls the link preview
  parts.push('');
  const readMoreLabel = language === 'en' 
    ? '👉 Read more:' 
    : '👉 Chhiar chhunzawmna / Read more:';
  parts.push(readMoreLabel);
  parts.push(targetUrl);

  return parts.join('\n');
}

/**
 * Updates dynamic meta tags in the document head for social unfurling & previews
 */
export function updateShareMetaTags(meta: {
  title?: string;
  description?: string;
  imageUrl?: string;
  url?: string;
}) {
  if (typeof document === 'undefined') return;

  const setMetaTag = (attrName: 'name' | 'property' | 'itemprop', key: string, content: string) => {
    const selector = `meta[${attrName}="${key}"]`;
    let element = document.querySelector(selector);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attrName, key);
      document.head.appendChild(element);
    }
    element.setAttribute('content', content);
  };

  const setLinkTag = (rel: string, href: string) => {
    let link = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement;
    if (!link) {
      link = document.createElement('link');
      link.rel = rel;
      document.head.appendChild(link);
    }
    link.href = href;
  };

  if (meta.title) {
    document.title = meta.title;
    setMetaTag('property', 'og:title', meta.title);
    setMetaTag('name', 'twitter:title', meta.title);
    setMetaTag('itemprop', 'name', meta.title);
  }
  if (meta.description) {
    setMetaTag('property', 'og:description', meta.description);
    setMetaTag('name', 'twitter:description', meta.description);
    setMetaTag('name', 'description', meta.description);
    setMetaTag('itemprop', 'description', meta.description);
  }
  if (meta.imageUrl) {
    let cleanPath = meta.imageUrl.toLowerCase();
    try {
      cleanPath = decodeURIComponent(meta.imageUrl.split('?')[0]).toLowerCase();
    } catch {
      // ignore
    }
    const mimeType = cleanPath.endsWith('.png') ? 'image/png' : (cleanPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    setMetaTag('property', 'og:image', meta.imageUrl);
    setMetaTag('property', 'og:image:secure_url', meta.imageUrl);
    setMetaTag('property', 'og:image:type', mimeType);
    setMetaTag('name', 'twitter:image', meta.imageUrl);
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('itemprop', 'image', meta.imageUrl);
    setLinkTag('image_src', meta.imageUrl);
  }
  if (meta.url) {
    setMetaTag('property', 'og:url', meta.url);
    setLinkTag('canonical', meta.url);
  }
}
