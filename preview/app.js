import { seedRecords } from "./seed-records.js";

const STORAGE_KEY = "competitor-dashboard-records";
const IMPORT_STORAGE_KEY = "competitor-dashboard-imported-records";
const BASELINE_STORAGE_KEY = "competitor-dashboard-baseline-records";
const DEFAULT_RUN_SUMMARY = "尚未发起采集任务。完成筛选条件后，点击开始搜索。";
const DEFAULT_CONFIG = {
  targetUrl: "",
  executionMode: "html",
  apiEndpoint: "",
  apiMethod: "GET",
  apiDataPath: "",
  apiAuthToken: "",
  apiHeaders: "",
  platform: "京东",
  keyword: "顾家",
  secondaryKeyword: "",
  scope: "前 2 页",
  limit: 50
};

const QUICK_TAGS = [
  { id: "all", label: "全部商品" },
  { id: "priced", label: "已补价格" },
  { id: "functional", label: "功能型沙发" },
  { id: "leather", label: "皮质相关" },
  { id: "high-priority", label: "高优先补抓" }
];
const CARD_PREVIEW_LIMIT = 4;
const CARD_MORE_PAGE_SIZE = 12;

const serviceMode = location.protocol === "http:" || location.protocol === "https:";

const state = {
  config: { ...DEFAULT_CONFIG },
  view: "dashboard",
  imageTargetUrl: "",
  query: "",
  page: "all",
  store: "all",
  priceStatus: "all",
  quickTag: "all",
  selectedId: 0,
  activeJobId: "",
  jobPollTimer: null,
  run: {
    started: false,
    status: "idle",
    startedAt: "",
    summary: DEFAULT_RUN_SUMMARY
  },
  cardDisplayMode: "preview",
  cardsMorePage: 1,
  compareSelection: [],
  compareModalOpen: false,
  filtersCollapsed: true
};

const CLEAN_DEFAULT_RUN_SUMMARY = "尚未发起采集任务。完成筛选条件后，点击开始搜索。";
state.config.platform = "京东";
state.config.keyword = "顾家";
state.config.scope = "前 2 页";
state.run.summary = CLEAN_DEFAULT_RUN_SUMMARY;
QUICK_TAGS[0].label = "全部商品";
QUICK_TAGS[1].label = "已补价格";
QUICK_TAGS[2].label = "功能型商品";
QUICK_TAGS[3].label = "皮质相关";
QUICK_TAGS[4].label = "高优先补抓";

const els = getElements();
const records = buildRecords();
state.selectedId = records[0]?.id ?? 0;

function getElements() {
  return {
    heroMeta: document.getElementById("heroMeta"),
    statGrid: document.getElementById("statGrid"),
    viewDashboard: document.getElementById("viewDashboard"),
    viewAnalysis: document.getElementById("viewAnalysis"),
    filtersPanel: document.querySelector(".filters"),
    toggleFiltersPanel: document.getElementById("toggleFiltersPanel"),
    filtersCollapsible: document.getElementById("filtersCollapsible"),
    dashboardPage: document.getElementById("dashboardPage"),
    analysisPage: document.getElementById("analysisPage"),
    targetUrlInput: document.getElementById("targetUrlInput"),
    executionModeInput: document.getElementById("executionModeInput"),
    apiModePanel: document.getElementById("apiModePanel"),
    apiEndpointInput: document.getElementById("apiEndpointInput"),
    apiMethodInput: document.getElementById("apiMethodInput"),
    apiDataPathInput: document.getElementById("apiDataPathInput"),
    apiAuthTokenInput: document.getElementById("apiAuthTokenInput"),
    apiHeadersInput: document.getElementById("apiHeadersInput"),
    apiModeStatus: document.getElementById("apiModeStatus"),
    platformInput: document.getElementById("platformInput"),
    keywordInput: document.getElementById("keywordInput"),
    secondaryKeywordInput: document.getElementById("secondaryKeywordInput"),
    scopeInput: document.getElementById("scopeInput"),
    limitInput: document.getElementById("limitInput"),
    keywordSearch: document.getElementById("keywordSearch"),
    pageFilter: document.getElementById("pageFilter"),
    storeFilter: document.getElementById("storeFilter"),
    priceFilter: document.getElementById("priceFilter"),
    quickTags: document.getElementById("quickTags"),
    legend: document.getElementById("legend"),
    pipelineMeta: document.getElementById("pipelineMeta"),
    healthGrid: document.getElementById("healthGrid"),
    storeList: document.getElementById("storeList"),
    insightList: document.getElementById("insightList"),
    detailInspector: document.getElementById("detailInspector"),
    backlogList: document.getElementById("backlogList"),
    cards: document.getElementById("cards"),
    openMoreCards: document.getElementById("openMoreCards"),
    closeMoreCards: document.getElementById("closeMoreCards"),
    productCardMoreSection: document.getElementById("productCardMoreSection"),
    cardsMore: document.getElementById("cardsMore"),
    cardsMoreCount: document.getElementById("cardsMoreCount"),
    cardsMorePager: document.getElementById("cardsMorePager"),
    tableBody: document.getElementById("tableBody"),
    analysisSummary: document.getElementById("analysisSummary"),
    analysisSourceList: document.getElementById("analysisSourceList"),
    analysisConcentrationList: document.getElementById("analysisConcentrationList"),
    analysisAttributeList: document.getElementById("analysisAttributeList"),
    analysisPriceBands: document.getElementById("analysisPriceBands"),
    analysisConclusionList: document.getElementById("analysisConclusionList"),
    analysisColorChart: document.getElementById("analysisColorChart"),
    analysisStyleChart: document.getElementById("analysisStyleChart"),
    applyConfig: document.getElementById("applyConfig"),
    startSearch: document.getElementById("startSearch"),
    enrichByProductUrls: document.getElementById("enrichByProductUrls"),
    runStatus: document.getElementById("runStatus"),
    exportCsv: document.getElementById("exportCsv"),
    importExternalData: document.getElementById("importExternalData"),
    importDropzone: document.getElementById("importDropzone"),
    externalDataFile: document.getElementById("externalDataFile"),
    externalImportStatus: document.getElementById("externalImportStatus"),
    clearExternalImportedDataTop: document.getElementById("clearExternalImportedDataTop"),
    clearExternalImportedData: document.getElementById("clearExternalImportedData"),
    resetProductTable: document.getElementById("resetProductTable"),
    resetFilters: document.getElementById("resetFilters"),
    openCompareModal: document.getElementById("openCompareModal"),
    clearCompareSelection: document.getElementById("clearCompareSelection"),
    compareSelectionCount: document.getElementById("compareSelectionCount"),
    compareModal: document.getElementById("compareModal"),
    compareModalBackdrop: document.getElementById("compareModalBackdrop"),
    closeCompareModal: document.getElementById("closeCompareModal"),
    compareModalClear: document.getElementById("compareModalClear"),
    compareModalSummary: document.getElementById("compareModalSummary"),
    compareTable: document.getElementById("compareTable"),
    cardCount: document.getElementById("cardCount"),
    tableCount: document.getElementById("tableCount")
  };
}

function displayValue(value) {
  const text = String(value ?? "").trim();
  return text ? text : "-";
}

function buildRecords() {
  const persisted = loadPersisted();
  const imported = loadImportedRecords();
  const base = loadBaselineRecords().map(item => ({ ...item, ...(persisted[item.product_url] || {}) }));
  return applyImportedSupplements(base, imported).map((item, index) => computeDerived(item, index));
}

function stripExternalMetadata(item) {
  const cleaned = { ...(item || {}) };
  delete cleaned.external_imported;
  delete cleaned.external_source_name;
  return cleaned;
}

function sanitizeBaselineRecords(items) {
  return (Array.isArray(items) ? items : [])
    .filter(item => item && !item.external_imported)
    .map(item => stripExternalMetadata(item));
}

function loadBaselineRecords() {
  try {
    const stored = JSON.parse(localStorage.getItem(BASELINE_STORAGE_KEY) || "null");
    if (Array.isArray(stored) && stored.length) {
      const sanitized = sanitizeBaselineRecords(stored);
      if (sanitized.length !== stored.length || stored.some(item => item?.external_imported)) {
        saveBaselineRecords(sanitized);
      }
      return sanitized;
    }
  } catch {}
  return sanitizeBaselineRecords(seedRecords.map(item => ({ ...item })));
}

function saveBaselineRecords(items) {
  localStorage.setItem(BASELINE_STORAGE_KEY, JSON.stringify(sanitizeBaselineRecords(items)));
}

