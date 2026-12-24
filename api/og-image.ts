import fs from "fs";
import path from "path";
import net from "net";

const PRODUCTION_WEB_DOMAIN = "https://www.cpibethel.com";
const MAX_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB safety cap
const TARGET_MAX_BYTES = 260 * 1024; // Safely under WhatsApp's 300 KB thumbnail limit

function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:")) return true;
    if (lower.startsWith("::ffff:")) {
      return isBlockedIp(lower.slice(7));
    }
    return false;
  }
  return false;
}

function parsePublicImageUrl(raw: string): URL | null {
  if (!raw || typeof raw !== "string") return null;
  let candidate = raw.trim();
  if (!candidate) return null;

  if (!/^https?:\/\//i.test(candidate)) {
    try {
      candidate = Buffer.from(candidate, "base64url").toString("utf8").trim();
    } catch {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isBlockedIp(host)
  ) {
    return null;
  }

  return parsed;
}

async function getFallbackLogoBuffer(): Promise<Buffer | null> {
  const localPaths = [
    path.join(process.cwd(), "public", "pci-logo.jpg"),
    path.join(process.cwd(), "dist", "pci-logo.jpg"),
  ];
  for (const p of localPaths) {
    try {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p);
      }
    } catch {
      // continue
    }
  }

  try {
    const resp = await fetch(`${PRODUCTION_WEB_DOMAIN}/pci-logo.jpg`);
    if (resp.ok) {
      return Buffer.from(await resp.arrayBuffer());
    }
  } catch {
    // ignore
  }
  return null;
}

async function fetchUpstreamImage(url: string, timeoutMs = 4500): Promise<{ buffer: Buffer; contentType: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.9,*/*;q=0.5",
        "User-Agent": "Mozilla/5.0 (compatible; CPIBethelOGFetcher/1.0)",
      },
    });
    if (!resp.ok) return null;

    const declaredLen = Number(resp.headers.get("content-length") || "0");
    if (declaredLen > MAX_INPUT_BYTES) return null;

    const contentType = String(resp.headers.get("content-type") || "").toLowerCase();
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0 || buffer.length > MAX_INPUT_BYTES) return null;

    const isImageMagic =
      (buffer[0] === 0xff && buffer[1] === 0xd8) || // JPEG
      (buffer[0] === 0x89 && buffer[1] === 0x50) || // PNG
      (buffer[0] === 0x47 && buffer[1] === 0x49) || // GIF
      (buffer[0] === 0x52 && buffer[1] === 0x49); // WEBP/RIFF

    if (!contentType.startsWith("image/") && !isImageMagic) {
      return null;
    }

    return { buffer, contentType: contentType || "image/jpeg" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function optimizeForWhatsApp(input: Buffer): Promise<Buffer | null> {
  try {
    const sharpMod = (await import("sharp")).default;
    let pipeline = sharpMod(input, { failOn: "none" }).rotate();
    const meta = await pipeline.metadata();

    let width = meta.width || 0;
    let height = meta.height || 0;

    if (width > 0 && height > 0) {
      // Ensure aspect ratio never exceeds WhatsApp's 4:1 limit
      const ratio = Math.max(width / height, height / width);
      if (ratio > 3.8) {
        if (width > height) {
          width = Math.round(height * 3.8);
        } else {
          height = Math.round(width * 3.8);
        }
        pipeline = pipeline.resize(width, height, { fit: "cover", position: "center" });
      }

      // Ensure minimum 300px width (target 400px for small logos/icons) and max 1200px dimension
      if (width < 320) {
        const targetW = 400;
        const targetH = Math.max(200, Math.round((height / width) * targetW));
        pipeline = pipeline.resize(targetW, targetH, { fit: "fill" });
      } else if (width > 1200 || height > 1200) {
        pipeline = pipeline.resize(1200, 1200, { fit: "inside", withoutEnlargement: true });
      }
    }

    // Flatten transparent PNGs onto white and output baseline JPEG
    pipeline = pipeline.flatten({ background: "#ffffff" });

    for (const quality of [80, 68, 55]) {
      const out = await pipeline.clone().jpeg({ quality, progressive: false, mozjpeg: false }).toBuffer();
      if (out.length <= TARGET_MAX_BYTES) {
        return out;
      }
    }

    // Final compact fallback if image is still dense > 260 KB
    const compact = await sharpMod(input, { failOn: "none" })
      .rotate()
      .resize(800, 800, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 62, progressive: false })
      .toBuffer();

    return compact;
  } catch (err) {
    console.error("sharp optimize error:", err);
    return null;
  }
}

export default async function ogImageHandler(req: any, res: any) {
  try {
    const rawU =
      (req.query?.u as string) ||
      (() => {
        try {
          return new URL(req.url || "", PRODUCTION_WEB_DOMAIN).searchParams.get("u") || "";
        } catch {
          return "";
        }
      })();

    const targetUrl = parsePublicImageUrl(rawU);
    if (!targetUrl) {
      const fallback = await getFallbackLogoBuffer();
      if (fallback) {
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Content-Length", String(fallback.length));
        res.setHeader("Cache-Control", "public, max-age=300");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "HEAD") return res.status(200).end();
        return res.status(200).send(fallback);
      }
      return res.status(400).send("Invalid image URL");
    }

    const fetched = await fetchUpstreamImage(targetUrl.toString());
    if (!fetched) {
      const fallback = await getFallbackLogoBuffer();
      if (fallback) {
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Content-Length", String(fallback.length));
        res.setHeader("Cache-Control", "public, max-age=300");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "HEAD") return res.status(200).end();
        return res.status(200).send(fallback);
      }
      return res.status(502).send("Unable to load image");
    }

    const optimized = await optimizeForWhatsApp(fetched.buffer);
    const body = optimized || fetched.buffer;
    const outType = optimized ? "image/jpeg" : fetched.contentType;

    res.setHeader("Content-Type", outType);
    res.setHeader("Content-Length", String(body.length));
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(body);
  } catch (err) {
    console.error("Error in og-image handler:", err);
    const fallback = await getFallbackLogoBuffer();
    if (fallback) {
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Content-Length", String(fallback.length));
      res.setHeader("Cache-Control", "public, max-age=300");
      if (req.method === "HEAD") return res.status(200).end();
      return res.status(200).send(fallback);
    }
    return res.status(500).send("Error processing image");
  }
}
