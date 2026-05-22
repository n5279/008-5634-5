import http from "node:http";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const previewDir = path.join(rootDir, "preview");
const runtimeDir = path.join(rootDir, "runtime");
const jobsDir = path.join(runtimeDir, "collection-jobs");
const downloadedImagesDir = path.join(runtimeDir, "downloaded-images");
const renderHelperPath = path.join(__dirname, "rendered-product-extract.py");
const execFileAsync = promisify(execFile);
const host = "127.0.0.1";
const port = 8787;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml"
};

async function ensureRuntimeDirs() {
  await fs.mkdir(jobsDir, { recursive: true });
  await fs.mkdir(downloadedImagesDir, { recursive: true });
}

function sendJson(res, status, payload) {
  const text = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(text);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(text);
}

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function parseJsonBody(req) {
  const text = await readRequestBody(req);
  return text ? JSON.parse(text) : {};
}

function normalizeImageUrl(url) {
  if (!url) return "";
  let value = String(url).replace(/\\u002F/g, "/").replace(/\\\//g, "/").trim();
  if (value.startsWith("//")) value = `https:${value}`;
  if (!value.startsWith("http")) value = value.replace(/^\/+/, "");
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  return value;
}

function extractImageCandidates(html) {
  const found = new Set();
  const patterns = [
    /(?:https?:)?\\?\/\\?\/[^"'\\\s]+360buyimg\.com[^"'\\\s]+\.(?:jpg|jpeg|png|webp)/gi,
    /(?:https?:)?\/\/[^"'\\\s]+360buyimg\.com[^"'\\\s]+\.(?:jpg|jpeg|png|webp)/gi,
    /"imageList"\s*:\s*(\[[\s\S]*?\])/i,
    /"image"\s*:\s*(\[[\s\S]*?\])/i,
    /"image"\s*:\s*"([^"]+)"/gi,
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+name=["']og:image["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/gi,
    /<img[^>]+data-origin=["']([^"']+)["']/gi,
    /<img[^>]+data-lazy-img=["']([^"']+)["']/gi,
    /<img[^>]+src=["']([^"']+)["']/gi,
    /"lazyLoadImg"\s*:\s*"([^"]+)"/gi,
    /"imageurl"\s*:\s*"([^"]+)"/gi
  ];

  for (const pattern of patterns) {
    if (String(pattern).includes("imageList") || String(pattern).includes('"image"\\s*:\\s*(\\[')) {
      const match = html.match(pattern);
      if (match?.[1]) {
        const listBlock = match[1];
        const inner =
          listBlock.match(
            /(?:https?:)?\\?\/\\?\/[^"'\\\s]+360buyimg\.com[^"'\\\s]+\.(?:jpg|jpeg|png|webp)/gi
          ) || [];
        inner.forEach(item => found.add(normalizeImageUrl(item)));
      }
      continue;
    }

    let match;
    while ((match = pattern.exec(html)) !== null) {
      const candidate = normalizeImageUrl(match[1] || match[0]);
      if (candidate.includes("360buyimg.com")) found.add(candidate);
    }
  }

  return [...found].filter(Boolean);
}
async function resolveProductImageFromPage(productUrl) {
  const resolvedProductUrl = canonicalizeJdProductUrl(productUrl) || String(productUrl || "").trim();
  const skuId = extractSkuId(resolvedProductUrl);
  const pageCandidates = [resolvedProductUrl];
  if (skuId) pageCandidates.push(`https://item.m.jd.com/product/${skuId}.html`);

  let lastError = null;

  for (const pageUrl of pageCandidates) {
    if (!pageUrl) continue;
    try {
      const html = await fetchUrl(pageUrl);
      const images = extractImageCandidates(html);
      if (images.length) {
        return { pageUrl, html, images, rendered: null };
      }
    } catch (error) {
      lastError = error;
    }
  }

  const rendered = await fetchRenderedProductData(resolvedProductUrl);
  if (rendered.ok && rendered.imageUrl) {
    return {
      pageUrl: rendered.pageUrl || resolvedProductUrl,
      html: "",
      images: [rendered.imageUrl],
      rendered
    };
  }

  if (lastError) throw lastError;
  return { pageUrl: resolvedProductUrl, html: "", images: [], rendered: rendered.ok ? rendered : null };
}