function loadImportedRecords() {
  try {
    return JSON.parse(localStorage.getItem(IMPORT_STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveImportedRecords(items) {
  localStorage.setItem(IMPORT_STORAGE_KEY, JSON.stringify(items));
}

function clearImportedRecords() {
  localStorage.removeItem(IMPORT_STORAGE_KEY);
}

function normalizeExternalRecord(item, fileName = "外部资料") {
  const row = item || {};
  return {
    platform: row.platform ?? row["平台"] ?? "",
    keyword: row.keyword ?? row["关键词"] ?? "",
    product_title:
      row.product_title ??
      row.product_name ??
      row.name ??
      row.title ??
      row["商品名称"] ??
      row["产品名称"] ??
      row["标题"] ??
      "",
    brand: row.brand ?? row["品牌"] ?? "",
    shop_name: row.shop_name ?? row.shop ?? row.store ?? row["店铺"] ?? "",
    price: row.price ?? row["当前价格"] ?? row["价格"] ?? "",
    discount_price: row.discount_price ?? row["优惠后价格"] ?? row.price ?? row["当前价格"] ?? row["价格"] ?? "",
    original_price: row.original_price ?? row["优惠前价格"] ?? "",
    price_source: row.price_source ?? row["价格来源"] ?? "外部导入资料",
    image_source: row.image_source ?? row["主图来源"] ?? "外部导入资料",
    source_confidence: row.source_confidence ?? row["置信度"] ?? "中",
    capture_method: row.capture_method ?? row["采集方式"] ?? "外部资料补充",
    main_image_hint: row.main_image_hint ?? row["主图备注"] ?? row["主图状态"] ?? "",
    main_image_url: row.main_image_url ?? row["主图"] ?? row["主图链接"] ?? "",
    image_downloaded: false,
    image_download_name: "",
    image_downloaded_at: "",
    material: row.material ?? row["材质"] ?? "",
    color: row.color ?? row["颜色"] ?? "",
    size: row.size ?? row["尺寸"] ?? "",
    function: row.function ?? row["功能"] ?? "",
    product_url:
      row.product_url ??
      row.url ??
      row.link ??
      row["链接"] ??
      row["商品链接"] ??
      row["产品链接"] ??
      row["商品网址"] ??
      row["产品网址"] ??
      row["详情链接"] ??
      row["商品页链接"] ??
      row["网址链接"] ??
      row["网址"] ??
      "",
    page_number: String(row.page_number ?? row["页码"] ?? ""),
    rank_on_page: String(row.rank_on_page ?? row["页内排名"] ?? row["排名"] ?? ""),
    notes: row.notes ?? row["备注"] ?? `来自外部文件：${fileName}`,
    first_discovered_at: row.first_discovered_at ?? row["首次发现时间"] ?? "",
    last_updated_at: row.last_updated_at ?? row["最后更新时间"] ?? "",
    external_imported: true,
    external_source_name: fileName
  };
}

function mergeRecordData(base, incoming) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(incoming)) {
    if (value !== "" && value !== null && value !== undefined) {
      merged[key] = value;
    }
  }
  if (incoming.external_imported) {
    merged.external_imported = true;
    merged.external_source_name = incoming.external_source_name || merged.external_source_name || "外部资料";
  }
  return merged;
}

function applyImportedSupplements_legacyDup(baseRecords, importedRecords) {
  const merged = baseRecords.map(item => ({ ...item }));

  for (const incoming of importedRecords) {
    const normalizedIncoming = normalizeExternalRecord(incoming, incoming.external_source_name || "外部资料");
    const existingIndex = findAlignedRecordIndex(merged, normalizedIncoming);

    if (existingIndex >= 0) {
      merged[existingIndex] = mergeRecordData(merged[existingIndex], normalizedIncoming);
    } else {
      merged.push(normalizedIncoming);
    }
  }

  return merged;
}

function replaceRecords(items, options = {}) {
  const { saveBaseline = false } = options;
  const persisted = loadPersisted();
  const imported = loadImportedRecords();
  const baseItems = items.map(item => ({ ...item }));
  if (saveBaseline) {
    saveBaselineRecords(baseItems);
  }
  const merged = applyImportedSupplements(
    baseItems.map(item => ({ ...item, ...(persisted[item.product_url] || {}) })),
    imported
  );
  const next = merged.map((item, index) => computeDerived(item, index));
  records.splice(0, records.length, ...next);
  state.selectedId = records[0]?.id ?? 0;
  refreshFilterOptions();
}

function normalizeUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

function resolveProductHref(rawUrl) {
  const source = String(rawUrl || "").trim();
  if (!source) return "";
  if (/^javascript:/i.test(source)) return "";

  let candidate = source;
  if (/^\/\//.test(candidate)) {
    candidate = `https:${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    if (!candidate.includes(".")) return "";
    candidate = `https://${candidate.replace(/^\/+/, "")}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!/^https?:$/i.test(parsed.protocol)) return "";
    return parsed.href;
  } catch {
    return "";
  }
}

function extractSkuFromUrl(url) {
  const match = String(url || "").match(/item\.jd\.com\/(\d+)\.html/i);
  return match?.[1] || "";
}

function normalizeTitleKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[()（）]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\b(guka|kuka|jd|京东|自营|旗舰店)\b/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findAlignedRecordIndex(items, candidate) {
  const incomingUrl = normalizeUrl(candidate.product_url);
  const incomingSku = extractSkuFromUrl(incomingUrl);
  const incomingTitle = normalizeTitleKey(candidate.product_title);

  return items.findIndex(item => {
    const currentUrl = normalizeUrl(item.product_url);
    const currentSku = extractSkuFromUrl(currentUrl);
    const currentTitle = normalizeTitleKey(item.product_title);

    if (incomingUrl && currentUrl && incomingUrl === currentUrl) return true;
    if (incomingSku && currentSku && incomingSku === currentSku) return true;
    if (incomingTitle && currentTitle) {
      if (incomingTitle === currentTitle) return true;
      if (incomingTitle.length >= 12 && currentTitle.includes(incomingTitle)) return true;
      if (currentTitle.length >= 12 && incomingTitle.includes(currentTitle)) return true;
    }

    return false;
  });
}

function parsePrice(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/,/g, "").trim();
  if (!text) return null;
  const matched = text.match(/\d+(\.\d+)?/);
  if (!matched) return null;
  const numeric = Number(matched[0]);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

function formatPrice(value) {
  const numeric = parsePrice(value);
  return numeric ? `¥${numeric.toLocaleString("zh-CN")}` : "";
}

function computeDerived(item, index) {
  const missingPrice = !item.price;
  const missingImage = !item.main_image_url;
  const missingCount = ["price", "main_image_url", "color", "size", "function"].filter(key => !item[key]).length;
  const priorityScore = (missingPrice ? 42 : 0) + (missingImage ? 28 : 0) + (item.page_number === "1" ? 10 : 0) + Math.max(0, 16 - missingCount * 2);
  const enrichmentStatus =
    item.price && item.main_image_url ? "已完整补强" : item.price || item.main_image_url || item.main_image_hint ? "部分补强" : "待增强抓取";

  return {
    ...item,
    id: typeof item.id === "number" ? item.id : index,
    missingPrice,
    missingImage,
    missingCount,
    priorityScore,
    enrichmentStatus,
    external_imported: Boolean(item.external_imported),
    external_source_name: item.external_source_name || ""
  };
}

function loadPersisted() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function persistRecords() {
  const payload = records.reduce((accumulator, item) => {
    accumulator[item.product_url] = {
      price: item.price || "",
      discount_price: item.discount_price || "",
      original_price: item.original_price || "",
      price_source: item.price_source || "",
      main_image_url: item.main_image_url || "",
      main_image_hint: item.main_image_hint || "",
      image_source: item.image_source || "",
      source_confidence: item.source_confidence || "",
      image_downloaded: item.image_downloaded || false,
      image_download_name: item.image_download_name || "",
      image_downloaded_at: item.image_downloaded_at || "",
      material: item.material || "",
      color: item.color || "",
      size: item.size || "",
      function: item.function || "",
      last_updated_at: item.last_updated_at || ""
    };
    return accumulator;
  }, {});

  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function findRecordByProductUrl(url) {
  const normalized = normalizeUrl(url);
  if (!normalized) return null;
  return (
    records.find(item => {
      const candidate = normalizeUrl(item.product_url);
      return candidate === normalized || candidate.includes(normalized) || normalized.includes(candidate);
    }) || null
  );
}

function uniqueValues(key) {
  return [...new Set(records.map(item => item[key]).filter(Boolean))];
}

function refreshFilterOptions() {
  const previousPage = state.page;
  const previousStore = state.store;
  els.pageFilter.innerHTML = `<option value="all">全部页码</option>`;
  els.storeFilter.innerHTML = `<option value="all">全部店铺</option>`;
  fillSelect(els.pageFilter, uniqueValues("page_number"));
  fillSelect(els.storeFilter, uniqueValues("shop_name"));

  if ([...els.pageFilter.options].some(option => option.value === previousPage)) {
    els.pageFilter.value = previousPage;
  } else {
    state.page = "all";
    els.pageFilter.value = "all";
  }

  if ([...els.storeFilter.options].some(option => option.value === previousStore)) {
    els.storeFilter.value = previousStore;
  } else {
    state.store = "all";
    els.storeFilter.value = "all";
  }
}

function applyCleanCopyOverrides() {
  document.title = "敏华AI竞品增强看板v1.0";
  document.querySelector("h1").textContent = "敏华AI竞品增强看板v1.0";
  document.querySelector(".subcopy").textContent = "针对特定平台与品牌采集相关商品资料并集中整理。";
  els.clearExternalImportedData && (els.clearExternalImportedData.textContent = "清除外部资料补充");
  els.resetProductTable && (els.resetProductTable.textContent = "重置产品明细表");
}

function fillSelect(select, values) {
  values.forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
}

function updatePageCopy() {
  document.title = "敏华AI竞品增强看板v1.0";
  document.querySelector("h1").textContent = "敏华AI竞品增强看板v1.0";
  document.querySelector(".subcopy").textContent = "针对特定平台与品牌采集相关商品资料进行统整。";
}

function applyConfigFromInputs() {
  state.config.targetUrl = els.targetUrlInput.value.trim();
  state.config.executionMode = els.executionModeInput.value || DEFAULT_CONFIG.executionMode;
  state.config.apiEndpoint = els.apiEndpointInput?.value.trim() || "";
  state.config.apiMethod = els.apiMethodInput?.value || DEFAULT_CONFIG.apiMethod;
  state.config.apiDataPath = els.apiDataPathInput?.value.trim() || "";
  state.config.apiAuthToken = els.apiAuthTokenInput?.value.trim() || "";
  state.config.apiHeaders = els.apiHeadersInput?.value || "";
  state.config.platform = els.platformInput.value.trim() || "未填写平台";
  state.config.keyword = els.keywordInput.value.trim() || "未填写关键词";
  state.config.secondaryKeyword = els.secondaryKeywordInput.value.trim();
  state.config.scope = els.scopeInput.value.trim() || "未填写范围";
  state.config.limit = Math.max(1, Number(els.limitInput.value) || DEFAULT_CONFIG.limit);
}

function syncInputsFromState() {
  els.targetUrlInput.value = state.config.targetUrl;
  els.executionModeInput.value = state.config.executionMode;
  if (els.apiEndpointInput) els.apiEndpointInput.value = state.config.apiEndpoint || "";
  if (els.apiMethodInput) els.apiMethodInput.value = state.config.apiMethod || DEFAULT_CONFIG.apiMethod;
  if (els.apiDataPathInput) els.apiDataPathInput.value = state.config.apiDataPath || "";
  if (els.apiAuthTokenInput) els.apiAuthTokenInput.value = state.config.apiAuthToken || "";
  if (els.apiHeadersInput) els.apiHeadersInput.value = state.config.apiHeaders || "";
  els.platformInput.value = state.config.platform;
  els.keywordInput.value = state.config.keyword;
  els.secondaryKeywordInput.value = state.config.secondaryKeyword;
  els.scopeInput.value = state.config.scope;
  els.limitInput.value = state.config.limit;
}

function buildHeroMeta() {
  const executionModeLabel =
    state.config.executionMode === "chrome"
      ? "Chrome 已登录网页"
      : state.config.executionMode === "api"
        ? "API 接口导入"
        : "本地页面直连";

  const items = [
    `目标网址：${state.config.targetUrl ? "已指定" : "未填写"}`,
    `执行模式：${executionModeLabel}`,
    `API 接口：${state.config.apiEndpoint ? "已配置" : "未配置"}`,
    `平台：${state.config.platform || "未填写"}`,
    `关键词：${state.config.keyword || "未填写"}`,
    `副关键词：${state.config.secondaryKeyword || "未填写"}`,
    `抓取范围：${state.config.scope || "未填写"}`,
    `单次采集数量：${state.config.limit || DEFAULT_CONFIG.limit} 条`,
    `当前记录：${records.length} 条`,
    `价格已补：${records.filter(item => item.price).length} 条`
  ];

  els.heroMeta.innerHTML = items.map(item => `<span class="meta-pill">${item}</span>`).join("");
}
function buildQuickTags() {
  els.quickTags.innerHTML = QUICK_TAGS.map(tag => {
    const activeClass = state.quickTag === tag.id ? " active" : "";
    return `<button type="button" class="tag${activeClass}" data-tag="${tag.id}">${tag.label}</button>`;
  }).join("");

  els.quickTags.querySelectorAll(".tag").forEach(button => {
    button.addEventListener("click", () => {
      state.quickTag = button.dataset.tag;
      buildQuickTags();
      render();
    });
  });
}

function buildLegend() {
  const items = [
    ["价格已补", `${records.filter(item => item.price).length} 条`],
    ["价格待补", `${records.filter(item => item.missingPrice).length} 条`],
    ["主图待补", `${records.filter(item => item.missingImage).length} 条`]
  ];

  els.legend.innerHTML = items
    .map(([label, value]) => `<div class="legend-row"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");
}

function passesQuickTag(item) {
  if (state.quickTag === "all") return true;
  if (state.quickTag === "priced") return Boolean(item.price);
  if (state.quickTag === "functional") return Boolean(item.function);
  if (state.quickTag === "leather") return /皮|真皮|牛皮/i.test(item.material || item.product_title);
  if (state.quickTag === "high-priority") return item.priorityScore >= 75;
  return true;
}

function filterData() {
  const query = state.query.trim().toLowerCase();

  return records.filter(item => {
    const haystack = [item.product_title, item.brand, item.shop_name, item.material, item.style, item.color, item.function, item.notes]
      .join(" ")
      .toLowerCase();

    const matchesQuery = !query || haystack.includes(query);
    const matchesPage = state.page === "all" || item.page_number === state.page;
    const matchesStore = state.store === "all" || item.shop_name === state.store;
    const matchesPrice =
      state.priceStatus === "all" ||
      (state.priceStatus === "priced" && item.price) ||
      (state.priceStatus === "missing" && !item.price);

    return matchesQuery && matchesPage && matchesStore && matchesPrice && passesQuickTag(item);
  });
}

function renderStats(data) {
  const prices = data.map(item => parsePrice(item.price)).filter(Boolean);
  const cards = [
    ["当前结果数", `${data.length}`, "当前筛选条件下的商品数量"],
    ["已补价格", `${data.filter(item => item.price).length}`, "已经找到可用价格的商品数"],
    ["店铺数", `${new Set(data.map(item => item.shop_name).filter(Boolean)).size}`, "当前结果覆盖的店铺数量"],
    [
      "价格区间",
      prices.length ? `¥${Math.min(...prices)} - ¥${Math.max(...prices)}` : "待补抓取",
      prices.length ? "基于已补价格字段" : "当前筛选结果暂无可用价格"
    ]
  ];

  els.statGrid.innerHTML = cards
    .map(([label, value, note]) => `<article class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></article>`)
    .join("");
}

function renderPipeline(data) {
  const executionLabel = state.config.executionMode === "chrome" ? "Chrome 已登录网页" : state.config.executionMode === "api" ? "API 接口导入" : "本地页面直连";
  const pills = [
    state.config.executionMode === "api" ? "采集模式：API 接口导入" : state.config.targetUrl ? "采集模式：网址优先" : "采集模式：关键词优先",
    `执行层：${executionLabel}`,
    state.imageTargetUrl ? "主图模式：定向回填" : "主图模式：常规补抓",
    serviceMode ? "服务模式：已启用" : "服务模式：未启用",
    state.config.platform || "平台未填",
    state.config.keyword || "关键词未填",
    state.config.secondaryKeyword || "副关键词未填",
    state.config.scope || "范围未填",
    `单次采集 ${state.config.limit || DEFAULT_CONFIG.limit} 条`,
    state.config.apiDataPath ? `数据路径：${state.config.apiDataPath}` : "数据路径：自动识别"
  ];

  els.pipelineMeta.innerHTML = pills.map(item => `<span class="banner-pill">${item}</span>`).join("");

  const cards = [
    ["采集对象", state.config.executionMode === "api" ? (state.config.apiEndpoint ? "API 已锁定" : "API 未配置") : state.config.targetUrl ? "已锁定" : "未指定", "用于判断当前任务是否具备可执行目标"],
    ["执行模式", state.config.executionMode === "chrome" ? "Chrome 优先" : state.config.executionMode === "api" ? "API 接口" : "本地直连", "反映当前任务走哪条采集链路"],
    ["主图回填对象", state.imageTargetUrl ? "已定位" : "未定位", state.imageTargetUrl ? "已切换到指定商品进行主图回填" : "输入商品页网址后可定向补图"],
    ["服务模式", serviceMode ? "开启" : "关闭", serviceMode ? "可调用本地服务接口" : "当前是 file:// 静态模式"],
    ["高优先补抓", `${data.filter(item => item.priorityScore >= 75).length}`, "建议优先处理字段最缺且优先级最高的商品"]
  ];

  els.healthGrid.innerHTML = cards
    .map(([label, value, detail]) => `<article class="health-card"><div class="health-kicker">${label}</div><div class="health-value">${value}</div><div class="health-detail">${detail}</div></article>`)
    .join("");
}

function renderStoreList(data) {
  const counts = Object.entries(
    data.reduce((acc, item) => {
      const key = item.shop_name || "未标注店铺";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  els.storeList.innerHTML =
    counts.map(([name, count]) => `<li><span>${name}</span><strong>${count}</strong></li>`).join("") ||
    `<li><span>暂无数据</span><strong>0</strong></li>`;
}

function renderInsights(data) {
  const colors = [...new Set(data.map(item => item.color).filter(Boolean))];
  const materials = [...new Set(data.map(item => item.material).filter(Boolean))];
  const insights = [
    ["颜色覆盖", colors.join("、") || "暂无"],
    ["材质线索", materials.slice(0, 4).join("、") || "暂无"],
    ["功能型商品", `${data.filter(item => item.function).length} 条`]
  ];

  els.insightList.innerHTML = insights.map(([label, value]) => `<li><span>${label}</span><strong>${value}</strong></li>`).join("");
}
function renderViewSwitch() {
  els.viewDashboard?.classList.toggle("active", state.view === "dashboard");
  els.viewAnalysis?.classList.toggle("active", state.view === "analysis");
  if (els.dashboardPage) els.dashboardPage.hidden = state.view !== "dashboard";
  if (els.analysisPage) els.analysisPage.hidden = state.view !== "analysis";
}

function getCoverage(data, key) {
  if (!data.length) return 0;
  return Math.round((data.filter(item => item[key]).length / data.length) * 100);
}

function getTopCounts(data, key, limit = 5) {
  return Object.entries(
    data.reduce((accumulator, item) => {
      const value = String(item[key] || "").trim();
      if (!value) return accumulator;
      accumulator[value] = (accumulator[value] || 0) + 1;
      return accumulator;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function getPriceBandSummary(data) {
  const bands = [
    { label: "0 - 2,999", min: 0, max: 2999, count: 0 },
    { label: "3,000 - 4,999", min: 3000, max: 4999, count: 0 },
    { label: "5,000 - 7,999", min: 5000, max: 7999, count: 0 },
    { label: "8,000+", min: 8000, max: Number.POSITIVE_INFINITY, count: 0 }
  ];

  for (const item of data) {
    const numeric = parsePrice(item.discount_price || item.price);
    if (!numeric) continue;
    const target = bands.find(band => numeric >= band.min && numeric <= band.max);
    if (target) target.count += 1;
  }

  return bands;
}

function renderRankedBars(container, entries, emptyText = "暂无统计结果") {
  if (!container) return;
  const maxCount = Math.max(1, ...entries.map(([, count]) => count), 0);
  container.innerHTML =
    entries.length
      ? entries
          .map(([label, count]) => {
            const width = Math.max(12, Math.round((count / maxCount) * 100));
            return `
              <div class="analysis-chart-item">
                <div class="analysis-chart-meta"><span>${label}</span><strong>${count} 条</strong></div>
                <div class="bar"><span style="width:${width}%"></span></div>
              </div>
            `;
          })
          .join("")
      : `<div class="hint">${emptyText}</div>`;
}

function renderAnalysisPage(data) {
  if (!els.analysisSummary) return;

  const importedCount = data.filter(item => item.external_imported).length;
  const collectedCount = data.length - importedCount;
  const priceCoverage = getCoverage(data, "price");
  const imageCoverage = getCoverage(data, "main_image_url");
  const highPriorityCount = data.filter(item => item.priorityScore >= 75).length;
  const styleCoverage = getCoverage(data, "style");
  const materialCoverage = getCoverage(data, "material");
  const discountCoverage = getCoverage(data, "discount_price");
  const originalCoverage = getCoverage(data, "original_price");

  const summaryCards = [
    ["当前分析样本", `${data.length}`, "基于当前筛选条件进入统计分析的商品数量"],
    ["系统采集 / 外部导入", `${collectedCount} / ${importedCount}`, "区分原始采集结果与外部补充数据"],
    ["价格覆盖率", `${priceCoverage}%`, `优惠后价格覆盖 ${discountCoverage}% / 优惠前价格覆盖 ${originalCoverage}%`],
    ["主图覆盖率", `${imageCoverage}%`, `高优先补抓 ${highPriorityCount} 条 / 风格覆盖 ${styleCoverage}% / 材质覆盖 ${materialCoverage}%`]
  ];

  els.analysisSummary.innerHTML = summaryCards
    .map(
      ([label, value, note]) => `
        <article class="analysis-card">
          <div class="analysis-card-label">${label}</div>
          <div class="analysis-card-value">${value}</div>
          <div class="analysis-card-note">${note}</div>
        </article>
      `
    )
    .join("");

  const importedWithMaterial = data.filter(item => item.external_imported && item.material).length;
  const importedWithStyle = data.filter(item => item.external_imported && item.style).length;
  const importedWithPrice = data.filter(item => item.external_imported && (item.discount_price || item.price)).length;
  const missingPriceCount = data.filter(item => item.missingPrice).length;
  const missingImageCount = data.filter(item => item.missingImage).length;

  const sourceStats = [
    ["系统采集记录", `${collectedCount} 条`],
    ["外部导入记录", `${importedCount} 条`],
    ["外部资料补充材质", `${importedWithMaterial} 条`],
    ["外部资料补充风格", `${importedWithStyle} 条`],
    ["外部资料补充价格", `${importedWithPrice} 条`],
    ["仍缺价格 / 主图", `${missingPriceCount} / ${missingImageCount}`]
  ];

  els.analysisSourceList.innerHTML = sourceStats.map(([label, value]) => `<li><span>${label}</span><strong>${value}</strong></li>`).join("");

  const topBrands = getTopCounts(data, "brand", 3);
  const topStores = getTopCounts(data, "shop_name", 3);
  const concentrationRows = [
    ...topBrands.map(([name, count], index) => [`品牌 TOP ${index + 1}`, `${name} (${count})`]),
    ...topStores.map(([name, count], index) => [`店铺 TOP ${index + 1}`, `${name} (${count})`])
  ];
  els.analysisConcentrationList.innerHTML =
    concentrationRows.map(([label, value]) => `<li><span>${label}</span><strong>${value}</strong></li>`).join("") ||
    `<li><span>暂无统计结果</span><strong>0</strong></li>`;

  const attributes = [
    ["高频材质", getTopCounts(data, "material", 3).map(([value, count]) => `${value} (${count})`).join(" / ") || "暂无"],
    ["高频风格", getTopCounts(data, "style", 3).map(([value, count]) => `${value} (${count})`).join(" / ") || "暂无"],
    ["高频颜色", getTopCounts(data, "color", 3).map(([value, count]) => `${value} (${count})`).join(" / ") || "暂无"],
    ["高频功能", getTopCounts(data, "function", 3).map(([value, count]) => `${value} (${count})`).join(" / ") || "暂无"]
  ];
  els.analysisAttributeList.innerHTML = attributes.map(([label, value]) => `<li><span>${label}</span><strong>${value}</strong></li>`).join("");

  const bands = getPriceBandSummary(data);
  const maxBandCount = Math.max(1, ...bands.map(item => item.count));
  els.analysisPriceBands.innerHTML = bands
    .map(band => {
      const width = band.count ? Math.max(12, Math.round((band.count / maxBandCount) * 100)) : 0;
      return `
        <div class="analysis-bar-row">
          <div class="analysis-bar-head"><span>${band.label}</span><strong>${band.count} 条</strong></div>
          <div class="bar"><span style="width:${width}%"></span></div>
        </div>
      `;
    })
    .join("");

  renderRankedBars(els.analysisColorChart, getTopCounts(data, "color", 8), "当前筛选结果里还没有可用颜色数据");
  renderRankedBars(els.analysisStyleChart, getTopCounts(data, "style", 8), "当前筛选结果里还没有可用风格数据");

  if (els.analysisConclusionList) {
    const conclusions = [];
    if (priceCoverage < 70) conclusions.push(`价格覆盖率当前为 ${priceCoverage}% ，建议优先补抓缺失价格的商品，避免后续价格带分析失真。`);
    if (imageCoverage < 70) conclusions.push(`主图覆盖率当前为 ${imageCoverage}% ，建议优先处理主图缺失项，提升后续人工复核效率。`);
    if (importedCount > collectedCount) conclusions.push("外部导入记录已经超过系统采集记录，建议优先检查导入字段对齐质量，避免重复或误匹配。");
    if (highPriorityCount > 0) conclusions.push(`当前仍有 ${highPriorityCount} 条高优先补抓项，建议按待补抓队列顺序处理。`);
    if (!conclusions.length) conclusions.push("当前筛选结果的关键字段覆盖率较稳定，可以进入更细的价格对比和属性聚类分析。");
    els.analysisConclusionList.innerHTML = conclusions.map(item => `<li>${item}</li>`).join("");
  }
}

function updateExecutionModeUI() {
  const isApiMode = state.config.executionMode === "api";
  if (els.apiModePanel) els.apiModePanel.hidden = !isApiMode;
  if (els.apiModeStatus) {
    els.apiModeStatus.textContent = isApiMode
      ? "当前为 API 接口导入模式。点击“开始搜索”后，系统会通过本地服务代理请求线上数据接口并自动映射商品字段。"
      : "API 模式会通过本地服务代理拉取线上数据平台接口，并按商品字段自动映射导入到看板。";
  }
}

function parseApiHeadersInput(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return {};

  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}

  return text.split(/\r?\n/).reduce((headers, line) => {
    const trimmed = line.trim();
    if (!trimmed) return headers;
    const separatorIndex = trimmed.indexOf(":");
    if (separatorIndex === -1) return headers;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (key) headers[key] = value;
    return headers;
  }, {});
}

function updateSelectedImage(id, updates) {
  const index = records.findIndex(item => item.id === id);
  if (index === -1) return;

  records[index] = computeDerived({ ...records[index], ...updates }, records[index].id);
  persistRecords();
  render();
}

function guessImageFileName(record, imageUrl) {
  const safeTitle = (record.product_title || "product").replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_").slice(0, 48);
  const extMatch = String(imageUrl).match(/\.(jpg|jpeg|png|webp|gif)(?:$|\?)/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";
  return `${safeTitle}_main_image.${ext}`;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok && response.status !== 202) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

async function downloadAndBackfillImage(id, updates) {
  const record = records.find(item => item.id === id);
  if (!record) return;

  const imageUrl = String(updates.main_image_url || record.main_image_url || "").trim();
  if (!imageUrl) {
    updateSelectedImage(id, { ...updates, image_downloaded: false, image_download_name: "", image_downloaded_at: "" });
    return;
  }

  try {
    const endpoint = serviceMode ? `/api/download-image?url=${encodeURIComponent(imageUrl)}` : imageUrl;
    const response = await fetch(endpoint, { mode: serviceMode ? "same-origin" : "cors" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const fileName = guessImageFileName(record, imageUrl);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);

    updateSelectedImage(id, {
      ...updates,
      image_source: `${updates.image_source || record.image_source || "系统记录"} / 系统已下载`,
      source_confidence: "较高",
      image_downloaded: true,
      image_download_name: fileName,
      image_downloaded_at: new Date().toLocaleString("zh-CN")
    });
  } catch (error) {
    updateSelectedImage(id, {
      ...updates,
      image_source: `${updates.image_source || record.image_source || "系统记录"} / 下载失败`,
      image_downloaded: false,
      image_download_name: "",
      image_downloaded_at: ""
    });
    alert(`主图下载失败：${error.message}\n\n如果这是京东页面图片，通常是因为当前模式无法直接跨域读取图片资源。建议使用本地服务模式打开页面。`);
  }
}

async function resolveAndDownloadFromProductPage(id, productUrl) {
  if (!serviceMode) {
    alert("当前是 file:// 静态模式，无法直接调用本地解析服务。请先用本地服务方式打开这个页面。");
    return;
  }

  try {
    const payload = await fetchJson(`/api/jd-image?productUrl=${encodeURIComponent(productUrl)}`);
    if (!payload.imageUrl) throw new Error(payload.error || "未解析到主图地址");

    await downloadAndBackfillImage(id, {
      main_image_url: payload.imageUrl,
      main_image_hint: payload.hint || "通过商品页源码自动解析到主图",
      image_source: payload.source || "本地服务自动解析商品页"
    });
  } catch (error) {
    alert(`自动解析商品页主图失败：${error.message}`);
  }
}

async function downloadFromProductUrlAndBackfill(id, productUrl) {
  const record = records.find(item => item.id === id);
  if (!record) return;

  const targetUrl = String(productUrl || record.product_url || "").trim();
  if (!targetUrl) {
    alert("当前商品缺少产品网址，无法从商品链接下载主图。");
    return;
  }

  if (!serviceMode) {
    alert("当前是 file:// 静态模式，无法把主图下载到本地并回填。请先用本地服务方式打开这个页面。");
    return;
  }

  try {
    const payload = await fetchJson(`/api/download-product-image?productUrl=${encodeURIComponent(targetUrl)}`);
    if (!payload.previewUrl) {
      throw new Error(payload.error || "本地服务没有返回可回填的主图地址");
    }

    updateSelectedImage(id, {
      main_image_url: payload.previewUrl,
      main_image_origin_url: payload.imageUrl || "",
      main_image_hint: payload.hint || "已通过商品链接下载主图并回填",
      image_source: payload.source || "本地服务下载商品主图",
      source_confidence: "较高",
      image_downloaded: true,
      image_download_name: payload.fileName || guessImageFileName(record, payload.imageUrl || targetUrl),
      image_downloaded_at: new Date().toLocaleString("zh-CN"),
      image_local_path: payload.localFilePath || "",
      last_updated_at: new Date().toLocaleString("zh-CN")
    });
  } catch (error) {
    updateSelectedImage(id, {
      image_source: `${record.image_source || "系统记录"} / 商品链接下载失败`,
      image_downloaded: false,
      image_download_name: "",
      image_downloaded_at: ""
    });
    alert(`通过商品链接下载主图失败：${error.message}`);
  }
}

function renderDetailInspector(data) {
  const selected = data.find(item => item.id === state.selectedId) || data[0] || records[0];
  if (!selected) {
    els.detailInspector.innerHTML = `<div class="hint">暂无可展示商品。</div>`;
    return;
  }

  state.selectedId = selected.id;
  const isImageTarget = state.imageTargetUrl && normalizeUrl(state.imageTargetUrl) === normalizeUrl(selected.product_url);
  const selectedProductHref = resolveProductHref(selected.product_url);

  els.detailInspector.innerHTML = `
    <div class="detail-hero">
      <h3 class="detail-title">${selected.product_title}</h3>
      <div class="detail-meta">
        <span>${selected.brand}</span>
        <span>${selected.shop_name}</span>
        <span>第 ${selected.page_number} 页 / 第 ${selected.rank_on_page} 位</span>
        <span>${selected.enrichmentStatus}</span>
        ${selected.external_imported ? `<span class="external-pill">外部资料</span>` : ""}
        ${isImageTarget ? `<span style="color:var(--good);border-color:rgba(45,122,94,.18);background:rgba(45,122,94,.08)">当前主图回填对象</span>` : ""}
      </div>
      ${state.config.targetUrl ? `<div class="notes" style="margin-bottom:14px">当前任务已指定采集目标网址：<br><a href="${state.config.targetUrl}" target="_blank" rel="noreferrer">${state.config.targetUrl}</a><br>后续资料采集会优先从这个网址开始。</div>` : ""}
      <div class="detail-price"><strong>${formatPrice(selected.price) || "待补价格"}</strong><em>${selected.price_source}</em></div>
      <div class="image-workbench">
        <div class="image-preview">
          ${
            selected.main_image_url
              ? `<img src="${selected.main_image_url}" alt="${selected.product_title}">`
              : `<div class="image-empty"><strong>主图待补抓</strong><br>当前还没有可直接展示的原始图片地址。<br>${selected.main_image_hint || "建议优先使用“自动解析商品页主图”"} </div>`
          }
        </div>
        <div class="image-form">
          <div class="detail-box">
            <h3>主图状态说明</h3>
            <p>${selected.main_image_url ? "系统已经记录主图地址，可继续下载与回填。" : selected.main_image_hint || "当前还没有可直接使用的主图地址，建议优先使用自动解析商品页主图。"}<br>来源：${selected.image_source || "待详情页源码补抓"}</p>
          </div>
          <div class="image-form-actions">
            <button class="mini-button ghost" id="downloadImageUpdate" type="button">下载并回填主图</button>
            <button class="mini-button ghost" id="resolveImageFromProductPage" type="button">自动解析商品页主图</button>
            <button class="mini-button secondary" id="clearImageUpdate" type="button">清空主图</button>
          </div>
          <div class="service-banner ${serviceMode ? "" : "warn"}">
            ${
              serviceMode
                ? "当前是本地服务模式。系统可以通过 /api/jd-image 解析商品页主图，再通过 /api/download-image 中转下载。"
                : "当前是 file:// 静态预览模式。要让系统直接从京东商品页解析并下载主图，请改用本地服务模式打开页面，地址示例：http://127.0.0.1:8787/"
            }
          </div>
          ${
            selected.image_downloaded
              ? `<div class="download-status">系统已下载主图：${selected.image_download_name || "未命名文件"}<br>下载时间：${selected.image_downloaded_at || "未知"}</div>`
              : `<div class="download-status warn">如要系统直接下载主图，当前必须先有可访问的主图 URL，或在服务模式下使用“自动解析商品页主图”。</div>`
          }
          <div class="hint">系统只保留自动补图与下载动作，不再暴露手动编辑主图地址的输入框。</div>
        </div>
      </div>
      <div class="detail-columns">
        <div class="detail-box"><h3>材质</h3><p>${selected.material || "空白"}</p></div>
        <div class="detail-box"><h3>颜色</h3><p>${selected.color || "空白"}</p></div>
        <div class="detail-box"><h3>尺寸</h3><p>${selected.size || "空白"}</p></div>
        <div class="detail-box"><h3>功能</h3><p>${selected.function || "空白"}</p></div>
        <div class="detail-box"><h3>主图状态</h3><p>${selected.main_image_url ? "已回填原图地址" : selected.main_image_hint || "待详情页源码补抓"}</p></div>
        <div class="detail-box"><h3>采集方式</h3><p>${selected.capture_method}</p></div>
      </div>
      <div class="notes">${selected.notes}</div>
      ${selected.external_imported ? `<div class="notes" style="margin-top:10px">外部资料来源：${selected.external_source_name || "未命名文件"}</div>` : ""}
      <div class="detail-actions">
        ${
          selectedProductHref
            ? `<a class="button" href="${selectedProductHref}" target="_blank" rel="noreferrer">打开商品页</a>`
            : `<span class="button secondary" aria-disabled="true">商品链接无效</span>`
        }
      </div>
    </div>
  `;

  document.getElementById("downloadImageUpdate")?.addEventListener("click", () => {
    downloadFromProductUrlAndBackfill(selected.id, selected.product_url);
  });

  document.getElementById("resolveImageFromProductPage")?.addEventListener("click", () => {
    resolveAndDownloadFromProductPage(selected.id, selected.product_url);
  });

  document.getElementById("clearImageUpdate")?.addEventListener("click", () => {
    updateSelectedImage(selected.id, {
      main_image_url: "",
      main_image_hint: "",
      image_source: "待详情页源码补抓",
      source_confidence: "中",
      image_downloaded: false,
      image_download_name: "",
      image_downloaded_at: ""
    });
  });
}

function renderBacklog(data) {
  const backlog = [...data]
    .filter(item => item.missingPrice || item.missingImage)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 6);

  els.backlogList.innerHTML =
    backlog
      .map(
        item => `
          <article class="queue-item">
            <div class="queue-top">
              <div class="queue-title">${item.product_title}</div>
              <div class="queue-score">优先级 ${item.priorityScore}</div>
            </div>
            <div class="queue-meta">
              <span>${item.missingPrice ? "待补价格" : "价格已补"}</span>
              <span>${item.missingImage ? "待补主图" : "主图已补"}</span>
              <span>${item.price_source}</span>
              <span>${item.capture_method}</span>
            </div>
          </article>
        `
      )
      .join("") || `<div class="hint">当前筛选没有待补项。</div>`;
}

function createProductCardMarkup(item) {
  const isImageTarget = state.imageTargetUrl && normalizeUrl(state.imageTargetUrl) === normalizeUrl(item.product_url);
  return `
    <article class="product-card${state.selectedId === item.id ? " active" : ""}" data-id="${item.id}">
      <div class="product-cover">
        <div class="cover-stack">
          <span class="cover-badge">${item.main_image_url ? "已补主图" : "主图待补抓"}</span>
          <span class="status-chip">${item.enrichmentStatus}</span>
        </div>
        <span class="cover-rank">P${item.page_number} / #${item.rank_on_page}</span>
      </div>
      <div class="product-body">
        <div class="product-topline">
          <div>
            <h3 class="product-title">${item.product_title}</h3>
            <div class="product-brand">${item.brand} · ${item.shop_name}</div>
          </div>
          <div class="product-price">${item.price ? `<span class="price-value">${formatPrice(item.price)}</span>` : `<span class="price-empty">待补价格</span>`}</div>
        </div>
        <div class="micro-meta">
          <span class="micro-pill">第 ${item.page_number} 页</span>
          <span class="micro-pill">页内第 ${item.rank_on_page} 位</span>
          <span class="micro-pill">${item.enrichmentStatus}</span>
          ${item.external_imported ? `<span class="micro-pill external-pill">外部资料</span>` : ""}
          ${item.image_downloaded ? `<span class="micro-pill focus-pill">主图已下载</span>` : ""}
          ${isImageTarget ? `<span class="micro-pill focus-pill">主图回填对象</span>` : ""}
        </div>
        <div class="spec-grid">
          <div class="spec"><div class="spec-label">材质</div><div class="spec-value">${item.material || "空白"}</div></div>
          <div class="spec"><div class="spec-label">颜色</div><div class="spec-value">${item.color || "空白"}</div></div>
          <div class="spec"><div class="spec-label">尺寸</div><div class="spec-value">${item.size || "空白"}</div></div>
          <div class="spec"><div class="spec-label">功能</div><div class="spec-value">${item.function || "空白"}</div></div>
        </div>
        <details class="fold">
          <summary>展开来源说明与备注</summary>
          <div class="source-row">
            <span class="source-pill">价格来源：${item.price_source}</span>
            <span class="source-pill">主图来源：${item.image_source}</span>
            <span class="source-pill">置信度：${item.source_confidence}</span>
          </div>
          <div class="notes" style="margin-top:10px">${item.notes}</div>
        </details>
      </div>
    </article>
  `;
}

function renderCardCollection(container, items) {
  if (!container) return;
  container.innerHTML = items.map(createProductCardMarkup).join("") || `<div class="hint">当前筛选没有命中商品。</div>`;
  container.querySelectorAll(".product-card").forEach(card => {
    card.addEventListener("click", () => {
      state.selectedId = Number(card.dataset.id);
      render();
    });
  });
}

function renderCards(data) {
  const previewItems = data.slice(0, CARD_PREVIEW_LIMIT);
  const remainingItems = data.slice(CARD_PREVIEW_LIMIT);
  const remainingCount = remainingItems.length;
  const hasMore = remainingCount > 0;

  if (!hasMore) {
    state.cardDisplayMode = "preview";
    state.cardsMorePage = 1;
  }

  els.cardCount.textContent =
    state.cardDisplayMode === "more" && hasMore
      ? `预览 ${previewItems.length} 条 / 共 ${data.length} 条`
      : `当前展示 ${previewItems.length} 条 / 共 ${data.length} 条`;

  if (els.openMoreCards) {
    els.openMoreCards.hidden = !hasMore;
    els.openMoreCards.textContent = hasMore ? `还有更多（${remainingCount}）` : "还有更多";
  }

  renderCardCollection(els.cards, previewItems);

  if (!els.productCardMoreSection || !els.cardsMore || !els.cardsMoreCount || !els.cardsMorePager) {
    return;
  }

  const showMoreSection = state.cardDisplayMode === "more" && hasMore;
  els.productCardMoreSection.hidden = !showMoreSection;
  if (!showMoreSection) {
    els.cardsMore.innerHTML = "";
    els.cardsMoreCount.textContent = "";
    els.cardsMorePager.innerHTML = "";
    return;
  }

  const totalPages = Math.max(1, Math.ceil(remainingCount / CARD_MORE_PAGE_SIZE));
  const currentPage = Math.min(Math.max(state.cardsMorePage, 1), totalPages);
  state.cardsMorePage = currentPage;
  const start = (currentPage - 1) * CARD_MORE_PAGE_SIZE;
  const end = start + CARD_MORE_PAGE_SIZE;
  const pageItems = remainingItems.slice(start, end);

  els.cardsMoreCount.textContent = `第 ${currentPage} / ${totalPages} 页 · 剩余 ${remainingCount} 条`;
  renderCardCollection(els.cardsMore, pageItems);

  const hasPrev = currentPage > 1;
  const hasNext = currentPage < totalPages;
  els.cardsMorePager.innerHTML = `
    <button class="button secondary" id="cardsMorePrev" type="button" ${hasPrev ? "" : "disabled"}>上一页</button>
    <span class="compact-count">当前页展示 ${pageItems.length} 条</span>
    <button class="button secondary" id="cardsMoreNext" type="button" ${hasNext ? "" : "disabled"}>下一页</button>
  `;

  els.cardsMorePager.querySelector("#cardsMorePrev")?.addEventListener("click", () => {
    if (state.cardsMorePage > 1) {
      state.cardsMorePage -= 1;
      render();
      els.productCardMoreSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  els.cardsMorePager.querySelector("#cardsMoreNext")?.addEventListener("click", () => {
    if (state.cardsMorePage < totalPages) {
      state.cardsMorePage += 1;
      render();
      els.productCardMoreSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

function pruneCompareSelection() {
  const validIds = new Set(records.map(item => Number(item.id)));
  state.compareSelection = state.compareSelection.filter(id => validIds.has(Number(id)));
}

function toggleCompareSelection(id, checked) {
  const numericId = Number(id);
  const exists = state.compareSelection.includes(numericId);
  if (checked) {
    if (exists) return true;
    if (state.compareSelection.length >= 3) {
      alert("最多选择 3 个商品进行对比。");
      return false;
    }
    state.compareSelection = [...state.compareSelection, numericId];
    return true;
  }
  if (!exists) return true;
  state.compareSelection = state.compareSelection.filter(item => item !== numericId);
  return true;
}

function clearCompareSelectionState() {
  state.compareSelection = [];
}

function getComparedRecords() {
  const idSet = new Set(state.compareSelection.map(Number));
  return records.filter(item => idSet.has(Number(item.id))).slice(0, 3);
}

function renderCompareControls() {
  const count = state.compareSelection.length;
  if (els.compareSelectionCount) {
    els.compareSelectionCount.textContent = `已选 ${count} 项`;
  }
  if (els.openCompareModal) {
    els.openCompareModal.disabled = count < 2;
  }
}

function renderCompareModal() {
  if (!els.compareModal || !els.compareTable) return;
  const compared = getComparedRecords();
  const canCompare = compared.length >= 2 && compared.length <= 3;
  els.compareModal.hidden = !state.compareModalOpen;
  if (!state.compareModalOpen) return;

  if (!canCompare) {
    state.compareModalOpen = false;
    els.compareModal.hidden = true;
    return;
  }

  const fields = [
    ["产品名称", item => displayValue(item.product_title)],
    ["品牌", item => displayValue(item.brand)],
    ["店铺", item => displayValue(item.shop_name)],
    ["当前价格", item => formatPrice(item.price) || "-"],
    ["优惠后价格", item => formatPrice(item.discount_price || item.price) || "-"],
    ["优惠前价格", item => formatPrice(item.original_price) || "-"],
    ["主图", item => (item.main_image_url ? `<img class="compare-image" src="${item.main_image_url}" alt="${displayValue(item.product_title)}">` : "-")],
    ["材质", item => displayValue(item.material)],
    ["风格", item => displayValue(item.style)],
    ["颜色", item => displayValue(item.color)],
    ["尺寸", item => displayValue(item.size)],
    ["功能", item => displayValue(item.function)],
    ["产品网址", item => {
      const href = resolveProductHref(item.product_url);
      return href ? `<a href="${href}" target="_blank" rel="noreferrer">打开链接</a>` : "-";
    }],
    ["补强状态", item => displayValue(item.enrichmentStatus)]
  ];

  if (els.compareModalSummary) {
    els.compareModalSummary.textContent = `当前对比 ${compared.length} 个商品（最多 3 个）`;
  }

  const headerCells = compared.map(item => `<th>${displayValue(item.product_title)}</th>`).join("");
  const bodyRows = fields
    .map(([label, valueGetter]) => {
      const values = compared.map(item => `<td>${valueGetter(item)}</td>`).join("");
      return `<tr><th>${label}</th>${values}</tr>`;
    })
    .join("");

  els.compareTable.innerHTML = `
    <thead>
      <tr>
        <th>对比项目</th>
        ${headerCells}
      </tr>
    </thead>
    <tbody>
      ${bodyRows}
    </tbody>
  `;
}

function renderTable(data) {
  els.tableCount.textContent = `当前展示 ${data.length} 条`;
  els.tableBody.innerHTML = data
    .map(item => {
      const productHref = resolveProductHref(item.product_url);
      const checked = state.compareSelection.includes(Number(item.id)) ? "checked" : "";
      return `
        <tr data-row-id="${item.id}">
          <td><input class="compare-checkbox" type="checkbox" data-id="${item.id}" ${checked}></td>
          <td>${productHref ? `<a href="${productHref}" target="_blank" rel="noreferrer">${item.product_title}</a>` : item.product_title || "空白"}${item.external_imported ? `<div class="external-row" style="margin-top:6px">外部资料</div>` : ""}</td>
          <td>${productHref ? `<a href="${productHref}" target="_blank" rel="noreferrer">打开链接</a>` : "空白"}</td>
          <td>${item.brand}</td>
          <td>${item.shop_name}</td>
          <td class="price-col">${formatPrice(item.price) || "-"}</td>
          <td class="price-col">${formatPrice(item.discount_price || item.price) || "-"}</td>
          <td class="price-col">${formatPrice(item.original_price) || "-"}</td>
          <td>${item.price_source}</td>
          <td>${item.main_image_url ? "已补原图地址" : item.main_image_hint || "待补"}</td>
          <td>${item.material || "空白"}</td>
          <td>${item.color || "空白"}</td>
          <td>${item.size || "空白"}</td>
          <td>${item.function || "空白"}</td>
          <td>${item.page_number}</td>
          <td>${item.rank_on_page}</td>
          <td>${item.enrichmentStatus}</td>
        </tr>
      `;
    })
    .join("");

  els.tableBody.querySelectorAll(".compare-checkbox").forEach(checkbox => {
    checkbox.addEventListener("change", event => {
      const id = Number(event.target.dataset.id);
      const allowed = toggleCompareSelection(id, event.target.checked);
      if (!allowed) {
        event.target.checked = false;
      }
      renderCompareControls();
      if (state.compareModalOpen) {
        renderCompareModal();
      }
    });
  });
}

function applyImportedFieldPresentation(data) {
  const itemById = new Map(data.map(item => [Number(item.id), item]));

  const table = els.tableBody?.closest("table");
  const headRow = table?.querySelector("thead tr");
  if (headRow && !headRow.querySelector('[data-col="style"]')) {
    const materialHead = headRow.children[10];
    const styleHead = document.createElement("th");
    styleHead.setAttribute("data-col", "style");
      styleHead.textContent = "风格";
    if (materialHead?.nextSibling) {
      headRow.insertBefore(styleHead, materialHead.nextSibling);
    } else {
      headRow.appendChild(styleHead);
    }
  }

  els.tableBody?.querySelectorAll("tr").forEach((row, index) => {
    const item = data[index];
    if (!item) return;
    let styleCell = row.querySelector('[data-col="style"]');
    if (!styleCell) {
      const materialCell = row.children[10];
      styleCell = document.createElement("td");
      styleCell.setAttribute("data-col", "style");
      if (materialCell?.nextSibling) {
        row.insertBefore(styleCell, materialCell.nextSibling);
      } else {
        row.appendChild(styleCell);
      }
    }
    styleCell.textContent = item.style || "空白";
  });

  els.cards?.querySelectorAll(".product-card").forEach(card => {
    const item = itemById.get(Number(card.dataset.id));
    if (!item) return;
    const specGrid = card.querySelector(".spec-grid");
    if (!specGrid) return;
    let styleSpec = specGrid.querySelector('[data-field="style"]');
    if (!styleSpec) {
      styleSpec = document.createElement("div");
      styleSpec.className = "spec";
      styleSpec.setAttribute("data-field", "style");
      styleSpec.innerHTML = `<div class="spec-label">风格</div><div class="spec-value"></div>`;
      const materialSpec = specGrid.children[0];
      if (materialSpec?.nextSibling) {
        specGrid.insertBefore(styleSpec, materialSpec.nextSibling);
      } else {
        specGrid.appendChild(styleSpec);
      }
    }
    const value = styleSpec.querySelector(".spec-value");
    if (value) value.textContent = item.style || "空白";
  });

  const selected = data.find(item => item.id === state.selectedId) || data[0] || records[0];
  const detailColumns = els.detailInspector?.querySelector(".detail-columns");
  if (detailColumns && selected) {
    let styleBox = detailColumns.querySelector('[data-field="style"]');
    if (!styleBox) {
      styleBox = document.createElement("div");
      styleBox.className = "detail-box";
      styleBox.setAttribute("data-field", "style");
      styleBox.innerHTML = `<h3>风格</h3><p></p>`;
      const materialBox = detailColumns.children[0];
      if (materialBox?.nextSibling) {
        detailColumns.insertBefore(styleBox, materialBox.nextSibling);
      } else {
        detailColumns.appendChild(styleBox);
      }
    }
    const value = styleBox.querySelector("p");
    if (value) value.textContent = selected.style || "空白";
  }
}

function renderRunStatus() {
  els.runStatus.innerHTML = state.run.summary;
}

function resetProductTableData() {
  state.compareModalOpen = false;
  clearCompareSelectionState();
  clearImportedRecords();
  const rebuilt = loadBaselineRecords().map((item, index) => computeDerived(item, index));
  records.splice(0, records.length, ...rebuilt);
  state.selectedId = records[0]?.id ?? 0;
  refreshFilterOptions();
  els.externalImportStatus.textContent = "已清空外部补充资料，产品明细表已恢复到当前基准采集结果。";
}

function clearExternalImportedDataOnly() {
  state.compareModalOpen = false;
  clearCompareSelectionState();
  clearImportedRecords();
  const rebuilt = loadBaselineRecords().map((item, index) => computeDerived(item, index));
  records.splice(0, records.length, ...rebuilt);
  state.selectedId = records[0]?.id ?? 0;
  refreshFilterOptions();
  els.externalImportStatus.textContent = "已清除外部资料补充，当前仅保留应用内基准采集结果。";
}

function clearJobPolling() {
  if (state.jobPollTimer) {
    clearTimeout(state.jobPollTimer);
    state.jobPollTimer = null;
  }
}

async function pollJobStatus(jobId) {
  if (!serviceMode || !jobId) return;

  clearJobPolling();

  try {
    const payload = await fetchJson(`/api/collect-status?jobId=${encodeURIComponent(jobId)}`);
    const statusInfo = payload.status || {};

    if (statusInfo.status === "completed" && payload.result) {
      state.run.status = "done";
      state.run.summary = `Chrome 采集任务已完成。<br>任务编号：<strong>${jobId}</strong><br>状态：${statusInfo.status}<br>更新时间：${statusInfo.updatedAt || "未知"}<br>${statusInfo.message || "结果已回写到任务目录。"}<br>返回记录：<strong>${(payload.result.records || []).length}</strong> 条`;
      state.activeJobId = "";
      render();
      return;
    }

    if (statusInfo.status === "failed") {
      state.run.status = "warn";
      state.run.summary = `Chrome 采集任务失败。<br>任务编号：<strong>${jobId}</strong><br>${statusInfo.message || "执行器回写了失败状态。"}<br>更新时间：${statusInfo.updatedAt || "未知"}`;
      state.activeJobId = "";
      render();
      return;
    }

    state.run.status = "active";
    state.run.summary = `Chrome 采集任务已排队。<br>任务编号：<strong>${jobId}</strong><br>当前状态：${statusInfo.status || "queued"}<br>${statusInfo.message || "等待执行器接手。"}<br>页面会自动轮询最新状态。`;
    render();
    state.jobPollTimer = setTimeout(() => pollJobStatus(jobId), 4000);
  } catch (error) {
    state.run.status = "warn";
    state.run.summary = `读取 Chrome 任务状态失败。<br>任务编号：<strong>${jobId}</strong><br>失败原因：${error.message}`;
    render();
  }
}

function downloadCsv_legacyDup(data) {
  const headers = ["平台", "关键词", "商品名称", "品牌", "店铺", "当前价格", "价格来源", "主图状态", "材质", "颜色", "尺寸", "功能", "页码", "页内排名", "补强状态", "商品链接"];
  const rows = data.map(item => [
    state.config.platform || item.platform,
    state.config.keyword || item.keyword,
    item.product_title,
    item.brand,
    item.shop_name,
    item.price,
    item.price_source,
    item.main_image_url || item.main_image_hint,
    item.material,
    item.color,
    item.size,
    item.function,
    item.page_number,
    item.rank_on_page,
    item.enrichmentStatus,
    item.product_url
  ]);

  const contextRows = state.config.targetUrl ? [["采集目标网址", state.config.targetUrl]] : [];
  const csv = [...contextRows, headers, ...rows]
    .map(row => row.map(value => `"${String(value || "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "minhua-ai-dashboard.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function parseCsvText(text) {
  const rows = [];
  let current = "";
  let row = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(current);
      if (row.some(cell => String(cell).trim() !== "")) rows.push(row);
      row = [];
      current = "";
      continue;
    }

    current += char;
  }

  row.push(current);
  if (row.some(cell => String(cell).trim() !== "")) rows.push(row);
  return rows;
}

function convertCsvRowsToObjects(rows) {
  if (!rows.length) return [];
  const headers = rows[0].map(value => String(value || "").trim().replace(/^\ufeff/, ""));
  return rows.slice(1).map(values => {
    const item = {};
    headers.forEach((header, index) => {
      item[header] = values[index] ?? "";
    });
    return item;
  });
}

async function importExternalDataFile(file) {
  if (!file) return;

  const text = await file.text();
  let rawItems = [];

  if (file.name.toLowerCase().endsWith(".json")) {
    const payload = JSON.parse(text);
    rawItems = Array.isArray(payload) ? payload : Array.isArray(payload.records) ? payload.records : [];
  } else if (file.name.toLowerCase().endsWith(".csv")) {
    rawItems = convertCsvRowsToObjects(parseCsvText(text));
  } else {
    throw new Error("仅支持 JSON 或 CSV 文件");
  }

  if (!rawItems.length) {
    throw new Error("文件里没有可导入的数据记录");
  }

  const imported = rawItems.map(item => {
    const source = item || {};
    const canonical = {
      ...source,
      product_title:
        source.product_title ??
        source.product_name ??
        source.name ??
        source.title ??
        source["商品名称(产品名称)"] ??
        source["商品名称"] ??
        source["产品名称"] ??
        source["标题"] ??
        source["产品简称"] ??
        source["原始标题"] ??
        "",
      style:
        source.style ??
        source.product_style ??
        source.design_style ??
        source["风格"] ??
        source["产品风格"] ??
        source["设计风格"] ??
        "",
      price:
        source.price ??
        source.discount_price ??
        source["优惠后价格"] ??
        source["当前价格"] ??
        source["价格"] ??
        "",
      discount_price:
        source.discount_price ??
        source.price ??
        source["优惠后价格"] ??
        source["当前价格"] ??
        source["价格"] ??
        "",
      original_price:
        source.original_price ??
        source["优惠前价格"] ??
        "",
      product_url:
        source.product_url ??
        source.url ??
        source.link ??
        source["链接"] ??
        source["产品网址"] ??
        source["商品链接"] ??
        source["产品链接"] ??
        source["商品网址"] ??
        source["详情链接"] ??
        source["商品页链接"] ??
        source["网址链接"] ??
        source["网址"] ??
        "",
      color:
        source.color ??
        source["颜色"] ??
        "",
      material:
        source.material ??
        source["材质"] ??
        "",
      size:
        source.size ??
        source["标题尺寸"] ??
        source["组合/规格"] ??
        source["尺寸"] ??
        "",
      function:
        source.function ??
        source["功能/配置"] ??
        source["功能"] ??
        "",
      notes:
        source.notes ??
        source["备注"] ??
        source["原始标题"] ??
        "",
      specification:
        source.specification ??
        source["组合/规格"] ??
        "",
      original_title:
        source.original_title ??
        source["原始标题"] ??
        ""
    };

    const normalized = normalizeExternalRecord(canonical, file.name);
    return {
      ...normalized,
      product_title: canonical.product_title || normalized.product_title,
      price: canonical.price || normalized.price || "",
      discount_price: canonical.discount_price || normalized.discount_price || canonical.price || normalized.price || "",
      original_price: canonical.original_price || normalized.original_price || "",
      color: canonical.color || normalized.color || "",
      material: canonical.material || normalized.material || "",
      size: canonical.size || normalized.size || "",
      specification: canonical.specification || normalized.specification || "",
      style: canonical.style || normalized.style || "",
      function: canonical.function || normalized.function || "",
      notes: canonical.notes || normalized.notes || "",
      original_title: canonical.original_title || normalized.original_title || ""
    };
  });
  const currentRecords = records.map(item => ({ ...item }));
  let alignedCount = 0;

  for (const item of imported) {
    if (findAlignedRecordIndex(currentRecords, item) >= 0) {
      alignedCount += 1;
    }
  }

  const appendedCount = imported.length - alignedCount;
  const existingImported = loadImportedRecords();
  const mergedImported = applyImportedSupplements(existingImported, imported);
  saveImportedRecords(mergedImported);
  replaceRecords(records.map(item => ({ ...item })));

  els.externalImportStatus.innerHTML = `已导入外部资料：<strong>${file.name}</strong><br>成功对齐：${alignedCount} 条，新增记录：${appendedCount} 条。外部资料已自动与应用数据对齐，并以明显标识显示。`;
}

function triggerExternalDataPicker() {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".json,.csv";
  picker.style.position = "fixed";
  picker.style.left = "-9999px";
  picker.style.top = "0";

  picker.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    try {
      if (!file) return;
      await handleExternalDataFile(file);
    } finally {
      picker.remove();
    }
  });

  document.body.appendChild(picker);

  if (typeof picker.showPicker === "function") {
    picker.showPicker();
  } else {
    picker.click();
  }
}

