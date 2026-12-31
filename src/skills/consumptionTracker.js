const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const TRIGGER_TEXT = "消费信息储存";
const WORKBOOK_NAME = "消费记录.xlsx";
const OUTPUT_DIR_NAME = "消费工作信息";
const DASHBOARD_HTML_NAME = "消费信息看板.html";
const DASHBOARD_XTML_NAME = "消费信息看板.xtml";
const STORE_JSON_NAME = "consumption-records.json";

const WEEKDAY_WORDS = new Set(["周一", "周二", "周三", "周四", "周五", "周六", "周日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"]);
const CATEGORY_HINTS = ["餐饮", "饮品", "食物", "交通", "生活", "充值", "购物", "娱乐", "医疗", "学习", "办公", "房租", "水费", "电费", "通讯", "旅行", "其他"];
const CONSUMPTION_INTENT_PATTERN = /(消费信息储存|记账|记一笔|记下|帮我记录|帮我记|消费|花费|支出|付款|支付|买了|早餐|午餐|晚餐|宵夜|咖啡|奶茶|饮品|瑞幸|直接写入|写入)/u;
const MONEY_PATTERN = /(?:￥|¥)?\s*\d+(?:\.\d+)?\s*(?:元|块|rmb|RMB)?(?!\s*(?:条|个|笔|次|件|项|轮|份|信息|记录))/u;
const MONEY_VALUE_PATTERN = /(?:￥|¥)?\s*(-?\d+(?:\.\d+)?)\s*(?:元|块|rmb|RMB)?(?!\s*(?:条|个|笔|次|件|项|轮|份|信息|记录))/gu;
const NON_CONSUMPTION_REVIEW_PATTERN = /(检查|是不是|为什么|怎么|问题|报错|失败|重复|清理|删掉|删除|错误|之前|重新发送|整合到一条|应该是\s*\d+\s*(?:条|个|笔|项|份)|几条|多少条)/u;
const ASSISTANT_RECEIPT_PATTERN = /^(收到|好的|好嘞|已收到|看到了|漂亮|现在).*(帮你记录|已记录|共计|总计|合计|同步到桌宠|我这就)/u;
const MALFORMED_ITEM_PATTERN = /(看到了|自己检查|整合到一条|应该是|漂亮|干净的|类别|项目|------|下面是|删掉|删除|错误|之前|重新发送|已经标注|多余|打车费那条|^\s*月\s*$)/u;

function shouldHandleConsumptionTrigger(text) {
  const clean = String(text || "").trim();
  if (!clean || ASSISTANT_RECEIPT_PATTERN.test(clean) || NON_CONSUMPTION_REVIEW_PATTERN.test(clean)) {
    return false;
  }

  if (clean.includes(TRIGGER_TEXT)) {
    const payload = clean
      .replaceAll(TRIGGER_TEXT, "")
      .replace(/^[\s,，。:：;；\-—_]+/u, "")
      .trim();
    return !payload || MONEY_PATTERN.test(payload);
  }
  return CONSUMPTION_INTENT_PATTERN.test(clean) && MONEY_PATTERN.test(clean);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

function getDesktopPath() {
  return path.join(os.homedir(), "Desktop");
}

function getDefaultWorkbookPath() {
  return path.join(getDesktopPath(), WORKBOOK_NAME);
}

function getOutputDir() {
  return ensureDir(path.join(getDesktopPath(), OUTPUT_DIR_NAME));
}

function findWorkbookPath(explicitPath) {
  if (explicitPath && fs.existsSync(explicitPath)) {
    return explicitPath;
  }

  const defaultPath = getDefaultWorkbookPath();
  if (fs.existsSync(defaultPath)) {
    return defaultPath;
  }

  const desktop = getDesktopPath();
  if (!fs.existsSync(desktop)) {
    return "";
  }

  const candidates = fs
    .readdirSync(desktop, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith("~$") && name.toLowerCase().endsWith(".xlsx") && name.includes("消费"))
    .map((name) => path.join(desktop, name));

  return candidates[0] || "";
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (match, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseXmlAttributes(text) {
  const attributes = {};
  for (const match of String(text || "").matchAll(/([\w:.-]+)="([^"]*)"/g)) {
    attributes[match[1]] = decodeXml(match[2]);
  }
  return attributes;
}

function columnIndexFromRef(ref) {
  const letters = String(ref || "").replace(/[^A-Z]/gi, "").toUpperCase();
  let index = 0;
  for (const letter of letters) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return Math.max(0, index - 1);
}

function parseSharedStrings(xml) {
  if (!xml) {
    return [];
  }

  const strings = [];
  const blocks = xml.match(/<si\b[\s\S]*?<\/si>/g) || [];
  for (const block of blocks) {
    const parts = [];
    for (const match of block.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
      parts.push(decodeXml(match[1]));
    }
    strings.push(parts.join(""));
  }
  return strings;
}

function parseWorkbookSheets(workbookXml, relsXml) {
  const rels = new Map();
  for (const match of String(relsXml || "").matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const attrs = parseXmlAttributes(match[1]);
    if (attrs.Id && attrs.Target) {
      rels.set(attrs.Id, attrs.Target.replace(/^\/xl\//, ""));
    }
  }

  const sheets = [];
  for (const match of String(workbookXml || "").matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const attrs = parseXmlAttributes(match[1]);
    const relId = attrs["r:id"];
    const target = rels.get(relId) || `worksheets/sheet${attrs.sheetId || 1}.xml`;
    sheets.push({
      name: attrs.name || `Sheet${sheets.length + 1}`,
      target: target.startsWith("xl/") ? target.slice(3) : target
    });
  }
  return sheets;
}

function readXlsxRows(workbookPath) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xiaoxin-xlsx-"));
  const zipPath = path.join(tempRoot, "workbook.zip");
  const extractDir = path.join(tempRoot, "unzipped");

  try {
    fs.copyFileSync(workbookPath, zipPath);
    ensureDir(extractDir);
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Expand-Archive -LiteralPath $env:XIAOXIN_XLSX_ZIP -DestinationPath $env:XIAOXIN_XLSX_DEST -Force"
      ],
      {
        env: {
          ...process.env,
          XIAOXIN_XLSX_ZIP: zipPath,
          XIAOXIN_XLSX_DEST: extractDir
        },
        encoding: "utf8",
        windowsHide: true,
        timeout: 30000
      }
    );

    if (result.error || result.status !== 0) {
      const stderr = result.stderr || (result.error && result.error.message) || "未知错误";
      throw new Error(`Excel 文件解包失败：${stderr}`);
    }

    const xlDir = path.join(extractDir, "xl");
    const workbookXml = fs.readFileSync(path.join(xlDir, "workbook.xml"), "utf8");
    const relsXmlPath = path.join(xlDir, "_rels", "workbook.xml.rels");
    const relsXml = fs.existsSync(relsXmlPath) ? fs.readFileSync(relsXmlPath, "utf8") : "";
    const sharedXmlPath = path.join(xlDir, "sharedStrings.xml");
    const sharedStrings = fs.existsSync(sharedXmlPath)
      ? parseSharedStrings(fs.readFileSync(sharedXmlPath, "utf8"))
      : [];
    const sheets = parseWorkbookSheets(workbookXml, relsXml);
    const sheet = sheets.find((item) => item.name.includes("消费")) || sheets[0];

    if (!sheet) {
      return [];
    }

    const worksheetPath = path.join(xlDir, sheet.target);
    const worksheetXml = fs.readFileSync(worksheetPath, "utf8");
    const rows = [];
    for (const rowMatch of worksheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const rowXml = rowMatch[1];
      const cells = [];
      for (const cellMatch of rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = parseXmlAttributes(cellMatch[1]);
        const body = cellMatch[2];
        const index = columnIndexFromRef(attrs.r);
        let value = "";
        const valueMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);

        if (attrs.t === "s" && valueMatch) {
          value = sharedStrings[Number(valueMatch[1])] || "";
        } else if (attrs.t === "inlineStr") {
          const textParts = [];
          for (const textMatch of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
            textParts.push(decodeXml(textMatch[1]));
          }
          value = textParts.join("");
        } else if (valueMatch) {
          value = decodeXml(valueMatch[1]);
        }

        cells[index] = value;
      }
      if (cells.some((cell) => String(cell || "").trim())) {
        rows.push(cells);
      }
    }

    return rows;
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function toCleanText(value) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
}

function parseAmount(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const text = toCleanText(value).replace(/[￥¥,，元]/g, "");
  if (!text) {
    return null;
  }

  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) {
    return null;
  }

  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

function excelSerialToDate(serial) {
  const number = Number(serial);
  if (!Number.isFinite(number) || number < 20000 || number > 80000) {
    return "";
  }
  const utc = Math.round((number - 25569) * 86400 * 1000);
  const date = new Date(utc);
  return formatDateKey(date);
}

function parseDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDateKey(value);
  }

  const text = toCleanText(value);
  if (!text) {
    return "";
  }

  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const serialDate = excelSerialToDate(text);
    if (serialDate) {
      return serialDate;
    }
  }

  const match = text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!match) {
    return "";
  }
  return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
}

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeWorkbookRow(row, rowIndex) {
  const values = [0, 1, 2, 3, 4].map((index) => row[index]);
  const first = toCleanText(values[0]);
  if (!first || /^(日期|合计|总计|小计)$/i.test(first)) {
    return null;
  }

  const date = parseDate(values[0]);
  if (!date) {
    return null;
  }

  let category = toCleanText(values[1]) || "未分类";
  let item = toCleanText(values[2]) || "未命名消费";
  let amount = parseAmount(values[3]);
  let note = toCleanText(values[4]);

  if (WEEKDAY_WORDS.has(category) && toCleanText(values[2])) {
    category = toCleanText(values[2]);
    item = toCleanText(values[3]) || "未命名消费";
    amount = parseAmount(values[4]);
    note = "";
  } else if (amount == null && parseAmount(values[4]) != null) {
    item = toCleanText(values[3]) || item;
    amount = parseAmount(values[4]);
    note = "";
  }

  if (amount == null || amount <= 0) {
    return null;
  }

  return createRecord({
    date,
    category,
    item,
    amount,
    note,
    source: "消费记录.xlsx",
    rowIndex
  });
}