function sanitizeFileBaseName(value) {
  return String(value || "product")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

function inferImageExtension(imageUrl, contentType = "") {
  const byContentType = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/svg+xml": ".svg"
  };

  const normalizedType = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (byContentType[normalizedType]) return byContentType[normalizedType];

  const extMatch = String(imageUrl || "").match(/\.(jpg|jpeg|png|webp|gif|svg)(?:$|\?)/i);
  return extMatch ? `.${extMatch[1].toLowerCase().replace("jpeg", "jpg")}` : ".jpg";
}

async function saveImageFromUrl(imageUrl, preferredBaseName, referer = "") {
  const response = await fetchUrl(imageUrl, true, referer ? { Referer: referer } : {});
  const contentType = response.headers.get("content-type") || "image/jpeg";
  const buffer = Buffer.from(await response.arrayBuffer());
  const fileExt = inferImageExtension(imageUrl, contentType);
  const baseName = sanitizeFileBaseName(preferredBaseName);
  const fileName = `${Date.now()}_${baseName}${fileExt}`;
  const filePath = path.join(downloadedImagesDir, fileName);
  await fs.writeFile(filePath, buffer);
  return {
    fileName,
    filePath,
    contentType
  };
}

async function fetchUrl(url, binary = false, extraHeaders = {}) {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      Accept: binary ? "*/*" : "text/html,application/xhtml+xml",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
      ...extraHeaders
    }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return binary ? response : response.text();
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

function extractProductLinks(html, limit = 50) {
  const links = [];
  const seen = new Set();
  const regex = /(?:https?:)?\/\/item\.jd\.com\/(\d+)\.html/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const url = canonicalizeJdProductUrl(match[0]);
    if (!seen.has(url)) {
      seen.add(url);
      links.push(url);
    }
    if (links.length >= limit) break;
  }
  return links;
}