async function handleExternalDataFile(file) {
  if (!file) return;
  try {
    await importExternalDataFile(file);
    render();
  } catch (error) {
    els.externalImportStatus.textContent = `导入失败：${error.message}`;
  }
}

function setImportDropzoneState(active) {
  if (!els.importDropzone) return;
  els.importDropzone.classList.toggle("active", Boolean(active));
}

function normalizeImportLayout() {
  return;
}

function updateFiltersCollapseUI() {
  if (!els.filtersPanel || !els.toggleFiltersPanel) return;
  els.filtersPanel.classList.toggle("collapsed", Boolean(state.filtersCollapsed));
  els.toggleFiltersPanel.textContent = state.filtersCollapsed ? "展开筛选条件" : "收起筛选条件";
  els.toggleFiltersPanel.setAttribute("aria-expanded", state.filtersCollapsed ? "false" : "true");
}

function render() {
  const data = filterData();
  pruneCompareSelection();
  renderViewSwitch();
  updateFiltersCollapseUI();
  updateExecutionModeUI();
  buildHeroMeta();
  buildLegend();
  applyCleanCopyOverrides();
  renderRunStatus();
  renderStats(data);
  renderStoreList(data);
  renderInsights(data);
  renderDetailInspector(data);
  renderCards(data);
  renderTable(data);
  renderCompareControls();
  renderCompareModal();
  applyImportedFieldPresentation(data);
  renderAnalysisPage(data);
}