function createRecord(input) {
  const amount = Math.round(Number(input.amount) * 100) / 100;
  const record = {
    id: "",
    date: input.date,
    category: toCleanText(input.category) || "未分类",
    item: toCleanText(input.item) || "未命名消费",
    amount,
    note: toCleanText(input.note),
    source: toCleanText(input.source) || "manual",
    createdAt: input.createdAt || new Date().toISOString()
  };
  record.id = crypto
    .createHash("sha1")
    .update([record.date, record.category, record.item, record.amount.toFixed(2), record.note, record.source].join("|"))
    .digest("hex");
  return record;
}

function importWorkbookRecords(workbookPath) {
  if (!workbookPath || !fs.existsSync(workbookPath)) {
    return [];
  }

  return readXlsxRows(workbookPath)
    .map((row, index) => normalizeWorkbookRow(row, index + 1))
    .filter(Boolean);
}

function getMoneyMatches(text) {
  return [...String(text || "").matchAll(MONEY_VALUE_PATTERN)];
}

function cleanConsumptionItemText(value, category = "") {
  return toCleanText(value)
    .replace(/(?:类别|分类)[:：]\s*[^\s，,。]+/g, " ")
    .replace(/(?:项目|内容)[:：]/g, " ")
    .replace(/(?:今天|今日|昨天|明天)/g, " ")
    .replace(/(?:收到|帮你记录|帮我记录|已记录|记录|同步到桌宠|消费信息储存|信息储存|储存信息|储存|存储|买了|支付|付款|花了|花费|消费|支出|记账|记一笔|直接写入|写入|新增|追加)/g, " ")
    .replace(/^信息[-_\s]*/u, " ")
    .replace(/(?:记得开票|已记开票|需要开票|开票|发票)/g, " ")
    .replace(/(?:共计|总计|合计|一共|总共)[:：]?\s*/g, " ")
    .replace(/[￥¥元块]/g, " ")
    .replace(category, " ")
    .replace(/[^\p{L}\p{N}\s·._-]/gu, " ")
    .replace(/^[\s,，。:：;；\-—_]+|[\s,，。:：;；\-—_]+$/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shouldSkipConsumptionItem(item, rawText = "") {
  const clean = toCleanText(item);
  const raw = toCleanText(rawText);
  return (
    !clean ||
    /^(共计|总计|合计|一共|总共)$/u.test(clean) ||
    /^(共计|总计|合计|一共|总共)/u.test(raw) ||
    NON_CONSUMPTION_REVIEW_PATTERN.test(raw)
  );
}

function parseMultipleAmountRecords(chunk, today) {
  const date = parseDate(chunk) || today;
  const clean = String(chunk || "")
    .replace(/(20\d{2})[-/.年]\d{1,2}[-/.月]\d{1,2}[日]?/g, " ")
    .replace(/(?:金额|花费|消费)[:：]?\s*/g, " ");
  const amountMatches = getMoneyMatches(clean).filter((match) => Number(match[1]) > 0);

  if (amountMatches.length <= 1) {
    return [];
  }

  const records = [];

  for (let index = 0; index < amountMatches.length; index += 1) {
    const amountMatch = amountMatches[index];
    const amount = Number(amountMatch[1]);
    const start = index === 0 ? 0 : amountMatches[index - 1].index + amountMatches[index - 1][0].length;
    const rawItemText = clean.slice(start, amountMatch.index);
    const nextAmountStart = index + 1 < amountMatches.length ? amountMatches[index + 1].index : clean.length;
    const textBeforeNextAmount = clean.slice(amountMatch.index + amountMatch[0].length, nextAmountStart);
    const categoryHint = CATEGORY_HINTS.find((category) => rawItemText.includes(category));
    const item = cleanConsumptionItemText(rawItemText, categoryHint || "");

    if (shouldSkipConsumptionItem(item, rawItemText)) {
      continue;
    }

    records.push(createRecord({
      date,
      category: categoryHint || inferCategoryFromConsumptionText(item || rawItemText) || "未分类",
      item,
      amount,
      note: /(?:记得开票|已记开票|需要开票|开票|发票)/u.test(textBeforeNextAmount) ? "记得开票" : "来自触发词消息",
      source: "消费信息储存"
    }));
  }

  return records;
}

function parseSingleAmountRecord(chunk, today) {
  const date = parseDate(chunk) || today;
  let clean = chunk.replace(/(20\d{2})[-/.年]\d{1,2}[-/.月]\d{1,2}[日]?/g, " ");
  const explicitCategory = clean.match(/(?:类别|分类)[:：]\s*([^\s，,。]+)/);
  const explicitItem = clean.match(/(?:项目|内容)[:：]\s*([^，,。]+)/);
  const categoryHint = CATEGORY_HINTS.find((category) => clean.includes(category));
  const inferredCategory = categoryHint || inferCategoryFromConsumptionText(clean);
  const category = (explicitCategory && explicitCategory[1]) || categoryHint || "未分类";
  clean = clean.replace(/(?:金额|花费|消费)[:：]?\s*/g, " ");
  const amountMatches = getMoneyMatches(clean);
  const amountMatch = amountMatches.length ? amountMatches[amountMatches.length - 1] : null;
  const amount = amountMatch ? Number(amountMatch[1]) : null;

  if (amount == null || amount <= 0) {
    return null;
  }

  const itemSource = explicitItem ? explicitItem[1] : clean.replace(amountMatch ? amountMatch[0] : String(amount), " ");
  const item = cleanConsumptionItemText(itemSource, category);

  if (shouldSkipConsumptionItem(item, chunk)) {
    return null;
  }

  return createRecord({
    date,
    category: (explicitCategory && explicitCategory[1]) || inferredCategory || "未分类",
    item: item || "微信记录消费",
    amount,
    note: "来自触发词消息",
    source: "消费信息储存"
  });
}

function parseMessageRecords(messageText) {
  const text = String(messageText || "")
    .replaceAll(TRIGGER_TEXT, "")
    .replace(/^[\s,，。:：;；\-—_]+/u, "")
    .trim();
  if (!text || NON_CONSUMPTION_REVIEW_PATTERN.test(text)) {
    return [];
  }

  const chunks = text
    .split(/[\n；;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const today = formatDateKey(new Date());
  const records = [];

  for (const chunk of chunks) {
    const multiRecords = parseMultipleAmountRecords(chunk, today);
    if (multiRecords.length > 0) {
      records.push(...multiRecords);
      continue;
    }

    const singleRecord = parseSingleAmountRecord(chunk, today);
    if (singleRecord) {
      records.push(singleRecord);
    }
  }

  return records;
}

function inferCategoryFromConsumptionText(text) {
  const clean = String(text || "");
  if (/咖啡|奶茶|饮料|饮品|茶饮|瑞幸|星巴克|库迪/u.test(clean)) {
    return "饮品";
  }
  if (/早餐|午餐|晚餐|宵夜|外卖|饭|餐|水果|西瓜/u.test(clean)) {
    return "餐饮";
  }
  if (/地铁|公交|打车|滴滴|高铁|机票|车票|停车|油费/u.test(clean)) {
    return "交通";
  }
  if (/蟑螂药|杀虫|日用品|清洁|纸巾|洗衣|电费|水费|房租|物业|话费|网费/u.test(clean)) {
    return "生活";
  }
  if (/token|api|充值|会员|订阅/u.test(clean)) {
    return "充值";
  }
  return "";
}

function readExistingRecords(userDataPath) {
  const paths = [
    path.join(getOutputDir(), STORE_JSON_NAME),
    userDataPath ? path.join(userDataPath, "consumption", STORE_JSON_NAME) : ""
  ].filter(Boolean);

  const records = [];
  for (const filePath of paths) {
    if (!fs.existsSync(filePath)) {
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (Array.isArray(parsed.records)) {
        records.push(...parsed.records);
      } else if (Array.isArray(parsed)) {
        records.push(...parsed);
      }
    } catch {
      // Ignore damaged cache; the source workbook can rebuild the canonical data.
    }
  }
  return records.map((record) => createRecord(record)).filter((record) => record.date && record.amount > 0);
}

function mergeRecords(...groups) {
  const map = new Map();
  for (const group of groups) {
    for (const record of group || []) {
      if (record && record.id) {
        map.set(record.id, record);
      }
    }
  }
  return [...map.values()].sort((a, b) => `${a.date} ${a.category} ${a.item}`.localeCompare(`${b.date} ${b.category} ${b.item}`, "zh-Hans-CN"));
}

function normalizeDuplicateText(value) {
  return toCleanText(value)
    .replace(/(?:消费信息储存|信息储存|储存信息|储存|存储|记录|新增|追加)/g, "")
    .replace(/^信息[-_\s]*/u, "")
    .replace(/[^\p{L}\p{N}.]/gu, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function dedupeConsumptionRecords(records) {
  return records.filter((record, index) => {
    if (!record || record.category !== "未分类") {
      return true;
    }

    const item = normalizeDuplicateText(record.item);
    const amount = Number(record.amount || 0).toFixed(2);

    return !records.some((other, otherIndex) => {
      if (!other || otherIndex === index || other.category === "未分类") {
        return false;
      }

      if (other.date !== record.date || Number(other.amount || 0).toFixed(2) !== amount) {
        return false;
      }

      const otherItem = normalizeDuplicateText(other.item);
      return item && otherItem && item === otherItem;
    });
  });
}

function isLikelyMalformedMessageRecord(record) {
  if (!record || record.source !== "消费信息储存") {
    return false;
  }

  const item = toCleanText(record.item);
  if (!item) {
    return true;
  }

  if (NON_CONSUMPTION_REVIEW_PATTERN.test(item) || MALFORMED_ITEM_PATTERN.test(item)) {
    return true;
  }

  const embeddedAmounts = getMoneyMatches(item).filter((match) => Number(match[1]) > 0);
  if (embeddedAmounts.length >= 2) {
    return true;
  }

  return item.length > 28 && /(信息|储存|下面|那条|之前|错误|标注|清理|重新)/u.test(item);
}

function preferConsumptionRecord(current, candidate) {
  if (!current) {
    return candidate;
  }

  const currentNote = toCleanText(current.note);
  const candidateNote = toCleanText(candidate.note);
  const currentItem = toCleanText(current.item);
  const candidateItem = toCleanText(candidate.item);
  const currentHasInvoiceNote = /开票|发票/u.test(currentNote);
  const candidateHasInvoiceNote = /开票|发票/u.test(candidateNote);
  const currentMalformed = isLikelyMalformedMessageRecord(current);
  const candidateMalformed = isLikelyMalformedMessageRecord(candidate);

  if (currentMalformed && !candidateMalformed) {
    return candidate;
  }

  if (candidateMalformed && !currentMalformed) {
    return current;
  }

  if (currentHasInvoiceNote && !candidateHasInvoiceNote && current.category !== "交通") {
    return candidate;
  }

  if (candidateHasInvoiceNote && candidate.category !== "交通") {
    return current;
  }

  if (currentNote === "来自触发词消息" && candidateNote && candidateNote !== "来自触发词消息") {
    return candidate;
  }

  if (candidateItem.length > 0 && candidateItem.length < currentItem.length) {
    return candidate;
  }

  return current;
}

function dedupeSameConsumptionRecords(records) {
  const map = new Map();

  for (const record of records) {
    const key = [
      record.date,
      record.category,
      normalizeDuplicateText(record.item),
      Number(record.amount || 0).toFixed(2)
    ].join("|");
    map.set(key, preferConsumptionRecord(map.get(key), record));
  }

  return [...map.values()];
}

function normalizeConsumptionRecords(records) {
  const normalized = records.map((record) => {
    if (!record || record.source !== "消费信息储存") {
      return record;
    }

    const item = cleanConsumptionItemText(record.item, record.category);
    return createRecord({
      ...record,
      item: item || record.item
    });
  });

  return dedupeSameConsumptionRecords(
    dedupeConsumptionRecords(normalized).filter((record) => !isLikelyMalformedMessageRecord(record))
  );
}

function roundCurrency(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function groupSum(records, keyGetter) {
  const map = new Map();
  for (const record of records) {
    const key = keyGetter(record);
    if (!key) {
      continue;
    }
    const current = map.get(key) || { key, amount: 0, count: 0, records: [] };
    current.amount = roundCurrency(current.amount + record.amount);
    current.count += 1;
    current.records.push(record);
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key, "zh-Hans-CN"));
}

function monthKey(date) {
  return String(date || "").slice(0, 7);
}

function quarterKey(date) {
  const [year, month] = String(date || "").split("-").map(Number);
  if (!year || !month) {
    return "";
  }
  return `${year}-Q${Math.ceil(month / 3)}`;
}

function yearKey(date) {
  return String(date || "").slice(0, 4);
}

function money(value) {
  return Number(value || 0).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function serializeForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildSummary(records) {
  const byDay = groupSum(records, (record) => record.date);
  const byMonth = groupSum(records, (record) => monthKey(record.date));
  const byQuarter = groupSum(records, (record) => quarterKey(record.date));
  const byYear = groupSum(records, (record) => yearKey(record.date));
  const byCategory = groupSum(records, (record) => record.category).sort((a, b) => b.amount - a.amount);
  const total = roundCurrency(records.reduce((sum, record) => sum + record.amount, 0));
  const todayKey = formatDateKey(new Date());
  const currentMonth = monthKey(todayKey);
  const today = byDay.find((item) => item.key === todayKey);
  const thisMonth = byMonth.find((item) => item.key === currentMonth);
  const topCategory = byCategory[0];

  return {
    total,
    count: records.length,
    byDay,
    byMonth,
    byQuarter,
    byYear,
    byCategory,
    todayAmount: today ? today.amount : 0,
    thisMonthAmount: thisMonth ? thisMonth.amount : 0,
    topCategory: topCategory ? topCategory.key : "暂无",
    topCategoryAmount: topCategory ? topCategory.amount : 0,
    averagePerDay: byDay.length ? roundCurrency(total / byDay.length) : 0
  };
}

function renderSidebarGroup(title, items) {
  const rows = items
    .slice()
    .reverse()
    .map((item) => `
      <a class="sidebar-row" href="#records" data-filter="${escapeHtml(item.key)}">
        <span>${escapeHtml(item.key)}</span>
        <strong>¥${money(item.amount)}</strong>
      </a>`)
    .join("");
  return `
    <section class="sidebar-section">
      <h2>${escapeHtml(title)}</h2>
      <div class="sidebar-list">${rows || '<p class="empty">暂无记录</p>'}</div>
    </section>`;
}

function renderTrendSvg(series) {
  const width = 720;
  const height = 230;
  const padding = 34;
  const points = series.slice(-45);
  if (!points.length) {
    return `<div class="empty-chart">暂无趋势数据</div>`;
  }

  const max = Math.max(...points.map((item) => item.amount), 1);
  const step = points.length === 1 ? 0 : (width - padding * 2) / (points.length - 1);
  const coords = points.map((item, index) => {
    const x = padding + index * step;
    const y = height - padding - (item.amount / max) * (height - padding * 2);
    return { x, y, item };
  });
  const polyline = coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `${padding},${height - padding} ${polyline} ${coords[coords.length - 1].x.toFixed(1)},${height - padding}`;
  const circles = coords
    .map((point) => `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4"><title>${escapeHtml(point.item.key)} ¥${money(point.item.amount)}</title></circle>`)
    .join("");

  return `
    <svg class="trend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="每日消费趋势">
      <defs>
        <linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#2bb7a9" stop-opacity="0.42" />
          <stop offset="100%" stop-color="#2bb7a9" stop-opacity="0.04" />
        </linearGradient>
      </defs>
      <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" />
      <line x1="${padding}" y1="${padding}" x2="${padding}" y2="${height - padding}" />
      <polygon points="${area}" />
      <polyline points="${polyline}" />
      ${circles}
    </svg>`;
}

function renderCategoryBars(items, total) {
  if (!items.length) {
    return `<div class="empty-chart">暂无分类数据</div>`;
  }
  return items
    .slice(0, 12)
    .map((item) => {
      const percent = total ? Math.round((item.amount / total) * 1000) / 10 : 0;
      return `
        <div class="category-bar">
          <div class="category-label">
            <span>${escapeHtml(item.key)}</span>
            <strong>¥${money(item.amount)}</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4, percent)}%"></div></div>
          <small>${percent}% · ${item.count} 笔</small>
        </div>`;
    })
    .join("");
}

function renderRecordsTable(records) {
  return records
    .slice()
    .reverse()
    .map((record) => `
      <tr data-search="${escapeHtml(`${record.date} ${record.category} ${record.item} ${record.note}`)}">
        <td>${escapeHtml(record.date)}</td>
        <td>${escapeHtml(record.category)}</td>
        <td>${escapeHtml(record.item)}</td>
        <td class="amount">¥${money(record.amount)}</td>
        <td>${escapeHtml(record.note)}</td>
      </tr>`)
    .join("");
}

function buildDashboardHtml(records, importedCount, messageImportedCount) {
  const summary = buildSummary(records);
  const generatedAt = new Date().toLocaleString("zh-CN");
  const currentMonth = monthKey(formatDateKey(new Date()));
  const initialRecords = serializeForInlineScript(records);
  const initialDataHash = crypto.createHash("sha1").update(JSON.stringify(records)).digest("hex");
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>消费信息看板</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f5f7fb;
      --panel: rgba(255, 255, 255, 0.9);
      --panel-solid: #ffffff;
      --ink: #151b23;
      --muted: #667085;
      --soft: #eef4f6;
      --line: #d9e3e8;
      --teal: #0f8b83;
      --cyan: #31beb2;
      --blue: #3b82f6;
      --navy: #23395d;
      --rose: #e15277;
      --amber: #f59e0b;
      font-family: "Microsoft YaHei", "Segoe UI", Arial, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--ink);
      background:
        radial-gradient(circle at 12% 8%, rgba(49, 190, 178, 0.16), transparent 28%),
        radial-gradient(circle at 94% 18%, rgba(59, 130, 246, 0.14), transparent 26%),
        linear-gradient(135deg, #f7fafc 0%, #eef6f5 48%, #faf7f2 100%);
    }
    [hidden] { display: none !important; }
    button, input, select, textarea { font: inherit; }
    button { cursor: pointer; }
    .layout {
      display: grid;
      grid-template-columns: minmax(280px, 330px) 1fr;
      min-height: 100vh;
    }
    aside {
      position: sticky;
      top: 0;
      height: 100vh;
      overflow: auto;
      padding: 24px 18px;
      border-right: 1px solid rgba(39, 54, 67, 0.12);
      background: rgba(255, 255, 255, 0.74);
      backdrop-filter: blur(18px);
    }
    main { padding: 28px; }
    h1, h2, h3, p { margin: 0; }
    .brand {
      display: grid;
      gap: 10px;
      padding: 16px;
      border: 1px solid rgba(15, 139, 131, 0.15);
      border-radius: 8px;
      background: linear-gradient(140deg, rgba(255,255,255,0.86), rgba(232,248,246,0.82));
      box-shadow: 0 18px 40px rgba(35, 57, 93, 0.08);
    }
    .brand h1 { font-size: 25px; letter-spacing: 0; }
    .brand p, .muted { color: var(--muted); font-size: 13px; line-height: 1.65; }
    .sidebar-stat {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
      margin-top: 14px;
    }
    .sidebar-stat div {
      padding: 10px;
      border-radius: 8px;
      background: rgba(255,255,255,0.72);
      border: 1px solid rgba(15,139,131,0.12);
    }
    .sidebar-stat span { display: block; color: var(--muted); font-size: 12px; }
    .sidebar-stat strong { display: block; margin-top: 4px; font-size: 17px; }
    .sidebar-section { margin: 20px 0; }
    .sidebar-section h2 {
      margin-bottom: 10px;
      color: #0f766e;
      font-size: 14px;
    }
    .sidebar-hint {
      margin: -4px 0 10px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.45;
    }
    .sidebar-list { display: grid; gap: 8px; max-height: 236px; overflow: auto; padding-right: 2px; }
    .sidebar-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      padding: 9px 10px;
      border: 1px solid #dfecea;
      border-radius: 8px;
      color: inherit;
      background: rgba(255,255,255,0.76);
      text-align: left;
    }
    .sidebar-row:hover, .sidebar-row.active { border-color: var(--cyan); background: #effbf9; }
    .sidebar-row strong { white-space: nowrap; }
    .sidebar-row small { color: var(--muted); font-size: 11px; white-space: nowrap; }
    .topbar {
      display: flex;
      align-items: end;
      justify-content: space-between;
      gap: 18px;
      margin-bottom: 18px;
    }
    .topbar h2 { font-size: 31px; margin-bottom: 8px; letter-spacing: 0; }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
    .button {
      min-height: 38px;
      padding: 0 13px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #fff;
      color: var(--ink);
      box-shadow: 0 10px 20px rgba(35, 57, 93, 0.06);
    }
    .button.primary { background: var(--teal); border-color: var(--teal); color: #fff; }
    .button:hover { transform: translateY(-1px); }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .search {
      width: min(420px, 100%);
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #fff;
      font-size: 14px;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(160px, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }
    .card, .chart-panel, .records-panel, .day-detail {
      border: 1px solid rgba(39, 54, 67, 0.12);
      border-radius: 8px;
      background: var(--panel);
      box-shadow: 0 20px 54px rgba(35, 57, 93, 0.08);
    }
    .card {
      position: relative;
      overflow: hidden;
      padding: 17px;
    }
    .card::after {
      content: "";
      position: absolute;
      inset: auto -30px -54px auto;
      width: 114px;
      height: 114px;
      border-radius: 50%;
      background: rgba(49, 190, 178, 0.12);
    }
    .card span { display: block; color: var(--muted); font-size: 13px; margin-bottom: 10px; }
    .card strong { position: relative; z-index: 1; font-size: 25px; }
    .card small { display: block; margin-top: 8px; color: var(--muted); }
    .dashboard-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.45fr) minmax(320px, 0.8fr);
      gap: 16px;
      margin-bottom: 16px;
    }
    .chart-panel, .records-panel { padding: 18px; overflow: hidden; }
    .panel-header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .panel-header h3 { font-size: 16px; margin-bottom: 4px; }
    .chart-wrap {
      position: relative;
      min-height: 318px;
      border: 1px solid #e3edf0;
      border-radius: 8px;
      background: linear-gradient(180deg, rgba(255,255,255,0.96), rgba(247,252,251,0.9));
      overflow: hidden;
    }
    .trend-chart { display: block; width: 100%; height: 318px; }
    .trend-grid { stroke: #dbe7ec; stroke-width: 1; }
    .trend-axis { stroke: #bccbd3; stroke-width: 1; }
    .trend-area { fill: url(#trendFill); animation: fadeIn 700ms ease both; }
    .trend-path {
      fill: none;
      stroke: var(--teal);
      stroke-width: 3.5;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-dasharray: 1100;
      stroke-dashoffset: 1100;
      animation: drawLine 1100ms ease-out forwards;
    }
    .trend-bar {
      fill: rgba(59, 130, 246, 0.1);
      animation: barGrow 800ms ease-out both;
      transform-origin: bottom;
      transform-box: fill-box;
    }
    .trend-point {
      fill: #fff;
      stroke: var(--teal);
      stroke-width: 2.4;
      cursor: pointer;
      opacity: 0;
      animation: pointIn 520ms ease forwards;
    }
    .trend-point:hover, .trend-point.active { fill: var(--cyan); stroke: #fff; filter: drop-shadow(0 6px 10px rgba(15,139,131,0.24)); }
    .trend-label { fill: var(--muted); font-size: 11px; }
    .chart-tooltip {
      position: absolute;
      min-width: 156px;
      padding: 10px 12px;
      border: 1px solid rgba(15,139,131,0.18);
      border-radius: 8px;
      background: rgba(255,255,255,0.96);
      box-shadow: 0 16px 36px rgba(35,57,93,0.14);
      pointer-events: none;
      transform: translate(-50%, -112%);
    }
    .chart-tooltip strong { display: block; margin-bottom: 4px; }
    .chart-tooltip small { color: var(--muted); }
    .day-detail {
      display: grid;
      grid-template-columns: minmax(140px, 0.48fr) 1fr;
      gap: 14px;
      margin-top: 12px;
      padding: 14px;
    }
    .day-total strong { display: block; margin-top: 6px; font-size: 24px; color: #0f766e; }
    .day-items { display: grid; gap: 8px; }
    .day-item {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #f7fbfc;
      border: 1px solid #e3eef0;
    }
    .category-bar { margin-bottom: 13px; }
    .category-label { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
    .bar-track { height: 10px; margin: 7px 0; border-radius: 999px; background: #e8eef3; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--teal), var(--blue)); transform-origin: left; animation: barGrow 900ms ease-out both; }
    .category-bar small { color: var(--muted); }
    .records-panel { margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 11px 10px; border-bottom: 1px solid #edf1f4; text-align: left; font-size: 13px; }
    th { color: var(--muted); font-weight: 600; background: #f8fafb; }
    tr:hover td { background: #f5fbfa; }
    .amount { font-weight: 700; color: #0f766e; white-space: nowrap; }
    .row-actions { display: flex; gap: 6px; justify-content: flex-end; }
    .icon-action {
      min-width: 34px;
      height: 30px;
      border: 1px solid #dce7ea;
      border-radius: 8px;
      background: #fff;
      color: #36515c;
    }
    .icon-action.danger { color: #b4234c; }
    .empty, .empty-chart { color: var(--muted); padding: 18px; border: 1px dashed var(--line); border-radius: 8px; }
    .editor-overlay {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 24px;
      background: rgba(21, 27, 35, 0.28);
      backdrop-filter: blur(6px);
      z-index: 20;
    }
    .editor {
      width: min(520px, 100%);
      padding: 18px;
      border: 1px solid rgba(255,255,255,0.7);
      border-radius: 8px;
      background: #fff;
      box-shadow: 0 30px 80px rgba(21,27,35,0.2);
    }
    .editor-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .field { display: grid; gap: 6px; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 12px; color: var(--muted); }
    .field input, .field textarea {
      width: 100%;
      min-height: 38px;
      padding: 9px 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #fbfcfd;
    }
    .editor-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
    .toast {
      position: fixed;
      right: 24px;
      bottom: 24px;
      max-width: 360px;
      padding: 12px 14px;
      border: 1px solid rgba(15,139,131,0.16);
      border-radius: 8px;
      background: #fff;
      box-shadow: 0 18px 44px rgba(35,57,93,0.16);
      z-index: 30;
    }
    @keyframes drawLine { to { stroke-dashoffset: 0; } }
    @keyframes pointIn { from { opacity: 0; transform: scale(0.72); } to { opacity: 1; transform: scale(1); } }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes barGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @media (max-width: 1100px) {
      .layout, .dashboard-grid { grid-template-columns: 1fr; }
      aside { position: relative; height: auto; }
      .kpis { grid-template-columns: repeat(2, minmax(160px, 1fr)); }
    }
    @media (max-width: 680px) {
      main { padding: 18px; }
      .topbar, .toolbar, .panel-header, .day-detail { align-items: stretch; flex-direction: column; display: flex; }
      .kpis { grid-template-columns: 1fr; }
      .form-grid { grid-template-columns: 1fr; }
      table { min-width: 720px; }
      .records-panel { overflow: auto; }
    }
  </style>
</head>
<body>
  <div class="layout">
    <aside>
      <div class="brand">
        <h1>消费信息看板</h1>
        <p>触发词：消费信息储存。生成时间：${escapeHtml(generatedAt)}</p>
        <div class="sidebar-stat">
          <div><span>Excel 导入</span><strong>${importedCount}</strong></div>
          <div><span>消息识别</span><strong>${messageImportedCount}</strong></div>
        </div>
      </div>
      <section class="sidebar-section"><h2>按日明细</h2><div id="dayList" class="sidebar-list"></div></section>
      <section class="sidebar-section"><h2>按月汇总</h2><p class="sidebar-hint">同一笔记录按月份归类，不会重复计入总额。</p><div id="monthList" class="sidebar-list"></div></section>
      <section class="sidebar-section"><h2>按季度汇总</h2><p class="sidebar-hint">季度包含对应月份，例如 7 月属于 Q3，只是另一种汇总视图。</p><div id="quarterList" class="sidebar-list"></div></section>
      <section class="sidebar-section"><h2>按年汇总</h2><p class="sidebar-hint">年度也是汇总视图，不代表新增消费记录。</p><div id="yearList" class="sidebar-list"></div></section>
    </aside>
    <main>
      <section class="topbar">
        <div>
          <h2>用量与成本概览</h2>
          <p class="muted">当前周期：${escapeHtml(currentMonth)} · 基础数据 ${records.length} 笔 · 累计 ¥${money(summary.total)}</p>
        </div>
        <div class="actions">
          <button id="addRecordButton" class="button primary" type="button">新增记录</button>
          <button id="saveLocalButton" class="button" type="button">保存编辑</button>
          <button id="exportJsonButton" class="button" type="button">导出 JSON</button>
          <button id="exportCsvButton" class="button" type="button">导出 CSV</button>
          <button id="resetDataButton" class="button" type="button">恢复生成数据</button>
        </div>
      </section>

      <section class="kpis">
        <div class="card"><span>累计消费</span><strong id="totalAmount">¥0.00</strong><small id="totalMeta"></small></div>
        <div class="card"><span>本月消费</span><strong id="monthAmount">¥0.00</strong><small>${escapeHtml(currentMonth)}</small></div>
        <div class="card"><span>今日消费</span><strong id="todayAmount">¥0.00</strong><small>${escapeHtml(formatDateKey(new Date()))}</small></div>
        <div class="card"><span>最高分类</span><strong id="topCategory">暂无</strong><small id="topCategoryMeta"></small></div>
      </section>

      <section class="dashboard-grid">
        <div>
          <div class="chart-panel">
            <div class="panel-header">
              <div>
                <h3>每日趋势</h3>
                <p class="muted">点击折线节点查看当天明细</p>
              </div>
              <button id="clearFilterButton" class="button" type="button">显示全部</button>
            </div>
            <div class="chart-wrap">
              <svg id="trendSvg" class="trend-chart" viewBox="0 0 780 318" role="img" aria-label="每日消费趋势"></svg>
              <div id="chartTooltip" class="chart-tooltip" hidden></div>
            </div>
            <div id="dayDetail" class="day-detail"></div>
          </div>
        </div>
        <div class="chart-panel">
          <div class="panel-header">
            <div>
              <h3>分类成本</h3>
              <p class="muted">按当前编辑后的数据实时重算</p>
            </div>
          </div>
          <div id="categoryBars"></div>
        </div>
      </section>

      <section id="records" class="records-panel">
        <div class="toolbar">
          <div>
            <h3>消费明细</h3>
            <p id="recordCountMeta" class="muted"></p>
          </div>
          <input id="recordSearch" class="search" type="search" placeholder="搜索日期、类别、项目或备注" />
        </div>
        <table>
          <thead><tr><th>日期</th><th>类别</th><th>项目</th><th>金额</th><th>备注</th><th></th></tr></thead>
          <tbody id="recordsBody"></tbody>
        </table>
      </section>
    </main>
  </div>

  <div id="editorOverlay" class="editor-overlay" hidden>
    <form id="recordForm" class="editor">
      <div class="editor-header">
        <h3 id="editorTitle">编辑记录</h3>
        <button id="closeEditorButton" class="icon-action" type="button">×</button>
      </div>
      <input id="recordIdInput" type="hidden" />
      <div class="form-grid">
        <div class="field"><label for="recordDateInput">日期</label><input id="recordDateInput" type="date" required /></div>
        <div class="field"><label for="recordAmountInput">金额</label><input id="recordAmountInput" type="number" min="0" step="0.01" required /></div>
        <div class="field"><label for="recordCategoryInput">类别</label><input id="recordCategoryInput" list="categoryOptions" required /></div>
        <div class="field"><label for="recordItemInput">项目</label><input id="recordItemInput" required /></div>
        <div class="field full"><label for="recordNoteInput">备注</label><textarea id="recordNoteInput" rows="3"></textarea></div>
      </div>
      <datalist id="categoryOptions">
        <option value="餐饮"></option><option value="食物"></option><option value="交通"></option><option value="生活"></option>
        <option value="充值"></option><option value="购物"></option><option value="娱乐"></option><option value="学习"></option>
        <option value="办公"></option><option value="其他"></option>
      </datalist>
      <div class="editor-actions">
        <button id="cancelEditorButton" class="button" type="button">取消</button>
        <button class="button primary" type="submit">保存记录</button>
      </div>
    </form>
  </div>
  <div id="toast" class="toast" hidden></div>

  <script>
    const INITIAL_RECORDS = ${initialRecords};
    const INITIAL_DATA_HASH = ${JSON.stringify(initialDataHash)};
    const STORAGE_KEY = "xiaoxin.consumption.dashboard.records.v2";
    const generatedAt = ${JSON.stringify(generatedAt)};
    let records = loadRecords();
    let selectedDate = latestDate(records);
    let activePeriodFilter = null;
    const els = {
      totalAmount: document.getElementById("totalAmount"),
      totalMeta: document.getElementById("totalMeta"),
      monthAmount: document.getElementById("monthAmount"),
      todayAmount: document.getElementById("todayAmount"),
      topCategory: document.getElementById("topCategory"),
      topCategoryMeta: document.getElementById("topCategoryMeta"),
      dayList: document.getElementById("dayList"),
      monthList: document.getElementById("monthList"),
      quarterList: document.getElementById("quarterList"),
      yearList: document.getElementById("yearList"),
      categoryBars: document.getElementById("categoryBars"),
      trendSvg: document.getElementById("trendSvg"),
      chartTooltip: document.getElementById("chartTooltip"),
      dayDetail: document.getElementById("dayDetail"),
      recordsBody: document.getElementById("recordsBody"),
      search: document.getElementById("recordSearch"),
      recordCountMeta: document.getElementById("recordCountMeta"),
      overlay: document.getElementById("editorOverlay"),
      form: document.getElementById("recordForm"),
      toast: document.getElementById("toast")
    };

    function loadRecords() {
      try {
        const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (parsed && parsed.sourceHash === INITIAL_DATA_HASH && Array.isArray(parsed.records)) {
          return normalizeRecords(parsed.records);
        }
      } catch {}
      return normalizeRecords(INITIAL_RECORDS);
    }
    function normalizeRecords(items) {
      const seen = new Set();
      return (items || []).map((record) => ({
        id: record.id || makeId(),
        date: String(record.date || "").slice(0, 10),
        category: String(record.category || "未分类"),
        item: String(record.item || "未命名消费"),
        amount: round(Number(record.amount || 0)),
        note: String(record.note || ""),
        source: String(record.source || "manual"),
        createdAt: record.createdAt || new Date().toISOString()
      })).filter((record) => {
        if (!record.date || record.amount <= 0) return false;
        const signature = [record.date, record.category, record.item, record.amount, record.note, record.source].join("|").toLowerCase();
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      }).sort(sortRecord);
    }
    function makeId() {
      return "manual-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    }
    function sortRecord(a, b) {
      return (a.date + a.category + a.item).localeCompare(b.date + b.category + b.item, "zh-Hans-CN");
    }
    function round(value) { return Math.round((Number(value) || 0) * 100) / 100; }
    function money(value) {
      return Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function todayKey() { return new Date().toISOString().slice(0, 10); }
    function monthKey(date) { return String(date || "").slice(0, 7); }
    function quarterKey(date) {
      const parts = String(date || "").split("-").map(Number);
      return parts[0] && parts[1] ? parts[0] + "-Q" + Math.ceil(parts[1] / 3) : "";
    }
    function yearKey(date) { return String(date || "").slice(0, 4); }
    function matchesPeriod(record, filter) {
      if (!filter || !filter.value) return true;
      if (filter.type === "day") return record.date === filter.value;
      if (filter.type === "month") return monthKey(record.date) === filter.value;
      if (filter.type === "quarter") return quarterKey(record.date) === filter.value;
      if (filter.type === "year") return yearKey(record.date) === filter.value;
      return true;
    }
    function latestDate(items) {
      return items.length ? items.map((record) => record.date).sort().pop() : todayKey();
    }
    function escapeText(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[char]);
    }
    function groupSum(items, getter) {
      const map = new Map();
      items.forEach((record) => {
        const key = getter(record);
        if (!key) return;
        const current = map.get(key) || { key, amount: 0, count: 0, records: [] };
        current.amount = round(current.amount + record.amount);
        current.count += 1;
        current.records.push(record);
        map.set(key, current);
      });
      return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key, "zh-Hans-CN"));
    }
    function completeDailySeries(items) {
      const map = new Map((items || []).map((item) => [item.key, item]));
      const today = todayKey();
      if (!map.has(today)) {
        map.set(today, { key: today, amount: 0, count: 0, records: [] });
      }
      return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key, "zh-Hans-CN"));
    }
    function summarize() {
      const byDay = completeDailySeries(groupSum(records, (record) => record.date));
      const byMonth = groupSum(records, (record) => monthKey(record.date));
      const byQuarter = groupSum(records, (record) => quarterKey(record.date));
      const byYear = groupSum(records, (record) => yearKey(record.date));
      const byCategory = groupSum(records, (record) => record.category).sort((a, b) => b.amount - a.amount);
      const total = round(records.reduce((sum, record) => sum + record.amount, 0));
      const today = byDay.find((item) => item.key === todayKey());
      const currentMonth = byMonth.find((item) => item.key === monthKey(todayKey()));
      const top = byCategory[0] || { key: "暂无", amount: 0, count: 0 };
      return { byDay, byMonth, byQuarter, byYear, byCategory, total, today, currentMonth, top };
    }
    function saveLocal(showMessage) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), generatedAt, sourceHash: INITIAL_DATA_HASH, records }));
      if (showMessage) showToast("已保存到浏览器本地。");
    }
    function showToast(message) {
      els.toast.textContent = message;
      els.toast.hidden = false;
      window.clearTimeout(showToast.timer);
      showToast.timer = window.setTimeout(() => { els.toast.hidden = true; }, 2400);
    }
    function renderAll() {
      records = normalizeRecords(records);
      if (!selectedDate || !records.some((record) => record.date === selectedDate)) selectedDate = latestDate(records);
      const summary = summarize();
      renderKpis(summary);
      renderSidebar("dayList", summary.byDay, "day");
      renderSidebar("monthList", summary.byMonth, "month");
      renderSidebar("quarterList", summary.byQuarter, "quarter");
      renderSidebar("yearList", summary.byYear, "year");
      renderTrend(summary.byDay);
      renderDayDetail();
      renderCategoryBars(summary.byCategory, summary.total);
      renderTable();
    }
    function renderKpis(summary) {
      els.totalAmount.textContent = "¥" + money(summary.total);
      els.totalMeta.textContent = records.length + " 笔记录";
      els.monthAmount.textContent = "¥" + money(summary.currentMonth ? summary.currentMonth.amount : 0);
      els.todayAmount.textContent = "¥" + money(summary.today ? summary.today.amount : 0);
      els.topCategory.textContent = summary.top.key;
      els.topCategoryMeta.textContent = "¥" + money(summary.top.amount) + " · " + summary.top.count + " 笔";
    }
    function renderSidebar(elementId, items, type) {
      const html = items.slice().reverse().map((item) => {
        const active = activePeriodFilter && activePeriodFilter.type === type && activePeriodFilter.value === item.key ? " active" : "";
        return '<button class="sidebar-row' + active + '" type="button" data-filter="' + escapeText(item.key) + '" data-type="' + type + '">' +
          '<span>' + escapeText(item.key) + '</span><strong>¥' + money(item.amount) + '</strong><small>' + item.count + ' 笔</small></button>';
      }).join("");
      document.getElementById(elementId).innerHTML = html || '<p class="empty">暂无记录</p>';
    }
    function renderTrend(series) {
      const width = 780;
      const height = 318;
      const left = 48;
      const right = 28;
      const top = 28;
      const bottom = 48;
      const points = series.slice(-60);
      if (!points.length) {
        els.trendSvg.innerHTML = '<text x="48" y="80" class="trend-label">暂无趋势数据</text>';
        return;
      }
      const max = Math.max.apply(null, points.map((item) => item.amount).concat([1]));
      const span = Math.max(1, points.length - 1);
      const plotW = width - left - right;
      const plotH = height - top - bottom;
      const coords = points.map((item, index) => {
        const x = left + (plotW * index) / span;
        const y = top + plotH - (item.amount / max) * plotH;
        return { x, y, item };
      });
      const polyline = coords.map((point) => point.x.toFixed(1) + "," + point.y.toFixed(1)).join(" ");
      const area = left + "," + (top + plotH) + " " + polyline + " " + coords[coords.length - 1].x.toFixed(1) + "," + (top + plotH);
      const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
        const y = top + plotH - plotH * ratio;
        const label = money(max * ratio);
        return '<line class="trend-grid" x1="' + left + '" y1="' + y + '" x2="' + (width - right) + '" y2="' + y + '"></line>' +
          '<text class="trend-label" x="8" y="' + (y + 4) + '">' + label + '</text>';
      }).join("");
      const bars = coords.map((point, index) => {
        const barW = Math.max(8, plotW / Math.max(points.length, 8) * 0.38);
        const baseY = top + plotH;
        return '<rect class="trend-bar" style="animation-delay:' + (index * 38) + 'ms" x="' + (point.x - barW / 2).toFixed(1) + '" y="' + point.y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (baseY - point.y).toFixed(1) + '" rx="5"></rect>';
      }).join("");
      const circles = coords.map((point, index) => {
        const active = point.item.key === selectedDate ? " active" : "";
        return '<circle class="trend-point' + active + '" style="animation-delay:' + (index * 55 + 260) + 'ms" cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="6" data-date="' + escapeText(point.item.key) + '" data-amount="' + point.item.amount + '" data-count="' + point.item.count + '"></circle>';
      }).join("");
      const labels = coords.filter((point, index) => index === 0 || index === coords.length - 1 || index % Math.ceil(coords.length / 6) === 0)
        .map((point) => '<text class="trend-label" text-anchor="middle" x="' + point.x.toFixed(1) + '" y="' + (height - 18) + '">' + escapeText(point.item.key.slice(5)) + '</text>').join("");
      els.trendSvg.innerHTML =
        '<defs><linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#31beb2" stop-opacity="0.42"></stop><stop offset="100%" stop-color="#31beb2" stop-opacity="0.04"></stop></linearGradient></defs>' +
        grid + '<line class="trend-axis" x1="' + left + '" y1="' + (top + plotH) + '" x2="' + (width - right) + '" y2="' + (top + plotH) + '"></line>' +
        bars + '<polygon class="trend-area" points="' + area + '"></polygon><polyline class="trend-path" points="' + polyline + '"></polyline>' + circles + labels;
    }
    function renderDayDetail() {
      const dayRecords = records.filter((record) => record.date === selectedDate);
      const total = round(dayRecords.reduce((sum, record) => sum + record.amount, 0));
      const category = groupSum(dayRecords, (record) => record.category).sort((a, b) => b.amount - a.amount);
      const rows = dayRecords.slice().sort((a, b) => b.amount - a.amount).map((record) =>
        '<div class="day-item"><span>' + escapeText(record.category + " · " + record.item) + '</span><strong>¥' + money(record.amount) + '</strong></div>'
      ).join("");
      const catText = category.map((item) => item.key + " ¥" + money(item.amount)).join(" / ") || "暂无分类";
      els.dayDetail.innerHTML =
        '<div class="day-total"><span class="muted">' + escapeText(selectedDate || "暂无日期") + '</span><strong>¥' + money(total) + '</strong><small class="muted">' + dayRecords.length + ' 笔 · ' + escapeText(catText) + '</small></div>' +
        '<div class="day-items">' + (rows || '<p class="empty">当天暂无明细</p>') + '</div>';
    }
    function renderCategoryBars(items, total) {
      els.categoryBars.innerHTML = items.slice(0, 14).map((item) => {
        const percent = total ? Math.round((item.amount / total) * 1000) / 10 : 0;
        return '<div class="category-bar"><div class="category-label"><span>' + escapeText(item.key) + '</span><strong>¥' + money(item.amount) + '</strong></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(4, percent) + '%"></div></div><small>' + percent + '% · ' + item.count + ' 笔</small></div>';
      }).join("") || '<div class="empty-chart">暂无分类数据</div>';
    }
    function renderTable() {
      const keyword = els.search.value.trim().toLowerCase();
      const filtered = records.slice().reverse().filter((record) => {
        const text = (record.date + " " + record.category + " " + record.item + " " + record.note).toLowerCase();
        return matchesPeriod(record, activePeriodFilter) && (!keyword || text.includes(keyword));
      });
      const periodName = activePeriodFilter && activePeriodFilter.type === "day" ? "日"
        : activePeriodFilter && activePeriodFilter.type === "month" ? "月"
        : activePeriodFilter && activePeriodFilter.type === "quarter" ? "季度"
        : activePeriodFilter && activePeriodFilter.type === "year" ? "年"
        : "";
      const periodText = activePeriodFilter && activePeriodFilter.value ? " · 筛选：" + periodName + " " + activePeriodFilter.value : "";
      const periodAmount = round(filtered.reduce((sum, record) => sum + record.amount, 0));
      els.recordCountMeta.textContent = "显示 " + filtered.length + " / " + records.length + " 笔" + periodText + " · 合计 ¥" + money(periodAmount);
      els.recordsBody.innerHTML = filtered.map((record) =>
        '<tr><td>' + escapeText(record.date) + '</td><td>' + escapeText(record.category) + '</td><td>' + escapeText(record.item) + '</td>' +
        '<td class="amount">¥' + money(record.amount) + '</td><td>' + escapeText(record.note) + '</td>' +
        '<td><div class="row-actions"><button class="icon-action" type="button" data-edit="' + escapeText(record.id) + '">编辑</button><button class="icon-action danger" type="button" data-delete="' + escapeText(record.id) + '">删除</button></div></td></tr>'
      ).join("") || '<tr><td colspan="6" class="empty">暂无匹配记录</td></tr>';
    }
    function selectDate(date) {
      selectedDate = date;
      activePeriodFilter = { type: "day", value: date };
      els.search.value = "";
      renderAll();
      document.getElementById("records").scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function openEditor(record) {
      document.getElementById("editorTitle").textContent = record ? "编辑记录" : "新增记录";
      document.getElementById("recordIdInput").value = record ? record.id : "";
      document.getElementById("recordDateInput").value = record ? record.date : todayKey();
      document.getElementById("recordCategoryInput").value = record ? record.category : "餐饮";
      document.getElementById("recordItemInput").value = record ? record.item : "";
      document.getElementById("recordAmountInput").value = record ? record.amount : "";
      document.getElementById("recordNoteInput").value = record ? record.note : "";
      els.overlay.hidden = false;
      document.getElementById("recordItemInput").focus();
    }
    function closeEditor() { els.overlay.hidden = true; }
    function exportFile(name, type, content) {
      const blob = new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
    function exportCsv() {
      const header = ["日期", "类别", "项目", "金额", "备注", "来源"];
      const lines = [header].concat(records.map((record) => [record.date, record.category, record.item, record.amount, record.note, record.source]));
      const csv = lines.map((line) => line.map((value) => '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"').join(",")).join("\\n");
      exportFile("消费信息记录.csv", "text/csv;charset=utf-8", "\\ufeff" + csv);
    }
    function exportJson() {
      const payload = { updatedAt: new Date().toISOString(), records };
      exportFile("consumption-records-edited.json", "application/json;charset=utf-8", JSON.stringify(payload, null, 2));
    }
    document.addEventListener("click", (event) => {
      const point = event.target.closest(".trend-point");
      if (point) {
        selectDate(point.dataset.date);
        return;
      }
      const filter = event.target.closest("[data-filter]");
      if (filter) {
        const value = filter.dataset.filter || "";
        const type = filter.dataset.type || "day";
        if (type === "day") selectedDate = value;
        activePeriodFilter = { type, value };
        els.search.value = "";
        renderAll();
        return;
      }
      const editButton = event.target.closest("[data-edit]");
      if (editButton) {
        openEditor(records.find((record) => record.id === editButton.dataset.edit));
        return;
      }
      const deleteButton = event.target.closest("[data-delete]");
      if (deleteButton && confirm("删除这条消费记录？")) {
        records = records.filter((record) => record.id !== deleteButton.dataset.delete);
        saveLocal(false);
        renderAll();
        showToast("记录已删除。");
      }
    });
    els.trendSvg.addEventListener("mousemove", (event) => {
      const point = event.target.closest(".trend-point");
      if (!point) {
        els.chartTooltip.hidden = true;
        return;
      }
      const box = document.querySelector(".chart-wrap").getBoundingClientRect();
      els.chartTooltip.innerHTML = '<strong>' + escapeText(point.dataset.date) + '</strong><small>¥' + money(point.dataset.amount) + ' · ' + point.dataset.count + ' 笔</small>';
      els.chartTooltip.style.left = (event.clientX - box.left) + "px";
      els.chartTooltip.style.top = (event.clientY - box.top) + "px";
      els.chartTooltip.hidden = false;
    });
    els.trendSvg.addEventListener("mouseleave", () => { els.chartTooltip.hidden = true; });
    els.search.addEventListener("input", () => {
      activePeriodFilter = null;
      renderAll();
    });
    document.getElementById("clearFilterButton").addEventListener("click", () => {
      activePeriodFilter = null;
      els.search.value = "";
      renderAll();
    });
    document.getElementById("addRecordButton").addEventListener("click", () => openEditor(null));
    document.getElementById("saveLocalButton").addEventListener("click", () => saveLocal(true));
    document.getElementById("exportJsonButton").addEventListener("click", exportJson);
    document.getElementById("exportCsvButton").addEventListener("click", exportCsv);
    document.getElementById("resetDataButton").addEventListener("click", () => {
      if (!confirm("恢复到桌宠生成看板时的数据？")) return;
      records = normalizeRecords(INITIAL_RECORDS);
      localStorage.removeItem(STORAGE_KEY);
      selectedDate = latestDate(records);
      activePeriodFilter = null;
      renderAll();
      showToast("已恢复生成数据。");
    });
    document.getElementById("closeEditorButton").addEventListener("click", closeEditor);
    document.getElementById("cancelEditorButton").addEventListener("click", closeEditor);
    els.overlay.addEventListener("click", (event) => { if (event.target === els.overlay) closeEditor(); });
    els.form.addEventListener("submit", (event) => {
      event.preventDefault();
      const id = document.getElementById("recordIdInput").value || makeId();
      const next = {
        id,
        date: document.getElementById("recordDateInput").value,
        category: document.getElementById("recordCategoryInput").value.trim() || "未分类",
        item: document.getElementById("recordItemInput").value.trim() || "未命名消费",
        amount: round(Number(document.getElementById("recordAmountInput").value)),
        note: document.getElementById("recordNoteInput").value.trim(),
        source: "dashboard-edit",
        createdAt: new Date().toISOString()
      };
      records = records.filter((record) => record.id !== id).concat(next);
      selectedDate = next.date;
      activePeriodFilter = { type: "day", value: next.date };
      els.search.value = "";
      saveLocal(false);
      closeEditor();
      renderAll();
      showToast("记录已保存。");
    });
    renderAll();
  </script>
</body>
</html>`;
}

function writeRecords(userDataPath, records, summary) {
  const outputDir = getOutputDir();
  const payload = {
    updatedAt: new Date().toISOString(),
    summary: {
      total: summary.total,
      count: summary.count,
      todayAmount: summary.todayAmount,
      thisMonthAmount: summary.thisMonthAmount,
      topCategory: summary.topCategory
    },
    records
  };

  fs.writeFileSync(path.join(outputDir, STORE_JSON_NAME), JSON.stringify(payload, null, 2), "utf8");

  if (userDataPath) {
    const appDir = ensureDir(path.join(userDataPath, "consumption"));
    fs.writeFileSync(path.join(appDir, STORE_JSON_NAME), JSON.stringify(payload, null, 2), "utf8");
  }
}

async function storeConsumptionInfo(options = {}) {
  const workbookPath = findWorkbookPath(options.sourceWorkbookPath);
  const existingRecords = readExistingRecords(options.userDataPath).filter(
    (record) => !(workbookPath && record.source === WORKBOOK_NAME)
  );
  const workbookRecords = importWorkbookRecords(workbookPath);
  const messageRecords = parseMessageRecords(options.messageText);
  const records = normalizeConsumptionRecords(mergeRecords(existingRecords, workbookRecords, messageRecords));

  if (!records.length) {
    return {
      ok: false,
      content: workbookPath
        ? "没有识别到可用消费记录。请检查 Excel 是否包含日期、类别、项目和金额。"
        : `没有找到桌面上的 ${WORKBOOK_NAME}。`,
      workbookPath
    };
  }

  const summary = buildSummary(records);
  const html = buildDashboardHtml(records, workbookRecords.length, messageRecords.length);
  const outputDir = getOutputDir();
  const htmlPath = path.join(outputDir, DASHBOARD_HTML_NAME);
  const xtmlPath = path.join(outputDir, DASHBOARD_XTML_NAME);
  fs.writeFileSync(htmlPath, html, "utf8");
  fs.writeFileSync(xtmlPath, html, "utf8");
  writeRecords(options.userDataPath, records, summary);

  return {
    ok: true,
    content: `消费信息已整理：共 ${records.length} 笔，累计 ¥${money(summary.total)}。已生成消费看板。`,
    recordsCount: records.length,
    importedCount: workbookRecords.length,
    messageImportedCount: messageRecords.length,
    total: summary.total,
    htmlPath,
    xtmlPath,
    outputDir,
    workbookPath
  };
}

module.exports = {
  shouldHandleConsumptionTrigger,
  storeConsumptionInfo
};
