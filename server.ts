import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import twilio, { Twilio } from "twilio";
import { GoogleGenAI, Type } from "@google/genai";
import shareHandler, { resolveShareMeta } from "./api/share";

const DEFAULT_CHURCH_LOGO = "https://www.cpibethel.com/pci-logo.jpg";
const PRODUCTION_WEB_DOMAIN = "https://www.cpibethel.com";

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|facebook|facebot|twitter|whatsapp|telegram|slack|discord|pinterest|google|linkedin|metauri|applebot|signal|imessage|line|viber|skype|unfurl|preview|embedly/i;

function escapeMetaAttr(str: string): string {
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

async function serveIndexWithMeta(req: express.Request, res: express.Response, meta: {
  title?: string;
  description?: string;
  imageUrl?: string;
  url?: string;
  ogType?: "website" | "article";
}) {
  const indexPath = path.join(process.cwd(), "dist", "index.html");
  const rootIndexPath = path.join(process.cwd(), "index.html");
  const targetHtmlPath = fs.existsSync(indexPath) ? indexPath : rootIndexPath;

  try {
    let html = fs.readFileSync(targetHtmlPath, "utf8");

    const rawImage = meta.imageUrl || DEFAULT_CHURCH_LOGO;
    const isDefaultLogo = rawImage === DEFAULT_CHURCH_LOGO;
    const title = escapeMetaAttr(meta.title || "Champhai Bethel Kohhran");
    const description = escapeMetaAttr(
      meta.description ||
        "Champhai Bethel Presbyterian Kohhran official website ; inkhawm hunbi, rawngbawlna, record vawnthatna leh kohhran hmalakna hrang hrangte tarlanna."
    );
    const imageUrl = escapeMetaAttr(rawImage);
    const url = escapeMetaAttr(meta.url || `${PRODUCTION_WEB_DOMAIN}${req.originalUrl}`);
    const ogType = meta.ogType || "website";
    const mimeType = detectImageMimeType(rawImage);

    html = html
      .replace(/<title>.*?<\/title>/i, `<title>${title}</title>`)
      .replace(/<meta property="og:type" content=".*?"\s*\/?>/i, `<meta property="og:type" content="${ogType}" />`)
      .replace(/<meta property="og:title" content=".*?"\s*\/?>/i, `<meta property="og:title" content="${title}" />`)
      .replace(/<meta name="twitter:title" content=".*?"\s*\/?>/i, `<meta name="twitter:title" content="${title}" />`)
      .replace(/<meta name="description" content=".*?"\s*\/?>/i, `<meta name="description" content="${description}" />`)
      .replace(/<meta property="og:description" content=".*?"\s*\/?>/i, `<meta property="og:description" content="${description}" />`)
      .replace(/<meta name="twitter:description" content=".*?"\s*\/?>/i, `<meta name="twitter:description" content="${description}" />`)
      .replace(/<meta property="og:image" content=".*?"\s*\/?>/i, `<meta property="og:image" content="${imageUrl}" />`)
      .replace(/<meta property="og:image:secure_url" content=".*?"\s*\/?>/i, `<meta property="og:image:secure_url" content="${imageUrl}" />`)
      .replace(/<meta property="og:image:type" content=".*?"\s*\/?>/i, `<meta property="og:image:type" content="${mimeType}" />`)
      .replace(/<meta name="twitter:image" content=".*?"\s*\/?>/i, `<meta name="twitter:image" content="${imageUrl}" />`)
      .replace(/<meta itemprop="image" content=".*?"\s*\/?>/i, `<meta itemprop="image" content="${imageUrl}" />`)
      .replace(/<link rel="image_src" href=".*?"\s*\/?>/i, `<link rel="image_src" href="${imageUrl}" />`)
      .replace(/<link rel="canonical" href=".*?"\s*\/?>/i, `<link rel="canonical" href="${url}" />`)
      .replace(/<meta property="og:url" content=".*?"\s*\/?>/i, `<meta property="og:url" content="${url}" />`);

    if (!isDefaultLogo) {
      html = html
        .replace(/<meta property="og:image:width" content=".*?"\s*\/?>\s*/i, "")
        .replace(/<meta property="og:image:height" content=".*?"\s*\/?>\s*/i, "");
    }

    res.send(html);
  } catch (err) {
    console.error("Error serving index with meta:", err);
    res.sendFile(targetHtmlPath);
  }
}

let twilioClient: Twilio | null = null;

function getTwilioClient() {
  if (!twilioClient) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !token) {
      throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN environment variables are required");
    }
    twilioClient = twilio(sid, token);
  }
  return twilioClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Route for sending reminders
  app.post("/api/send-reminder", async (req, res) => {
    try {
      const { phone, message, type } = req.body;
      
      if (!phone || !message) {
        return res.status(400).json({ error: "Phone number and message are required" });
      }

      const client = getTwilioClient();
      
      // Clean phone number: ensuring it has a + prefix (assuming indian country code +91 if none provided for a native feel)
      let formattedPhone = phone.trim();
      if (!formattedPhone.startsWith("+")) {
        // Defaults to India code if they just put 10 digits
        formattedPhone = `+91${formattedPhone}`;
      }

      let fromNumber;
      let toNumber;

      if (type === "whatsapp") {
        fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || "whatsapp:+14155238886"; // Default Twilio sandbox number
        if (!fromNumber.startsWith("whatsapp:")) fromNumber = `whatsapp:${fromNumber}`;
        toNumber = `whatsapp:${formattedPhone}`;
      } else {
        fromNumber = process.env.TWILIO_PHONE_NUMBER;
        if (!fromNumber) {
          return res.status(400).json({ error: "TWILIO_PHONE_NUMBER is required for sending standard SMS" });
        }
        toNumber = formattedPhone;
      }

      const msgResult = await client.messages.create({
        body: message,
        from: fromNumber,
        to: toNumber
      });

      res.json({ success: true, messageId: msgResult.sid, status: msgResult.status });
    } catch (error: any) {
      console.error("Twilio Error:", error);
      res.status(500).json({ error: error.message || "Failed to send message" });
    }
  });

  // API Route for Chatbot
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, history, systemInstruction } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "API Key missing for Chatbot" });
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });
      
      const contents = history || [];
      contents.push({ role: "user", parts: [{ text: message }] });

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents,
        config: { systemInstruction }
      });

      res.json({ text: response.text });
    } catch (error: any) {
      const msg = error.message || String(error);
      const isInvalidKey = msg.includes("API key not valid") || msg.includes("API_KEY_INVALID");
      if (!isInvalidKey) {
        console.error("Chat Error:", error);
      }
      res.status(500).json({ error: isInvalidKey ? "Invalid API Key provided" : (error.message || "Failed to generate response") });
    }
  });

  // API Route for Daily Verse
  app.post("/api/daily-verse", async (req, res) => {
    try {
      const { language } = req.body;
      // Accept GEMINI_API_KEY as standard, fallback to API_KEY if users set it that way previously
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY; 
      if (!apiKey) {
        // Fail silently as per requirements
        return res.json(null);
      }

      const ai = new GoogleGenAI({ 
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });
      const langPrompt = language === 'mizo' ? 'Mizo (Mizo Bible)' : 'English (NIV or ESV)';
      
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Generate a single, uplifting Bible verse for the day in ${langPrompt}. Return ONLY valid JSON with "text" and "reference" fields. No markdown.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING },
              reference: { type: Type.STRING }
            },
            required: ['text', 'reference']
          }
        }
      });

      const jsonText = response.text;
      if (!jsonText) return res.json(null);
      res.json(JSON.parse(jsonText));
    } catch (error: any) {
      const msg = error.message || String(error);
      const isInvalidKey = msg.includes("API key not valid") || msg.includes("API_KEY_INVALID");
      if (!isInvalidKey) {
        console.error("Verse Error:", error);
      }
      res.json(null);
    }
  });

  // Share preview endpoint (compatible with Vercel serverless function)
  app.get("/api/share", async (req, res) => {
    return shareHandler(req, res);
  });

  // Serve dynamic page-specific OpenGraph tags to link-preview crawlers on all page routes
  app.use(async (req, res, next) => {
    if (req.method !== "GET") return next();
    if (req.path.startsWith("/api/") || req.path.startsWith("/assets/") || /\.[a-z0-9]{1,8}$/i.test(req.path)) {
      return next();
    }
    const ua = String(req.headers["user-agent"] || "");
    if (!BOT_UA_REGEX.test(ua)) {
      return next();
    }
    try {
      const meta = await resolveShareMeta(req.originalUrl || req.path);
      return serveIndexWithMeta(req, res, meta);
    } catch (err) {
      console.error("Error resolving crawler OG meta:", err);
      return next();
    }
  });

  // Vite middleware for development or Static server for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", async (req, res) => {
      try {
        const meta = await resolveShareMeta(req.originalUrl || req.path);
        return serveIndexWithMeta(req, res, meta);
      } catch {
        res.sendFile(path.join(distPath, "index.html"));
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Full-Stack Server running on http://localhost:${PORT}`);
  });
}

startServer();