async function startSearchRunLegacy() {
  applyConfigFromInputs();
  clearJobPolling();

  if (!state.config.targetUrl) {
    state.run.status = "warn";
    state.run.summary = "未发起采集任务。请先填写“采集目标网址”，系统才会按筛选条件执行采集。";
    render();
    return;
  }

  state.run.started = true;
  state.run.status = "active";
  state.run.startedAt = new Date().toLocaleString("zh-CN");
  state.run.summary = `正在执行采集任务...<br>目标网址：<strong>${state.config.targetUrl}</strong><br>执行模式：<strong>${state.config.executionMode === "chrome" ? "Chrome 已登录网页" : "本地页面直连"}</strong><br>采集条件：${state.config.platform} / ${state.config.keyword}${state.config.secondaryKeyword ? ` / ${state.config.secondaryKeyword}` : ""} / ${state.config.scope}<br>单次采集数量：<strong>${state.config.limit} 条</strong><br>启动时间：${state.run.startedAt}`;
  render();

  if (!serviceMode) {
    state.run.status = "warn";
    state.run.summary = `当前页面不是本地服务模式，无法真正请求目标网址。<br>请使用 <strong>http://127.0.0.1:8787/</strong> 打开后再执行采集。`;
    render();
    return;
  }

  try {
    const query = new URLSearchParams({
      targetUrl: state.config.targetUrl,
      executionMode: state.config.executionMode,
      platform: state.config.platform,
      keyword: state.config.keyword,
      secondaryKeyword: state.config.secondaryKeyword || "",
      scope: state.config.scope,
      limit: String(state.config.limit)
    });

    const payload = await fetchJson(`/api/collect?${query.toString()}`);

    if (payload.queued && payload.jobId) {
      state.activeJobId = payload.jobId;
      state.run.status = "active";
      state.run.summary = `Chrome 采集任务已排队。<br>任务编号：<strong>${payload.jobId}</strong><br>目标网址：<strong>${payload.targetUrl}</strong><br>当前状态：${payload.status}<br>${payload.statusMessage}<br>任务文件：${payload.jobRequestFile}`;
      render();
      pollJobStatus(payload.jobId);
      return;
    }

    if (Array.isArray(payload.records) && payload.records.length) {
      replaceRecords(payload.records, { saveBaseline: true });
    }

    state.run.status = "done";
    state.run.summary = `已执行采集任务。<br>目标网址：<strong>${payload.targetUrl}</strong><br>执行模式：<strong>${payload.executionMode === "html" ? "本地页面直连" : "Chrome 已登录网页"}</strong><br>页面类型：${payload.mode === "product" ? "商品页" : "列表页 / 搜索页"}<br>页面标题：${payload.title || "未识别"}<br>采集到商品链接：<strong>${payload.productCount}</strong> 条<br>采集到候选图片：<strong>${payload.imageCandidateCount}</strong> 条<br>单次采集上限：<strong>${payload.limit}</strong> 条<br>采集时间：${payload.collectedAt}<br>${payload.textPreview ? `页面摘要：${payload.textPreview}` : ""}`;
  } catch (error) {
    state.run.status = "warn";
    state.run.summary = `采集任务执行失败。<br>目标网址：<strong>${state.config.targetUrl}</strong><br>失败原因：${error.message}<br>请确认目标网址可访问，且本地服务已按最新脚本重启。`;
  }

  render();
}