function extractTextPreview(html) {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.slice(0, 280);
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanJdTitle(title) {
  return String(title || "")
    .replace(/[-_].*京东.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSkuId(productUrl) {
  const value = String(productUrl || "").trim();
  const patterns = [
    /item\.jd\.com\/(\d+)\.html/i,
    /item\.m\.jd\.com\/product\/(\d+)\.html/i,
    /[?&]sku=(\d+)/i,
    /[?&]skuId=(\d+)/i
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match?.[1]) return match[1];
  }

  return "";
}

function canonicalizeJdProductUrl(value) {
  const sku = extractSkuId(value);
  return sku ? `https://item.jd.com/${sku}.html` : "";
}

function extractFirstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return match[1].replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

function extractSpecValue(plainText, labels) {
  for (const label of labels) {
    const pattern = new RegExp(`${label}[：:]\\s*([^\\s]{1,40}(?:\\s+[^\\s]{1,40}){0,3})`);
    const match = plainText.match(pattern);
    if (match?.[1]) {
      return match[1].replace(/[|/]+$/g, "").trim();
    }
  }
  return "";
}

function inferFunction(plainText, title) {
  const text = `${plainText} ${title}`;
  const flags = ["电动", "储物", "可拆洗", "可躺", "小户型", "头层牛皮", "真皮"];
  return flags.filter(flag => text.includes(flag)).join(" / ");
}

async function fetchJsonUrl(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      Accept: "application/json,text/plain,*/*"
    }
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchJdPrice(skuId) {
  if (!skuId) return "";
  try {
    const payload = await fetchJsonUrl(`https://p.3.cn/prices/mgets?skuIds=J_${skuId}&type=1`);
    const first = Array.isArray(payload) ? payload[0] : null;
    return first?.p && first.p !== "-1" ? String(first.p) : "";
  } catch {
    return "";
  }
}

async function fetchRenderedProductData(productUrl) {
  try {
    const { stdout } = await execFileAsync("py", ["-3", renderHelperPath, String(productUrl || "")], {
      cwd: rootDir,
      timeout: 45000,
      windowsHide: true,
      maxBuffer: 1024 * 1024
    });
    const payload = JSON.parse(String(stdout || "{}").trim() || "{}");
    return {
      ok: Boolean(payload.ok),
      imageUrl: normalizeImageUrl(payload.imageUrl || ""),
      price: String(payload.price || ""),
      title: String(payload.title || ""),
      pageUrl: String(payload.pageUrl || productUrl || "")
    };
  } catch {
    return { ok: false, imageUrl: "", price: "", title: "", pageUrl: String(productUrl || "") };
  }
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function runWorker() {
    while (cursor < items.length) {
      const currentIndex = cursor++;
      try {
        results[currentIndex] = await worker(items[currentIndex], currentIndex);
      } catch (error) {
        results[currentIndex] = {
          ok: false,
          error: error.message,
          item: items[currentIndex]
        };
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

async function collectJdProductRecord(productUrl, context = {}) {
  const normalizedUrl = canonicalizeJdProductUrl(productUrl) || productUrl;
  const html = resolved.html || (resolved.rendered?.ok ? "" : await fetchUrl(normalizedUrl));
  const skuId = extractSkuId(normalizedUrl);
  const fallbackTitle = resolved.rendered?.title ? cleanJdTitle(resolved.rendered.title) : "";
  const title = cleanJdTitle(extractTitle(html)) || fallbackTitle;
  const plainText = stripHtml(html);
  const imageCandidates = resolved.images?.length ? resolved.images : extractImageCandidates(html);
  const discoveredAt = context.discoveredAt || new Date().toISOString();
  const apiPrice = await fetchJdPrice(skuId);
  const price = apiPrice || (resolved.rendered?.price ? String(resolved.rendered.price) : "");
  const brand =
    extractFirstMatch(html, [/"brandName"\s*:\s*"([^"]+)"/i, /品牌[：:]\s*([^<\n\r]+)/i]) ||
    extractSpecValue(plainText, ["品牌"]);
  const shopName =
    extractFirstMatch(html, [/"shopName"\s*:\s*"([^"]+)"/i, /店铺[：:]\s*([^<\n\r]+)/i]) || "京东店铺";
  const material = extractSpecValue(plainText, ["材质", "面料", "皮质"]);
  const color = extractSpecValue(plainText, ["颜色", "颜色分类"]);
  const size = extractSpecValue(plainText, ["尺寸", "规格", "长度"]);
  const func = inferFunction(plainText, title);

  return {
    platform: context.platform || "京东",
    keyword: context.keyword || "",
    secondary_keyword: context.secondaryKeyword || "",
    product_title: title || normalizedUrl,
    brand,
    shop_name: shopName,
    price,
    discount_price: price,
    price_source: apiPrice ? "京东价格接口" : resolved.rendered?.price ? "浏览器渲染价格" : "未获取到价格",
    image_source: resolved.rendered?.imageUrl ? "浏览器渲染主图" : imageCandidates[0] ? "商品页源码解析" : "未解析到主图",
    source_confidence: imageCandidates[0] || price ? "较高" : "中",
    capture_method: resolved.rendered?.ok ? "浏览器渲染 + 本地服务采集" : "本地服务直连采集",
    main_image_hint: resolved.rendered?.imageUrl ? "已通过浏览器渲染提取首张主图" : imageCandidates[0] ? "已从商品页源码解析主图" : "商品页源码未解析到主图",
    main_image_url: imageCandidates[0] || "",
    image_downloaded: false,
    image_download_name: "",
    image_downloaded_at: "",
    material,
    color,
    size,
    function: func,
    product_url: normalizedUrl,
    page_number: String(context.pageNumber || ""),
    rank_on_page: String(context.rankOnPage || ""),
    first_discovered_at: discoveredAt,
    last_updated_at: new Date().toISOString(),
    notes: "通过本地服务直连抓取，未依赖 Codex Chrome 扩展。"
  };
}

function makeJobId() {
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getJobPaths(jobId) {
  const dir = path.join(jobsDir, jobId);
  return {
    dir,
    request: path.join(dir, "request.json"),
    status: path.join(dir, "status.json"),
    result: path.join(dir, "result.json")
  };
}

async function writeJson(filePath, payload) {
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
}

async function readJson(filePath) {
  const text = await fs.readFile(filePath, "utf8");
  return JSON.parse(text);
}

async function createChromeCollectionJob(config) {
  const jobId = makeJobId();
  const paths = getJobPaths(jobId);
  const createdAt = new Date().toISOString();
  const requestPayload = {
    jobId,
    createdAt,
    mode: "chrome",
    targetUrl: config.targetUrl,
    platform: config.platform || "",
    keyword: config.keyword || "",
    secondaryKeyword: config.secondaryKeyword || "",
    scope: config.scope || "",
    limit: config.limit || 50,
    fields: config.fields || [],
    note: "Use the logged-in Chrome page as the collection target and write the result back to result.json."
  };
  const statusPayload = {
    jobId,
    status: "queued",
    createdAt,
    updatedAt: createdAt,
    message: "Chrome collection job has been queued. A Chrome executor should pick it up.",
    progress: 0
  };

  await fs.mkdir(paths.dir, { recursive: true });
  await writeJson(paths.request, requestPayload);
  await writeJson(paths.status, statusPayload);
  await writeJson(path.join(jobsDir, "latest.json"), { jobId, updatedAt: createdAt });

  return { jobId, paths, requestPayload, statusPayload };
}

async function readJobEnvelope(jobId) {
  const paths = getJobPaths(jobId);
  const [request, status, result] = await Promise.all([
    readJson(paths.request),
    readJson(paths.status),
    fs
      .access(paths.result)
      .then(() => readJson(paths.result))
      .catch(() => null)
  ]);
  return { paths, request, status, result };
}

async function runHtmlCollection(targetUrl, limit) {
  const html = await fetchUrl(targetUrl);
  const title = extractTitle(html);
  const productLinks = extractProductLinks(html, limit);
  const imageCandidates = extractImageCandidates(html).slice(0, 12);
  const mode = /item\.jd\.com\/\d+\.html/i.test(targetUrl) ? "product" : "list";
  const discoveredAt = new Date().toISOString();
  let records = [];

  if (mode === "product") {
    records = [await collectJdProductRecord(targetUrl, { discoveredAt })];
  } else if (productLinks.length) {
    const collected = await mapWithConcurrency(productLinks, 5, (link, index) =>
      collectJdProductRecord(link, {
        discoveredAt,
        pageNumber: 1,
        rankOnPage: index + 1
      })
    );
    records = collected.filter(item => item?.product_url);
  }

  return {
    ok: true,
    targetUrl,
    mode,
    title,
    limit,
    collectedAt: new Date().toISOString(),
    productCount: productLinks.length,
    productLinks,
    imageCandidateCount: imageCandidates.length,
    imageCandidates,
    textPreview: extractTextPreview(html),
    records
  };
}

function getByPath(payload, dataPath) {
  if (!dataPath) return payload;
  return String(dataPath)
    .split(".")
    .filter(Boolean)
    .reduce((current, key) => (current && current[key] !== undefined ? current[key] : undefined), payload);
}

function pickFirst(item, keys) {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return "";
}

function mapApiRecord(item, context = {}) {
  return {
    platform: context.platform || "",
    keyword: context.keyword || "",
    secondary_keyword: context.secondaryKeyword || "",
    product_title: String(
      pickFirst(item, ["product_title", "product_name", "name", "title", "商品名称", "产品名称", "标题"]) || ""
    ),
    brand: String(pickFirst(item, ["brand", "品牌"]) || ""),
    shop_name: String(pickFirst(item, ["shop_name", "shop", "store", "店铺", "店名"]) || ""),
    price: String(pickFirst(item, ["price", "current_price", "当前价格", "价格", "sale_price"]) || ""),
    discount_price: String(
      pickFirst(item, ["discount_price", "优惠后价格", "sale_price", "price", "current_price", "当前价格"]) || ""
    ),
    original_price: String(pickFirst(item, ["original_price", "优惠前价格", "list_price", "market_price"]) || ""),
    price_source: "外部 API",
    image_source: "外部 API",
    source_confidence: "较高",
    capture_method: "API 接口导入",
    main_image_hint: "",
    main_image_url: String(
      pickFirst(item, ["main_image_url", "image", "image_url", "img", "img_url", "主图", "图片"]) || ""
    ),
    image_downloaded: false,
    image_download_name: "",
    image_downloaded_at: "",
    material: String(pickFirst(item, ["material", "材质"]) || ""),
    style: String(pickFirst(item, ["style", "product_style", "设计风格", "风格"]) || ""),
    color: String(pickFirst(item, ["color", "颜色"]) || ""),
    size: String(pickFirst(item, ["size", "specification", "尺寸", "规格"]) || ""),
    function: String(pickFirst(item, ["function", "features", "功能", "功能配置"]) || ""),
    product_url: String(pickFirst(item, ["product_url", "url", "link", "商品链接", "商品地址"]) || ""),
    page_number: String(pickFirst(item, ["page_number", "页码"]) || ""),
    rank_on_page: String(pickFirst(item, ["rank_on_page", "rank", "页内排名"]) || ""),
    first_discovered_at: String(pickFirst(item, ["first_discovered_at", "首次发现时间"]) || new Date().toISOString()),
    last_updated_at: new Date().toISOString(),
    notes: `通过 API 接口导入${context.scope ? ` / ${context.scope}` : ""}`
  };
}

function extractApiItems(payload, dataPath) {
  const target = dataPath ? getByPath(payload, dataPath) : payload;
  if (Array.isArray(target)) return target;
  if (Array.isArray(target?.records)) return target.records;
  if (Array.isArray(target?.items)) return target.items;
  if (Array.isArray(target?.data)) return target.data;
  if (Array.isArray(target?.list)) return target.list;
  return [];
}

async function importFromApiSource(config) {
  const method = String(config.method || "GET").toUpperCase();
  const headers = {
    Accept: "application/json,text/plain,*/*",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    ...(config.headers || {})
  };

  if (config.authToken) {
    headers.Authorization = `Bearer ${config.authToken}`;
  }

  const response = await fetch(config.apiUrl, {
    method,
    headers
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : JSON.parse(await response.text());
  const items = extractApiItems(payload, config.dataPath).slice(0, Math.max(1, Number(config.limit) || 50));
  const records = items.map(item => mapApiRecord(item, config)).filter(item => item.product_title || item.product_url);

  return {
    ok: true,
    apiUrl: config.apiUrl,
    method,
    dataPath: config.dataPath || "",
    sourceCount: items.length,
    recordCount: records.length,
    importedAt: new Date().toISOString(),
    records
  };
}

async function serveStatic(reqPath, res) {
  const safePath = reqPath === "/" ? "/index.html" : reqPath;
  const filePath = path.join(previewDir, safePath);
  if (!filePath.startsWith(previewDir)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    const targetPath = stat.isDirectory() ? path.join(filePath, "index.html") : filePath;
    const content = await fs.readFile(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(content);
  } catch {
    sendText(res, 404, "Not Found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${host}:${port}`);

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      });
      res.end();
      return;
    }

    if (url.pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        service: "local-preview-runtime",
        mode: "preview+proxy+job-queue",
        chromeBridge: "pending",
        runtimeDir: runtimeDir
      });
      return;
    }

    if (url.pathname === "/api/runtime-capabilities") {
      sendJson(res, 200, {
        ok: true,
        executionModes: [
          {
            id: "chrome",
            label: "Chrome logged-in page",
            available: false,
            status: "pending_bridge",
            description:
              "The UI can create a Chrome collection job now. A Chrome executor still needs to pick up the queued job."
          },
          {
            id: "html",
            label: "Local page fetch",
            available: true,
            status: "ready",
            description: "Uses the local service to fetch the target page source directly."
          },
          {
            id: "api",
            label: "API data import",
            available: true,
            status: "ready",
            description: "Uses the local service as a proxy to import structured product data from online APIs."
          }
        ]
      });
      return;
    }

    if (url.pathname === "/api/jd-image") {
      const productUrl = url.searchParams.get("productUrl");
      if (!productUrl) {
        sendJson(res, 400, { error: "Missing productUrl" });
        return;
      }

      const resolved = await resolveProductImageFromPage(productUrl);
      const html = resolved.html;
      const images = resolved.images;
      if (!images.length) {
        sendJson(res, 404, { error: "No JD image found from product page source" });
        return;
      }

      sendJson(res, 200, {
        productUrl,
        sourcePageUrl: resolved.pageUrl,
        imageUrl: images[0],
        images,
        source: "Local service auto-parsed the JD product page",
        hint: "Scanned the product page source and returned the first JD image candidate."
      });
      return;
    }

    if (url.pathname === "/api/download-product-image") {
      const productUrl = url.searchParams.get("productUrl");
      if (!productUrl) {
        sendJson(res, 400, { error: "Missing productUrl" });
        return;
      }

      const resolved = await resolveProductImageFromPage(productUrl);
      const html = resolved.html;
      const images = resolved.images;
      if (!images.length) {
        sendJson(res, 404, { error: "No product image found from product page source" });
        return;
      }

      const remoteImageUrl = images[0];
      const skuId = extractSkuId(productUrl);
      const title = cleanJdTitle(extractTitle(html));
      const preferredBaseName = skuId || title || "product";
      const saved = await saveImageFromUrl(remoteImageUrl, preferredBaseName, resolved.pageUrl);

      sendJson(res, 200, {
        ok: true,
        productUrl,
        sourcePageUrl: resolved.pageUrl,
        imageUrl: remoteImageUrl,
        previewUrl: `/api/image-file?name=${encodeURIComponent(saved.fileName)}`,
        fileName: saved.fileName,
        localFilePath: saved.filePath,
        contentType: saved.contentType,
        source: "Local service downloaded the main product image from product page",
        hint: "Resolved the main image from product page source, saved it locally, and returned a local preview URL."
      });
      return;
    }

    if (url.pathname === "/api/download-image") {
      const imageUrl = url.searchParams.get("url");
      if (!imageUrl) {
        sendJson(res, 400, { error: "Missing url" });
        return;
      }

      const response = await fetchUrl(imageUrl, true);
      const contentType = response.headers.get("content-type") || "image/jpeg";
      const buffer = Buffer.from(await response.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store"
      });
      res.end(buffer);
      return;
    }

    if (url.pathname === "/api/enrich-records" && req.method === "POST") {
      const body = await parseJsonBody(req);
      const items = Array.isArray(body?.records) ? body.records : [];
      const limit = Math.max(1, Math.min(100, Number(body?.limit) || items.length || 50));
      const targetItems = items.slice(0, limit).filter(item => item?.product_url);

      if (!targetItems.length) {
        sendJson(res, 400, { error: "No product_url records to enrich" });
        return;
      }

      const collected = await mapWithConcurrency(targetItems, 4, item =>
        collectJdProductRecord(item.product_url, {
          platform: item.platform || body?.platform || "京东",
          keyword: item.keyword || body?.keyword || "",
          secondaryKeyword: item.secondary_keyword || item.secondaryKeyword || body?.secondaryKeyword || "",
          pageNumber: item.page_number || "",
          rankOnPage: item.rank_on_page || ""
        })
      );

      const records = collected.filter(item => item?.product_url);
      sendJson(res, 200, {
        ok: true,
        requested: targetItems.length,
        enriched: records.length,
        processedAt: new Date().toISOString(),
        records
      });
      return;
    }

    if (url.pathname === "/api/image-file") {
      const fileName = path.basename(url.searchParams.get("name") || "");
      if (!fileName) {
        sendJson(res, 400, { error: "Missing name" });
        return;
      }

      const filePath = path.join(downloadedImagesDir, fileName);
      if (!filePath.startsWith(downloadedImagesDir)) {
        sendJson(res, 403, { error: "Forbidden" });
        return;
      }

      try {
        const content = await fs.readFile(filePath);
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": mimeTypes[ext] || "application/octet-stream",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-store"
        });
        res.end(content);
      } catch {
        sendJson(res, 404, { error: "Image file not found" });
      }
      return;
    }

    if (url.pathname === "/api/collect") {
      const targetUrl = url.searchParams.get("targetUrl");
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit")) || 50));
      const executionMode = url.searchParams.get("executionMode") || "chrome";
      const platform = url.searchParams.get("platform") || "";
      const keyword = url.searchParams.get("keyword") || "";
      const secondaryKeyword = url.searchParams.get("secondaryKeyword") || "";
      const scope = url.searchParams.get("scope") || "";

      if (!targetUrl) {
        sendJson(res, 400, { error: "Missing targetUrl" });
        return;
      }

      if (executionMode === "chrome") {
        const job = await createChromeCollectionJob({
          targetUrl,
          limit,
          platform,
          keyword,
          secondaryKeyword,
          scope
        });
        sendJson(res, 202, {
          ok: true,
          queued: true,
          executionMode: "chrome",
          jobId: job.jobId,
          targetUrl,
          limit,
          createdAt: job.requestPayload.createdAt,
          status: job.statusPayload.status,
          statusMessage: job.statusPayload.message,
          jobRequestFile: job.paths.request,
          jobStatusFile: job.paths.status,
          nextStep:
            "Pick up this queued job with the Chrome collector and write the result back through /api/collect-result."
        });
        return;
      }

      const payload = await runHtmlCollection(targetUrl, limit);
      sendJson(res, 200, { ...payload, executionMode: "html" });
      return;
    }

    if (url.pathname === "/api/import-from-api" && req.method === "POST") {
      const payload = await parseJsonBody(req);
      if (!payload.apiUrl) {
        sendJson(res, 400, { error: "Missing apiUrl" });
        return;
      }

      const imported = await importFromApiSource(payload);
      sendJson(res, 200, imported);
      return;
    }

    if (url.pathname === "/api/collect-status") {
      const jobId = url.searchParams.get("jobId");
      if (!jobId) {
        sendJson(res, 400, { error: "Missing jobId" });
        return;
      }

      const envelope = await readJobEnvelope(jobId);
      sendJson(res, 200, {
        ok: true,
        jobId,
        request: envelope.request,
        status: envelope.status,
        result: envelope.result
      });
      return;
    }

    if (url.pathname === "/api/collect-result" && req.method === "POST") {
      const payload = await parseJsonBody(req);
      const jobId = payload.jobId;
      if (!jobId) {
        sendJson(res, 400, { error: "Missing jobId" });
        return;
      }

      const paths = getJobPaths(jobId);
      await fs.mkdir(paths.dir, { recursive: true });
      const updatedAt = new Date().toISOString();
      const statusPayload = {
        jobId,
        status: payload.status || "completed",
        updatedAt,
        progress: payload.progress ?? 100,
        message: payload.message || "Collection result has been written back."
      };
      await writeJson(paths.status, statusPayload);
      await writeJson(paths.result, {
        jobId,
        updatedAt,
        executionMode: payload.executionMode || "chrome",
        summary: payload.summary || {},
        records: payload.records || [],
        raw: payload.raw || {}
      });
      sendJson(res, 200, { ok: true, jobId, updatedAt });
      return;
    }

    await serveStatic(url.pathname, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

await ensureRuntimeDirs();

server.listen(port, host, () => {
  console.log(`Local preview server running at http://${host}:${port}/`);
});