async function startSearchRun() {
  applyConfigFromInputs();
  clearJobPolling();

  const isApiMode = state.config.executionMode === "api";

  if (isApiMode) {
    if (!state.config.apiEndpoint) {
      state.run.status = "warn";
      state.run.summary = "未发起 API 导入任务。请先填写 API 端口地址，再开始导入。";
      render();
      return;
    }
  } else if (!state.config.targetUrl) {
    state.run.status = "warn";
    state.run.summary = "未发起采集任务。请先填写采集目标网址。";
    render();
    return;
  }

  state.run.started = true;
  state.run.status = "active";
  state.run.startedAt = new Date().toLocaleString("zh-CN");
  state.run.summary = isApiMode
    ? `正在执行 API 导入任务...<br>API 端口：<strong>${state.config.apiEndpoint}</strong><br>请求方式：<strong>${state.config.apiMethod}</strong><br>数据路径：${state.config.apiDataPath || "自动识别"}<br>导入条件：${state.config.platform} / ${state.config.keyword}${state.config.secondaryKeyword ? ` / ${state.config.secondaryKeyword}` : ""} / ${state.config.scope}<br>单次导入上限：<strong>${state.config.limit} 条</strong><br>启动时间：${state.run.startedAt}`
    : `正在执行采集任务...<br>目标网址：<strong>${state.config.targetUrl}</strong><br>执行模式：<strong>${state.config.executionMode === "chrome" ? "Chrome 已登录网页" : "本地页面直连"}</strong><br>采集条件：${state.config.platform} / ${state.config.keyword}${state.config.secondaryKeyword ? ` / ${state.config.secondaryKeyword}` : ""} / ${state.config.scope}<br>单次采集数量：<strong>${state.config.limit} 条</strong><br>启动时间：${state.run.startedAt}`;
  render();

  if (!serviceMode) {
    state.run.status = "warn";
    state.run.summary = "当前页面不是本地服务模式，无法发起采集或 API 代理请求。请使用 http://127.0.0.1:8787/ 打开。";
    render();
    return;
  }

  try {
    if (isApiMode) {
      const payload = await fetchJson("/api/import-from-api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          apiUrl: state.config.apiEndpoint,
          method: state.config.apiMethod,
          dataPath: state.config.apiDataPath,
          authToken: state.config.apiAuthToken,
          headers: parseApiHeadersInput(state.config.apiHeaders),
          platform: state.config.platform,
          keyword: state.config.keyword,
          secondaryKeyword: state.config.secondaryKeyword,
          scope: state.config.scope,
          limit: state.config.limit
        })
      });

      if (Array.isArray(payload.records) && payload.records.length) {
        replaceRecords(payload.records, { saveBaseline: true });
      }

      state.run.status = "done";
      state.run.summary = `API 导入任务已完成。<br>接口地址：<strong>${payload.apiUrl}</strong><br>请求方式：<strong>${payload.method}</strong><br>数据路径：${payload.dataPath || "自动识别"}<br>导入记录：<strong>${payload.recordCount}</strong> 条<br>原始返回项：<strong>${payload.sourceCount}</strong> 条<br>完成时间：${payload.importedAt}`;
      render();
      return;
    }

    const query = new URLSearchParams({
      targetUrl: state.config.targetUrl,
      executionMode: state.config.executionMode,
      platform: state.config.platform,
      keyword: state.config.keyword,
      secondaryKeyword: state.config.secondaryKeyword || "",
      scope: state.config.scope,
      limit: String(state.config.limit)
    });

    const payload = await fetchJson(`/api/collect?${query.toString()}`);

    if (payload.queued && payload.jobId) {
      state.activeJobId = payload.jobId;
      state.run.status = "active";
      state.run.summary = `Chrome 采集任务已排队。<br>任务编号：<strong>${payload.jobId}</strong><br>目标网址：<strong>${payload.targetUrl}</strong><br>当前状态：${payload.status}<br>${payload.statusMessage}<br>任务文件：${payload.jobRequestFile}`;
      render();
      pollJobStatus(payload.jobId);
      return;
    }

    if (Array.isArray(payload.records) && payload.records.length) {
      replaceRecords(payload.records, { saveBaseline: true });
    }

    state.run.status = "done";
    state.run.summary = `采集任务已完成。<br>目标网址：<strong>${payload.targetUrl}</strong><br>执行模式：<strong>${payload.executionMode === "html" ? "本地页面直连" : "Chrome 已登录网页"}</strong><br>页面类型：${payload.mode === "product" ? "商品页" : "列表页 / 搜索页"}<br>页面标题：${payload.title || "未识别"}<br>采集到商品链接：<strong>${payload.productCount}</strong> 条<br>采集到候选图片：<strong>${payload.imageCandidateCount}</strong> 条<br>单次采集上限：<strong>${payload.limit}</strong> 条<br>采集时间：${payload.collectedAt}<br>${payload.textPreview ? `页面摘要：${payload.textPreview}` : ""}`;
  } catch (error) {
    state.run.status = "warn";
    state.run.summary = isApiMode
      ? `API 导入任务执行失败。<br>接口地址：<strong>${state.config.apiEndpoint}</strong><br>失败原因：${error.message}`
      : `采集任务执行失败。<br>目标网址：<strong>${state.config.targetUrl}</strong><br>失败原因：${error.message}`;
  }

  render();
}

function rebuildRecordsFromCurrent(items) {
  const next = items.map((item, index) => computeDerived(item, index));
  records.splice(0, records.length, ...next);
  state.selectedId = records.find(item => item.id === state.selectedId)?.id ?? records[0]?.id ?? 0;
  persistRecords();
  saveBaselineRecords(records.filter(item => !item.external_imported).map(item => stripExternalMetadata(item)));
  saveImportedRecords(records.filter(item => item.external_imported).map(item => ({ ...item })));
  refreshFilterOptions();
}

async function enrichCurrentRecordsByProductUrls() {
  if (!serviceMode) {
    state.run.status = "warn";
    state.run.summary = "当前页面不是本地服务模式，无法按产品网址批量补抓价格和主图。请使用 http://127.0.0.1:8787/ 打开。";
    render();
    return;
  }

  const targets = filterData()
    .filter(item => item.product_url && (!item.price || !item.main_image_url))
    .slice(0, Math.max(1, Math.min(100, Number(state.config.limit) || 50)))
    .map(item => ({
      product_url: item.product_url,
      platform: item.platform || state.config.platform,
      keyword: item.keyword || state.config.keyword,
      secondaryKeyword: item.secondary_keyword || state.config.secondaryKeyword || "",
      page_number: item.page_number || "",
      rank_on_page: item.rank_on_page || ""
    }));

  if (!targets.length) {
    state.run.status = "done";
    state.run.summary = "当前筛选结果里，没有需要按产品网址补抓价格或主图的记录。";
    render();
    return;
  }

  state.run.status = "active";
  state.run.summary = `正在按产品网址批量补抓价格/主图...<br>目标记录：<strong>${targets.length}</strong> 条`;
  render();

  try {
    const payload = await fetchJson("/api/enrich-records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        limit: targets.length,
        platform: state.config.platform,
        keyword: state.config.keyword,
        secondaryKeyword: state.config.secondaryKeyword || "",
        records: targets
      })
    });

    const next = records.map(item => ({ ...item }));
    for (const incoming of payload.records || []) {
      const existingIndex = findAlignedRecordIndex(next, incoming);
      if (existingIndex >= 0) {
        next[existingIndex] = computeDerived(mergeRecordData(next[existingIndex], incoming), next[existingIndex].id);
      }
    }

    rebuildRecordsFromCurrent(next);
    state.run.status = "done";
    state.run.summary = `按产品网址补抓已完成。<br>请求记录：<strong>${payload.requested || targets.length}</strong> 条<br>成功回填：<strong>${payload.enriched || 0}</strong> 条<br>完成时间：${payload.processedAt || new Date().toISOString()}`;
  } catch (error) {
    state.run.status = "warn";
    state.run.summary = `按产品网址补抓失败。<br>失败原因：${error.message}`;
  }

  render();
}

function resetFilters() {
  clearJobPolling();
  state.query = "";
  state.page = "all";
  state.store = "all";
  state.priceStatus = "all";
  state.quickTag = "all";
  state.selectedId = records[0]?.id ?? 0;
  state.imageTargetUrl = "";
  state.activeJobId = "";
  state.cardDisplayMode = "preview";
  state.cardsMorePage = 1;
  state.compareModalOpen = false;
  clearCompareSelectionState();
  state.run = {
    started: false,
    status: "idle",
    startedAt: "",
    summary: CLEAN_DEFAULT_RUN_SUMMARY
  };

  els.keywordSearch.value = "";
  els.pageFilter.value = "all";
  els.storeFilter.value = "all";
  els.priceFilter.value = "all";
  syncInputsFromState();
  buildQuickTags();
  render();
}

function bindEvents() {
  els.viewDashboard?.addEventListener("click", () => {
    state.view = "dashboard";
    render();
  });

  els.viewAnalysis?.addEventListener("click", () => {
    state.view = "analysis";
    render();
  });

  els.toggleFiltersPanel?.addEventListener("click", () => {
    state.filtersCollapsed = !state.filtersCollapsed;
    render();
  });

  els.openCompareModal?.addEventListener("click", () => {
    if (state.compareSelection.length < 2) return;
    state.compareModalOpen = true;
    renderCompareModal();
  });

  els.closeCompareModal?.addEventListener("click", () => {
    state.compareModalOpen = false;
    renderCompareModal();
  });

  els.compareModalBackdrop?.addEventListener("click", () => {
    state.compareModalOpen = false;
    renderCompareModal();
  });

  els.clearCompareSelection?.addEventListener("click", () => {
    clearCompareSelectionState();
    state.compareModalOpen = false;
    render();
  });

  els.compareModalClear?.addEventListener("click", () => {
    clearCompareSelectionState();
    state.compareModalOpen = false;
    render();
  });

  els.openMoreCards?.addEventListener("click", event => {
    event.preventDefault();
    state.cardDisplayMode = "more";
    state.cardsMorePage = 1;
    render();
    els.productCardMoreSection?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  els.closeMoreCards?.addEventListener("click", () => {
    state.cardDisplayMode = "preview";
    state.cardsMorePage = 1;
    render();
    els.cards?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  els.applyConfig.addEventListener("click", () => {
    applyConfigFromInputs();
    buildHeroMeta();
    render();
  });

  els.executionModeInput?.addEventListener("change", event => {
    state.config.executionMode = event.target.value || DEFAULT_CONFIG.executionMode;
    updateExecutionModeUI();
    buildHeroMeta();
    render();
  });

  els.startSearch.addEventListener("click", () => {
    startSearchRun();
  });

  els.enrichByProductUrls?.addEventListener("click", () => {
    enrichCurrentRecordsByProductUrls();
  });

  els.keywordSearch.addEventListener("input", event => {
    state.query = event.target.value;
    render();
  });

  els.pageFilter.addEventListener("change", event => {
    state.page = event.target.value;
    render();
  });

  els.storeFilter.addEventListener("change", event => {
    state.store = event.target.value;
    render();
  });

  els.priceFilter.addEventListener("change", event => {
    state.priceStatus = event.target.value;
    render();
  });

  els.exportCsv.addEventListener("click", () => {
    downloadCsv(filterData());
  });

  els.importExternalData.addEventListener("click", () => {
    triggerExternalDataPicker();
  });

  els.importDropzone?.addEventListener("click", () => {
    triggerExternalDataPicker();
  });

  els.importDropzone?.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      triggerExternalDataPicker();
    }
  });

  ["dragenter", "dragover"].forEach(eventName => {
    els.importDropzone?.addEventListener(eventName, event => {
      event.preventDefault();
      setImportDropzoneState(true);
    });
  });

  ["dragleave", "dragend"].forEach(eventName => {
    els.importDropzone?.addEventListener(eventName, () => {
      setImportDropzoneState(false);
    });
  });

  els.importDropzone?.addEventListener("drop", async event => {
    event.preventDefault();
    setImportDropzoneState(false);
    const file = event.dataTransfer?.files?.[0];
    await handleExternalDataFile(file);
  });

  els.importDropzone?.addEventListener("paste", async event => {
    const file = [...(event.clipboardData?.files || [])][0];
    if (!file) return;
    event.preventDefault();
    await handleExternalDataFile(file);
  });

  els.externalDataFile.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await handleExternalDataFile(file);
    } catch (error) {
      els.externalImportStatus.textContent = `导入失败：${error.message}`;
    } finally {
      els.externalDataFile.value = "";
    }
  });

  els.resetFilters.addEventListener("click", () => {
    resetFilters();
  });

  els.clearExternalImportedData?.addEventListener("click", () => {
    clearExternalImportedDataOnly();
    render();
  });

  els.clearExternalImportedDataTop?.addEventListener("click", () => {
    clearExternalImportedDataOnly();
    render();
  });

  els.resetProductTable?.addEventListener("click", () => {
    resetProductTableData();
    render();
  });
}

function applyImportedSupplements(baseRecords, importedRecords) {
  const merged = baseRecords.map(item => ({ ...item }));

  for (const incoming of importedRecords) {
    const normalizedIncoming = normalizeExternalRecord(incoming, incoming.external_source_name || "外部资料");
    normalizedIncoming.style =
      incoming?.style ??
      incoming?.product_style ??
      incoming?.design_style ??
      incoming?.["风格"] ??
      incoming?.["产品风格"] ??
      incoming?.["设计风格"] ??
      normalizedIncoming.style ??
      "";
    normalizedIncoming.discount_price =
      incoming?.discount_price ??
      incoming?.["优惠后价格"] ??
      normalizedIncoming.discount_price ??
      normalizedIncoming.price ??
      "";
    normalizedIncoming.original_price =
      incoming?.original_price ??
      incoming?.["优惠前价格"] ??
      normalizedIncoming.original_price ??
      "";

    const existingIndex = findAlignedRecordIndex(merged, normalizedIncoming);

    if (existingIndex >= 0) {
      merged[existingIndex] = mergeRecordData(merged[existingIndex], normalizedIncoming);
    } else {
      merged.push(normalizedIncoming);
    }
  }

  return merged;
}

function downloadCsv(data) {
  const headers = ["平台", "关键词", "商品名称(产品名称)", "品牌", "店铺", "当前价格", "优惠后价格", "优惠前价格", "价格来源", "主图状态", "材质", "风格", "颜色", "尺寸", "功能", "页码", "页内排名", "补强状态", "产品网址"];
  const rows = data.map(item => [
    state.config.platform || item.platform,
    state.config.keyword || item.keyword,
    item.product_title,
    item.brand,
    item.shop_name,
    item.price,
    item.discount_price || item.price,
    item.original_price,
    item.price_source,
    item.main_image_url || item.main_image_hint,
    item.material,
    item.style,
    item.color,
    item.size,
    item.function,
    item.page_number,
    item.rank_on_page,
    item.enrichmentStatus,
    item.product_url
  ]);

  const contextRows = state.config.targetUrl ? [["采集目标网址", state.config.targetUrl]] : [];
  const csv = [...contextRows, headers, ...rows]
    .map(row => row.map(value => `"${String(value || "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "minhua-ai-dashboard.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function init() {
  updatePageCopy();
  syncInputsFromState();
  normalizeImportLayout();
  if (els.clearExternalImportedDataTop) {
    els.clearExternalImportedDataTop.textContent = "清除外部资料补充";
  }
  if (els.importDropzone) {
    const title = els.importDropzone.querySelector(".import-dropzone-title");
    const copy = els.importDropzone.querySelector(".import-dropzone-copy");
    if (title) title.textContent = "拖拽导入外部资料";
    if (copy) copy.textContent = "将 JSON 或 CSV 文件拖到这里，也支持点击此区域导入。";
  }
  buildHeroMeta();
  buildLegend();
  refreshFilterOptions();
  buildQuickTags();
  bindEvents();
  render();
}

init();
