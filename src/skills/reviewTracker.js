const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const OUTPUT_ROOT_NAME = "复习";
const OUTPUT_DIR_NAME = "小题复习汇总";
const HTML_NAME = "小题复习.html";
const XML_NAME = "小题复习.xml";

const TRIGGER_PATTERN = /(小题复习|小题练习|错题复习|错题整理|题目|题干|第\s*\d+\s*题|选择题|判断题|填空题|答案|正确答案|参考答案|解析|解题思路|考点|知识点)/u;
const QUESTION_PATTERN = /(题目|题干|第\s*\d+\s*题|选择题|判断题|填空题|下列|关于|根据|为什么|如何|是否|哪一|哪个|哪些|对应不正确|对应正确的|符合的|不符合的|正确的是|错误的是|不正确的|不正确的一项)/u;
const ANSWER_PATTERN = /(答案|正确答案|参考答案|解析|解题思路|故正确答案|本题答案|选\s*[A-H])/u;
const OPTION_LINE_PATTERN = /^\s*([A-H])[\.\u3001:：\)）]\s*(.+?)\s*$/u;
const ASSISTANT_RECEIPT_PATTERN = /^(收到|好的|好嘞|已收到|已整理|已写入|我已经|这道题已经|小题复习已).*(小题复习|题目|解析|复习)/u;
const EXPLANATION_LABELS = ["解析", "解题思路", "解释", "说明", "本题考查", "考点分析", "知识梳理", "题目分析", "逐项分析", "知识拓展", "拓展延伸", "补充说明"];
const GREETING_PREAMBLE_PATTERN = /^(?:\[[^\]]+\])?\s*(?:【[^】]*?】)?\s*(?:上午好|下午好|晚上好|你好|大家好|各位|伙伴们|朋友们|同学们|未来的[^，。\n]+?).+?[~～]\s*/u;
const TRAILING_NOTE_PATTERN = /(?:这道题[^\n。]*?再放进去|整理下再放|帮忙整理下|帮忙归档|帮忙储存|这道题整理下|这道题先整理)[^\n。]*[。~～]?\s*$/u;
const PER_OPTION_ANALYSIS_PATTERN = /([A-H])\s*项\s*(?:正确|错误|不符合|符合|不正确|对应正确|对应错误|不对|不全面|表述错误|表述正确)[\s、]*[：:，,]*[^。\n]{3,300}[。]?/gu;
const SUBJECT_FROM_BRACKET_PATTERN = /【[^】]*?((?:公基|行测|申论|言语|数量|判断推理|判断|资料|常识|时政|法律|经济|管理|公文|科技|人文|历史|地理|生物|物理|化学|英语|数学|逻辑|写作|面试)[^】]*)】/u;
const DATE_FROM_BRACKET_PATTERN = /(?:【|\[)[^】\]\[]*?(\d{4}[-年])?(\d{1,2})[-月](\d{1,2})\s*日?[^】\]\[]*(?:】|\])/u;
const INLINE_ANSWER_PATTERN = /(?:故正确答案为|正确答案为|答案为|答案选|选)\s*([A-H](?:\s*[、,，]\s*[A-H])?)/u;
const OPT_SEP = "[.、:：）)]";
const OPT_SEP_REGEX = new RegExp(`[A-H]${OPT_SEP}`, "u");
const OPT_SEP_NOT_XIANG = new RegExp(`[A-H]${OPT_SEP}(?!\\s*项)`, "u");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

function getDesktopPath() {
  return path.join(os.homedir(), "Desktop");
}

function getOutputDir(explicitDir) {
  return ensureDir(explicitDir || path.join(getDesktopPath(), OUTPUT_ROOT_NAME, OUTPUT_DIR_NAME));
}

function getOutputPaths(explicitDir) {
  const outputDir = getOutputDir(explicitDir);
  return {
    outputDir,
    htmlPath: path.join(outputDir, HTML_NAME),
    xmlPath: path.join(outputDir, XML_NAME)
  };
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function decodeXml(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (match, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeWhitespace(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function compactInline(value) {
  return normalizeWhitespace(value).replace(/\s+/g, " ").trim();
}

function todayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function firstMatch(text, regex) {
  const match = String(text || "").match(regex);
  return match ? normalizeWhitespace(match[1] || "") : "";
}

function stripTriggerText(text) {
  return normalizeWhitespace(
    String(text || "")
      .replace(/^小题复习(?:信息)?(?:储存|存储|整理|更新)?[：:\s-]*/u, "")
      .replace(/^错题复习(?:信息)?(?:储存|存储|整理|更新)?[：:\s-]*/u, "")
  );
}

function stripGreetingPreamble(text) {
  const before = String(text || "");
  const after = before.replace(GREETING_PREAMBLE_PATTERN, "");
  if (after.length < before.length * 0.3 && after.length < 20) {
    return before;
  }
  return after;
}

function stripTrailingNotes(text) {
  return String(text || "").replace(TRAILING_NOTE_PATTERN, "");
}

function stripPerOptionAnalysis(text) {
  const result = String(text || "").replace(PER_OPTION_ANALYSIS_PATTERN, "");
  return normalizeWhitespace(result);
}

function extractSubjectFromBracket(text) {
  const match = String(text || "").match(SUBJECT_FROM_BRACKET_PATTERN);
  if (match) {
    return compactInline(match[1]).slice(0, 36);
  }

  const bodyMatch = String(text || "").match(/(?:这是|今天的?|这次|我们来?做|来做)\s*(?:的?\s*)?((?:公基|行测|申论|言语|数量|判断推理|判断|资料|常识|时政|法律|经济|管理|公文|科技|人文|历史|地理|生物|物理|化学|英语|数学|逻辑|写作|面试)\s*(?:小题|题目|练习|试题|真题)?)/u);
  if (bodyMatch) {
    return compactInline(bodyMatch[1]).slice(0, 36);
  }

  return "";
}

function hasUnstructuredQuestionFormat(text) {
  const clean = String(text || "");
  const hasSectionLabels = /(?:题目|题干|解析|答案|正确答案|考点|知识点)\s*[：:]/u.test(clean);
  if (hasSectionLabels) return false;

  const hasOptionsInText = clean.split(/\n/).some((line) => OPTION_LINE_PATTERN.test(line));
  if (hasOptionsInText) return true;

  const hasInlineOptions = OPT_SEP_NOT_XIANG.test(clean);
  return hasInlineOptions;
}

function extractPerOptionAnalysisForExplanation(text) {
  const matches = [];
  const regex = new RegExp(PER_OPTION_ANALYSIS_PATTERN.source, PER_OPTION_ANALYSIS_PATTERN.flags);
  let match;
  while ((match = regex.exec(String(text || "")))) {
    matches.push(match[0].trim());
  }
  return matches.join("\n");
}

function shouldHandleReviewTrigger(text) {
  const clean = stripTriggerText(text);

  if (!clean || clean.length < 8 || ASSISTANT_RECEIPT_PATTERN.test(clean)) {
    return false;
  }

  if (!TRIGGER_PATTERN.test(clean)) {
    return false;
  }

  const hasOptions = clean.split(/\n/).some((line) => OPTION_LINE_PATTERN.test(line));
  const hasQuestion = QUESTION_PATTERN.test(clean) || hasOptions;
  const hasAnswer = ANSWER_PATTERN.test(clean);
  const explicitStore = /^(小题复习|错题复习)/u.test(String(text || "").trim());
  const isUnstructured = hasUnstructuredQuestionFormat(clean);

  return Boolean((explicitStore && hasQuestion) || (hasQuestion && hasAnswer) || (isUnstructured && hasOptions && (hasQuestion || hasAnswer)));
}

function readSection(text, labels, stopLabels) {
  const labelPattern = labels.map(escapeRegExp).join("|");
  const stopPattern = stopLabels.map(escapeRegExp).join("|");
  const regex = new RegExp(
    `(?:^|\\n)\\s*(?:${labelPattern})\\s*[：:]\\s*([\\s\\S]*?)(?=(?:\\n\\s*(?:${stopPattern})\\s*[：:])|\\n\\s*[A-H][\\.、:：\\)）]|$)`,
    "u"
  );
  return firstMatch(text, regex);
}

function removeLabeledPrefix(value, labels) {
  const labelPattern = labels.map(escapeRegExp).join("|");
  return normalizeWhitespace(String(value || "").replace(new RegExp(`^\\s*(?:${labelPattern})\\s*[：:]\\s*`, "u"), ""));
}

function splitReviewBlocks(text) {
  const clean = stripTriggerText(text);
  const marker = "\n<<<XIAOXIN_REVIEW_SPLIT>>>";
  const marked = clean.replace(
    /\n\s*(?=(?:第\s*\d+\s*题|题目|题干|问题)\s*[：:\d、.\s])/gu,
    marker
  );
  const blocks = marked
    .split("<<<XIAOXIN_REVIEW_SPLIT>>>")
    .map((block) => normalizeWhitespace(block))
    .filter(Boolean);

  return blocks.length ? blocks : [clean];
}

function cleanOptionText(value) {
  return normalizeWhitespace(String(value || "").replace(/——[^。\n]*$/u, "").replace(/--[^。\n]*$/u, ""));
}

function parseOptions(block) {
  const options = {};
  const lines = String(block || "").split(/\n/);

  for (const line of lines) {
    const inlineOptions = splitInlineOptions(line);
    if (Object.keys(inlineOptions).length >= 2) {
      Object.assign(options, inlineOptions);
    } else {
      const match = line.match(OPTION_LINE_PATTERN);
      if (match) {
        options[match[1].toUpperCase()] = cleanOptionText(match[2]);
      }
    }
  }

  return options;
}

function splitInlineOptions(line) {
  const splitPat = new RegExp(`(?=\\s${OPT_SEP_NOT_XIANG.source})`, "g");
  const parts = String(line || "").split(splitPat);

  if (parts.length < 2) return {};

  const options = {};
  for (let i = 0; i < parts.length; i++) {
    const trimmed = parts[i].trim();

    if (!trimmed) continue;

    const optMatch = trimmed.match(new RegExp(`^([A-H])${OPT_SEP}\\s*(.+)`, "su"));
    if (!optMatch) continue;

    let value = optMatch[2];
    const nextOptIdx = value.search(new RegExp(`\\s${OPT_SEP_NOT_XIANG.source}`, "u"));

    if (nextOptIdx > 0) {
      value = value.slice(0, nextOptIdx);
    }

    const analysisIdx = value.search(/\s(?:本题考查|本题|故正确答案|[A-H]项)/u);

    if (analysisIdx > 0) {
      value = value.slice(0, analysisIdx);
    }

    const cleanWs = value.replace(/[\s　]+/g, " ").trim();
    options[optMatch[1].toUpperCase()] = cleanOptionText(cleanWs);

  }

  return Object.keys(options).length >= 2 ? options : {};
}

function inferType(block, options) {
  const explicit = readSection(block, ["类型", "题型"], ["题目", "题干", "选项", "答案", "解析", "来源"]);
  if (explicit) {
    return compactInline(explicit).slice(0, 80);
  }

  const subject = readSection(block, ["科目", "分类"], ["类型", "题目", "题干", "选项", "答案", "解析", "来源"]);
  let prefix = subject ? compactInline(subject).slice(0, 36) : "";

  if (!prefix) {
    prefix = extractSubjectFromBracket(block) || "未分类";
  }

  if (Object.keys(options || {}).length >= 2) {
    return `${prefix} - 选择题`;
  }

  if (/判断/u.test(block)) {
    return `${prefix} - 判断题`;
  }

  if (/填空|____|（\s*）|\(\s*\)/u.test(block)) {
    return `${prefix} - 填空题`;
  }

  return `${prefix} - 简答题`;
}

function inferSource(block, fallback) {
  const source = readSection(block, ["来源", "出处"], ["日期", "类型", "题目", "题干", "选项", "答案", "解析", "考点", "知识点"]);
  if (source) {
    return compactInline(source).slice(0, 80);
  }

  const bracketMatch = String(block || "").match(/【([^】]{4,40})】/u);
  if (bracketMatch) {
    const bracketText = compactInline(bracketMatch[1]);
    if (bracketText && !/^\d{1,2}[月-]\d{1,2}/.test(bracketText) && bracketText.length >= 3 && !/^[周一二三四五六日]/u.test(bracketText)) {
      return bracketText.slice(0, 80);
    }
  }

  return compactInline(fallback || "桌宠自动整理").slice(0, 80);
}

function inferDate(block) {
  const explicit = readSection(block, ["日期", "时间"], ["类型", "题目", "题干", "选项", "答案", "解析", "来源"]);
  const clean = compactInline(explicit);
  const match = clean.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/u);

  if (match) {
    return `${match[1]}-${String(match[2]).padStart(2, "0")}-${String(match[3]).padStart(2, "0")}`;
  }

  const bracketMatch = String(block || "").match(DATE_FROM_BRACKET_PATTERN);
  if (bracketMatch) {
    const year = bracketMatch[1] ? Number.parseInt(String(bracketMatch[1]).replace(/[^\d]/g, "")) : new Date().getFullYear();
    const month = String(Number.parseInt(bracketMatch[2])).padStart(2, "0");
    const day = String(Number.parseInt(bracketMatch[3])).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  const plainMatch = String(block || "").match(/(\d{1,2})[月-](\d{1,2})\s*日/);
  if (plainMatch) {
    const year = new Date().getFullYear();
    const month = String(Number.parseInt(plainMatch[1])).padStart(2, "0");
    const day = String(Number.parseInt(plainMatch[2])).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  return todayString();
}

function cleanupQuestionText(question, options) {
  let clean = removeLabeledPrefix(question, ["题目", "题干", "问题", "小题"]);

  for (const [key, value] of Object.entries(options || {})) {
    const shortValue = value.replace(/——.*$/u, "").trim();
    const matchPattern = shortValue.length > 6
      ? `${escapeRegExp(key)}[\\.、:：\\)）]\\s*${escapeRegExp(shortValue.slice(0, 20))}[^\\n]{0,60}`
      : `${escapeRegExp(key)}[\\.、:：\\)）]\\s*${escapeRegExp(value)}`;
    clean = clean.replace(new RegExp(`\\n?\\s*${matchPattern}\\s*`, "u"), "\n");
  }

  return normalizeWhitespace(clean);
}

function parseQuestionFromBlock(block, options) {
  const question = readSection(
    block,
    ["题目", "题干", "问题", "小题"],
    ["选项", "答案", "正确答案", "参考答案", "解析", "解题思路", "考点", "知识点", "来源"]
  );

  if (question) {
    return cleanupQuestionText(question, options);
  }

  const stopLabels = ["答案", "正确答案", "参考答案", "解析", "解题思路", "本题考查", "考点分析", "知识梳理", "知识点", "来源"];
  const beforeAnswer = String(block || "").split(new RegExp(`\\n\\s*(?:${stopLabels.join("|")})\\s*[：:]`, "u"))[0] || "";

  if (hasUnstructuredQuestionFormat(block)) {
    const firstOptIdx = String(block || "").search(OPT_SEP_NOT_XIANG);
    if (firstOptIdx > 0) {
      const questionStem = String(block).slice(0, firstOptIdx);
      const cleaned = normalizeWhitespace(questionStem);
      if (cleaned.length > 4) {
        return cleanupQuestionText(cleaned, options);
      }
    }

    const withoutOptions = beforeAnswer
      .split(/\n/)
      .filter((line) => {
        if (OPTION_LINE_PATTERN.test(line)) return false;
        if (/^\s*(类型|题型|科目|日期|来源)\s*[：:]/u.test(line)) return false;
        if (/^\s*故正确答案/u.test(line)) return false;
        if (/^\s*本题/u.test(line)) return false;
        return true;
      })
      .join("\n");

    let cleaned = cleanupQuestionText(withoutOptions, options);
    cleaned = stripPerOptionAnalysis(cleaned);
    return normalizeWhitespace(cleaned);
  }

  const withoutOptions = beforeAnswer
    .split(/\n/)
    .filter((line) => !OPTION_LINE_PATTERN.test(line) && !/^\s*(类型|题型|科目|日期|来源)\s*[：:]/u.test(line))
    .join("\n");

  return cleanupQuestionText(withoutOptions, options);
}

function parseAnswerFromBlock(block) {
  const labeled = readSection(block, ["答案", "正确答案", "参考答案", "本题答案"], ["解析", "解题思路", "解释", "考点", "知识点", "来源", "题目", "题干"]);
  if (labeled) {
    return compactInline(labeled).slice(0, 160);
  }

  const fallback = firstMatch(block, INLINE_ANSWER_PATTERN);
  return compactInline(fallback).slice(0, 160);
}

function parseExplanationFromBlock(block) {
  const labeled = readSection(block, EXPLANATION_LABELS, ["考点", "知识点", "来源", "题目", "题干"]);
  if (labeled) {
    return normalizeWhitespace(labeled);
  }

  const labelPattern = EXPLANATION_LABELS.map(escapeRegExp).join("|");
  let index = String(block || "").search(new RegExp(`(?:${labelPattern})\\s*[：:]`, "u"));
  if (index < 0) {
    index = String(block || "").search(new RegExp(`(?:${labelPattern})`, "u"));
  }
  if (index >= 0) {
    const after = String(block).slice(index).replace(new RegExp(`^(${labelPattern})\\s*[：:]?`, "u"), "");
    return normalizeWhitespace(after);
  }

  const perOptionAnalysis = extractPerOptionAnalysisForExplanation(block);
  if (perOptionAnalysis) {
    return normalizeWhitespace(perOptionAnalysis);
  }

  const answerIndex = String(block || "").search(/(?:故正确答案为|正确答案为|答案为|本题答案)/u);
  if (answerIndex > 20) {
    return normalizeWhitespace(String(block).slice(0, answerIndex).replace(/^[^。\n]*[。\n]/, ""));
  }

  return "";
}

function parseKnowledgeFromBlock(block) {
  const labeled = readSection(block, ["考点", "知识点"], ["来源", "题目", "题干", "答案", "解析"]);
  if (labeled) {
    return compactInline(labeled).slice(0, 180);
  }

  const bracketSubject = extractSubjectFromBracket(block);
  if (bracketSubject) {
    return compactInline(bracketSubject).slice(0, 180);
  }

  const match = String(block || "").match(/(?:本题考查|考点|涉及考点|涉及知识点|考察|考查)[：:\s]*([^。\n]{2,80})[。\n]?/u);
  return match ? compactInline(match[1]).slice(0, 180) : "";
}

function parseMessageRecords(messageText, source) {
  let clean = stripTriggerText(messageText);
  if (!clean) {
    return [];
  }

  const originalSubject = extractSubjectFromBracket(String(messageText || ""));

  clean = stripGreetingPreamble(clean);
  clean = stripTrailingNotes(clean);
  clean = normalizeWhitespace(clean);

  if (!clean || clean.length < 6) {
    return [];
  }

  return splitReviewBlocks(clean)
    .map((block) => {
      block = stripTrailingNotes(block);

      const options = parseOptions(block);
      let question = parseQuestionFromBlock(block, options);

      if (hasUnstructuredQuestionFormat(block)) {
        question = stripPerOptionAnalysis(question);
        question = stripTrailingNotes(question);
        question = normalizeWhitespace(question);
      }

      const answer = parseAnswerFromBlock(block);
      let explanation = parseExplanationFromBlock(block);

      if (!explanation && hasUnstructuredQuestionFormat(block)) {
        const perOptExplanation = extractPerOptionAnalysisForExplanation(block);
        if (perOptExplanation) {
          explanation = normalizeWhitespace(perOptExplanation);
        }
      }


      if (compactInline(question).length < 6 || (!answer && !explanation)) {
        return null;
      }

      let knowledge = parseKnowledgeFromBlock(block);
      if (!knowledge && originalSubject) {
        knowledge = compactInline(originalSubject).slice(0, 180);
      }

      let type = inferType(block, options);
      if ((!type || type.startsWith("未分类")) && originalSubject) {
        const subjectPrefix = compactInline(originalSubject).slice(0, 36);
        type = type ? type.replace("未分类", subjectPrefix) : `${subjectPrefix} - 选择题`;
      }

      return normalizeRecord({
        date: inferDate(block),
        type,
        question,
        options,
        answer,
        explanation,
        knowledge,
        source: inferSource(block, source),
        createdAt: new Date().toISOString()
      });
    })
    .filter(Boolean);
}

function getTag(block, tagName) {
  const safeTag = escapeRegExp(tagName);
  const regex = new RegExp(`<${safeTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safeTag}>`, "u");
  return normalizeWhitespace(decodeXml(firstMatch(block, regex)));
}

function parseExistingXml(xmlPath) {
  if (!xmlPath || !fs.existsSync(xmlPath)) {
    return [];
  }

  const xml = fs.readFileSync(xmlPath, "utf8");
  const records = [];
  const blocks = xml.match(/<题目(?:\s[^>]*)?>[\s\S]*?<\/题目>/gu) || [];

  for (const block of blocks) {
    const options = {};
    const optionBlock = getTag(block, "选项");
    for (const key of "ABCDEFGH") {
      const value = getTag(optionBlock, key);
      if (value) {
        options[key] = value;
      }
    }

    const id = firstMatch(block, /<题目(?:\s[^>]*)?\sid=["']?([^"'\s>]+)["']?[^>]*>/u);
    const record = normalizeRecord({
      id,
      date: getTag(block, "日期"),
      type: getTag(block, "类型"),
      question: getTag(block, "题干") || getTag(block, "题目"),
      options,
      answer: getTag(block, "答案"),
      explanation: getTag(block, "解析"),
      questionImage: decodeXml(firstMatch(block, /<题目图片(?:\s[^>]*)?>([\s\S]*?)<\/题目图片>/u)),
      explanationImage: decodeXml(firstMatch(block, /<解析图片(?:\s[^>]*)?>([\s\S]*?)<\/解析图片>/u)),
      knowledge: getTag(block, "知识点") || getTag(block, "考点"),
      source: getTag(block, "来源") || "小题复习",
      createdAt: getTag(block, "创建时间")
    });

    if (record.question) {
      records.push(record);
    }
  }

  return records;
}

function normalizeRecord(record) {
  const options = {};
  for (const [key, value] of Object.entries(record.options || {})) {
    const clean = normalizeWhitespace(value);
    if (clean) {
      options[String(key || "").toUpperCase()] = clean;
    }
  }

  return {
    id: String(record.id || ""),
    date: record.date || todayString(),
    type: compactInline(record.type || "未分类 - 小题"),
    question: normalizeWhitespace(record.question),
    options,
    answer: compactInline(record.answer),
    explanation: normalizeWhitespace(record.explanation),
    questionImage: record.questionImage || "",
    explanationImage: record.explanationImage || "",
    knowledge: compactInline(record.knowledge),
    source: compactInline(record.source || "桌宠自动整理"),
    createdAt: record.createdAt || new Date().toISOString()
  };
}

function recordKey(record) {
  const keyText = [
    compactInline(record.question).toLowerCase(),
    compactInline(record.answer).toLowerCase()
  ].join("|");

  return crypto.createHash("sha1").update(keyText, "utf8").digest("hex");
}

function preferLonger(current, incoming, field) {
  const currentValue = String(current[field] || "");
  const incomingValue = String(incoming[field] || "");
  return incomingValue.length > currentValue.length ? incomingValue : currentValue;
}

function mergeRecords(existingRecords, incomingRecords) {
  const map = new Map();

  for (const record of existingRecords) {
    if (!record.question) {
      continue;
    }
    map.set(recordKey(record), normalizeRecord(record));
  }

  for (const incoming of incomingRecords) {
    const key = recordKey(incoming);
    const current = map.get(key);

    if (!current) {
      map.set(key, normalizeRecord(incoming));
      continue;
    }

    map.set(key, normalizeRecord({
      ...current,
      date: current.date || incoming.date,
      type: incoming.type && incoming.type !== "未分类 - 小题" ? incoming.type : current.type,
      options: Object.keys(incoming.options || {}).length >= Object.keys(current.options || {}).length ? incoming.options : current.options,
      answer: incoming.answer || current.answer,
      explanation: preferLonger(current, incoming, "explanation"),
      knowledge: incoming.knowledge || current.knowledge,
      source: incoming.source || current.source,
      createdAt: current.createdAt || incoming.createdAt
    }));
  }

  return Array.from(map.values())
    .sort((left, right) => {
      const byDate = String(right.date || "").localeCompare(String(left.date || ""));
      if (byDate) {
        return byDate;
      }
      return String(right.createdAt || "").localeCompare(String(left.createdAt || ""));
    })
    .map((record, index) => ({
      ...record,
      id: String(index + 1)
    }));
}

function buildXml(records) {
  const lines = [
    "<?xml version='1.0' encoding='utf-8'?>",
    "<小题复习>"
  ];

  for (const record of records) {
    lines.push(`  <题目 id="${escapeXml(record.id)}">`);
    lines.push(`    <日期>${escapeXml(record.date)}</日期>`);
    lines.push(`    <类型>${escapeXml(record.type)}</类型>`);
    lines.push(`    <题干>${escapeXml(record.question)}</题干>`);
    lines.push("    <选项>");
    for (const key of Object.keys(record.options || {}).sort()) {
      lines.push(`      <${key}>${escapeXml(record.options[key])}</${key}>`);
    }
    lines.push("    </选项>");
    lines.push(`    <答案>${escapeXml(record.answer)}</答案>`);
    lines.push(`    <解析>${escapeXml(record.explanation)}</解析>`);
    if (record.questionImage) {
      lines.push(`    <题目图片><![CDATA[${record.questionImage}]]></题目图片>`);
    }
    if (record.explanationImage) {
      lines.push(`    <解析图片><![CDATA[${record.explanationImage}]]></解析图片>`);
    }
    if (record.knowledge) {
      lines.push(`    <知识点>${escapeXml(record.knowledge)}</知识点>`);
    }
    lines.push(`    <来源>${escapeXml(record.source)}</来源>`);
    lines.push(`    <创建时间>${escapeXml(record.createdAt)}</创建时间>`);
    lines.push("  </题目>");
  }

  lines.push("</小题复习>");
  return `${lines.join("\n")}\n`;
}

function serializeForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function countBy(records, getter) {
  const map = new Map();
  for (const record of records) {
    const key = getter(record) || "未分类";
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"));
}

function buildHtml(records) {
  const generatedAt = new Date().toLocaleString("zh-CN", { hour12: false });
  const typeCounts = countBy(records, (record) => record.type);
  const dateCounts = countBy(records, (record) => record.date);
  const sourceCounts = countBy(records, (record) => record.source);
  const latestDate = records[0] ? records[0].date : "暂无";
  const payload = records.map((record) => ({
    ...record,
    searchable: compactInline([
      record.date,
      record.type,
      record.question,
      Object.values(record.options || {}).join(" "),
      record.answer,
      record.explanation,
      record.knowledge,
      record.source
    ].join(" "))
  }));

  const cards = records
    .map((record) => {
      const optionHtml = Object.entries(record.options || {})
        .map(([key, value]) => `<li><b>${escapeHtml(key)}</b><span>${escapeHtml(value)}</span></li>`)
        .join("");
      const knowledge = record.knowledge ? `<span class="tag">${escapeHtml(record.knowledge)}</span>` : "";

      return `<article class="question-card" data-id="${escapeHtml(record.id)}">
        <div class="card-top">
          <span class="badge">${escapeHtml(record.type)}</span>
          <span>${escapeHtml(record.date)}</span>
        </div>
        <h2>${escapeHtml(record.question)}</h2>
        ${optionHtml ? `<ol class="options">${optionHtml}</ol>` : ""}
        <div class="answer-row">
          <strong>答案</strong>
          <span>${escapeHtml(record.answer || "未填写")}</span>
        </div>
        <div class="explanation">
          <strong>解析</strong>
          <p>${escapeHtml(record.explanation || "暂无解析").replace(/\n/g, "<br>")}</p>
        </div>
        <div class="meta">
          ${knowledge}
          <span class="tag">来源：${escapeHtml(record.source)}</span>
        </div>
      </article>`;
    })
    .join("\n");

  const sidebarGroups = (title, items, kind) => `<section class="side-card">
    <h3>${escapeHtml(title)}</h3>
    ${items.slice(0, 18).map(([name, count]) => `<button class="filter-button" type="button" data-kind="${escapeHtml(kind)}" data-value="${escapeHtml(name)}"><span>${escapeHtml(name)}</span><b>${count}</b></button>`).join("")}
  </section>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>小题复习汇总</title>
  <style>
    :root {
      color-scheme: light;
      --ink: #172321;
      --muted: #66736f;
      --line: rgba(23, 35, 33, 0.12);
      --accent: #0b7d7b;
      --accent-2: #f08754;
      --paper: #fffdf7;
      --soft: #eef8f6;
      --panel: rgba(255, 255, 255, 0.88);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--ink);
      font: 15px/1.65 "Microsoft YaHei", "Segoe UI", sans-serif;
      background:
        radial-gradient(circle at 12% 8%, rgba(11, 125, 123, 0.14), transparent 28%),
        radial-gradient(circle at 88% 0%, rgba(240, 135, 84, 0.16), transparent 30%),
        linear-gradient(135deg, #fffaf0 0%, #f3fbfa 100%);
    }
    header {
      position: sticky;
      top: 0;
      z-index: 5;
      border-bottom: 1px solid var(--line);
      background: rgba(255, 253, 247, 0.92);
      backdrop-filter: blur(14px);
    }
    .header-inner {
      max-width: 1320px;
      margin: 0 auto;
      padding: 18px 24px;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 18px;
      align-items: center;
    }
    h1 {
      margin: 0;
      font-size: 26px;
      letter-spacing: 0;
    }
    .subtitle {
      margin: 2px 0 0;
      color: var(--muted);
      font-size: 13px;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(92px, 1fr));
      gap: 10px;
    }
    .stat {
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
      min-width: 96px;
    }
    .stat strong {
      display: block;
      color: var(--accent);
      font-size: 20px;
      line-height: 1.1;
    }
    .stat span {
      color: var(--muted);
      font-size: 12px;
    }
    main {
      max-width: 1320px;
      margin: 0 auto;
      padding: 22px 24px 42px;
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      gap: 18px;
    }
    aside {
      display: flex;
      flex-direction: column;
      gap: 12px;
      position: sticky;
      top: 92px;
      align-self: start;
      max-height: calc(100vh - 110px);
      overflow: auto;
      padding-right: 2px;
    }
    .side-card, .toolbar, .question-card {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
      box-shadow: 0 14px 35px rgba(32, 28, 20, 0.06);
    }
    .side-card {
      padding: 14px;
    }
    .side-card h3 {
      margin: 0 0 10px;
      font-size: 14px;
      color: var(--accent);
    }
    .filter-button {
      width: 100%;
      min-height: 34px;
      margin: 4px 0;
      padding: 7px 9px;
      display: flex;
      justify-content: space-between;
      gap: 8px;
      border: 1px solid transparent;
      border-radius: 7px;
      color: var(--ink);
      background: transparent;
      cursor: pointer;
      text-align: left;
      font: inherit;
    }
    .filter-button:hover, .filter-button.active {
      border-color: rgba(11, 125, 123, 0.28);
      background: var(--soft);
    }
    .filter-button span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .toolbar {
      margin-bottom: 14px;
      padding: 14px;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 10px;
      align-items: center;
    }
    .search {
      min-height: 42px;
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 0 13px;
      font: inherit;
      background: #fff;
    }
    .clear-button {
      min-height: 42px;
      border: 0;
      border-radius: 8px;
      padding: 0 16px;
      color: #fff;
      background: var(--accent);
      font: inherit;
      cursor: pointer;
    }
    .result-info {
      grid-column: 1 / -1;
      color: var(--muted);
      font-size: 13px;
    }
    .cards {
      display: grid;
      gap: 14px;
    }
    .question-card {
      padding: 18px;
      animation: rise 0.28s ease both;
    }
    @keyframes rise {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .card-top, .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      color: var(--muted);
      font-size: 13px;
    }
    .badge, .tag {
      display: inline-flex;
      align-items: center;
      min-height: 26px;
      border-radius: 999px;
      padding: 3px 10px;
      background: var(--soft);
      color: var(--accent);
    }
    .question-card h2 {
      margin: 12px 0;
      font-size: 18px;
      line-height: 1.55;
    }
    .options {
      list-style: none;
      margin: 0 0 12px;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .options li {
      display: grid;
      grid-template-columns: 28px 1fr;
      gap: 8px;
      padding: 9px 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.72);
    }
    .options b {
      color: var(--accent-2);
    }
    .statement-list {
      display: grid;
      gap: 8px;
      margin: 10px 0 12px;
      padding: 10px;
      border: 1px solid rgba(11, 125, 123, 0.18);
      border-radius: 8px;
      background: rgba(11, 125, 123, 0.07);
    }
    .statement-card {
      display: grid;
      grid-template-columns: 34px 1fr;
      gap: 8px;
      align-items: start;
      padding: 8px 10px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.82);
    }
    .statement-no {
      color: var(--accent-2);
      font-weight: 700;
      font-size: 16px;
    }
    .missing-statement {
      margin: 10px 0 12px;
      padding: 10px 12px;
      border: 1px dashed rgba(189, 75, 75, 0.34);
      border-radius: 8px;
      color: var(--danger);
      background: var(--danger-soft);
    }
    .combo-list {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 5px;
      vertical-align: middle;
    }
    .combo-token {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      min-height: 26px;
      border-radius: 999px;
      color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
    .answer-row {
      display: grid;
      grid-template-columns: 54px 1fr;
      gap: 10px;
      align-items: start;
      margin: 12px 0;
      padding: 10px 12px;
      border-left: 4px solid var(--accent);
      background: var(--soft);
      border-radius: 6px;
    }
    .explanation {
      margin: 12px 0;
    }
    .explanation strong {
      color: var(--accent);
    }
    .explanation p {
      margin: 6px 0 0;
      white-space: normal;
    }
    .empty {
      padding: 42px;
      text-align: center;
      color: var(--muted);
      border: 1px dashed var(--line);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.58);
    }
    @media (max-width: 880px) {
      .header-inner, main {
        grid-template-columns: 1fr;
      }
      aside {
        position: static;
        max-height: none;
      }
      .options {
        grid-template-columns: 1fr;
      }
      .stats {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
  </style>
</head>
<body>
  <header>
    <div class="header-inner">
      <div>
        <h1>小题复习汇总</h1>
        <p class="subtitle">自动接收桌宠聊天和 ClawBot / OpenClaw 微信消息中的题目、答案与解析。生成时间：${escapeHtml(generatedAt)}</p>
      </div>
      <div class="stats">
        <div class="stat"><strong>${records.length}</strong><span>题目总数</span></div>
        <div class="stat"><strong>${typeCounts.length}</strong><span>题型/分类</span></div>
        <div class="stat"><strong>${escapeHtml(latestDate)}</strong><span>最近日期</span></div>
      </div>
    </div>
  </header>
  <main>
    <aside>
      ${sidebarGroups("按日期", dateCounts, "date")}
      ${sidebarGroups("按类型", typeCounts, "type")}
      ${sidebarGroups("按来源", sourceCounts, "source")}
    </aside>
    <section>
      <div class="toolbar">
        <input id="searchInput" class="search" type="search" placeholder="搜索题干、选项、答案、解析、知识点..." />
        <button id="clearButton" class="clear-button" type="button">重置</button>
        <div id="resultInfo" class="result-info">共 ${records.length} 道题。</div>
      </div>
      <div id="cards" class="cards">
        ${cards || '<div class="empty">暂无小题。把包含“题目 + 答案/解析”的内容发给小昕即可自动整理。</div>'}
      </div>
    </section>
  </main>
  <script>
    const records = ${serializeForScript(payload)};
    const cards = Array.from(document.querySelectorAll(".question-card"));
    const searchInput = document.getElementById("searchInput");
    const resultInfo = document.getElementById("resultInfo");
    const clearButton = document.getElementById("clearButton");
    let activeFilter = null;

    function normalize(text) {
      return String(text || "").toLowerCase().replace(/\\s+/g, " ").trim();
    }

    function applyFilters() {
      const query = normalize(searchInput.value);
      let visible = 0;

      cards.forEach((card) => {
        const record = records.find((item) => String(item.id) === String(card.dataset.id));
        const matchesQuery = !query || normalize(record.searchable).includes(query);
        const matchesFilter = !activeFilter || String(record[activeFilter.kind] || "") === activeFilter.value;
        const show = matchesQuery && matchesFilter;
        card.hidden = !show;
        if (show) {
          visible += 1;
        }
      });

      resultInfo.textContent = activeFilter
        ? "当前筛选 " + activeFilter.value + "，显示 " + visible + " / " + records.length + " 道题。"
        : "显示 " + visible + " / " + records.length + " 道题。";
    }

    document.querySelectorAll(".filter-button").forEach((button) => {
      button.addEventListener("click", () => {
        const next = { kind: button.dataset.kind, value: button.dataset.value };
        const same = activeFilter && activeFilter.kind === next.kind && activeFilter.value === next.value;
        activeFilter = same ? null : next;
        document.querySelectorAll(".filter-button").forEach((item) => item.classList.remove("active"));
        if (!same) {
          button.classList.add("active");
        }
        applyFilters();
      });
    });

    searchInput.addEventListener("input", applyFilters);
    clearButton.addEventListener("click", () => {
      activeFilter = null;
      searchInput.value = "";
      document.querySelectorAll(".filter-button").forEach((item) => item.classList.remove("active"));
      applyFilters();
      searchInput.focus();
    });
  </script>
</body>
</html>`;
}

function buildReviewPracticeHtml(records) {
  const generatedAt = new Date().toLocaleString("zh-CN", { hour12: false });
  const payload = records.map((record) => ({
    ...record,
    searchable: compactInline([
      record.date,
      record.type,
      record.question,
      Object.values(record.options || {}).join(" "),
      record.answer,
      record.explanation,
      record.knowledge,
      record.source
    ].join(" "))
  }));
  const typeCounts = countBy(records, (record) => record.type);
  const dateCounts = countBy(records, (record) => record.date);
  const sourceCounts = countBy(records, (record) => record.source);
  const latestDate = records[0] ? records[0].date : "暂无";
  const typeBadges = typeCounts
    .slice(0, 8)
    .map(([name, count]) => `<button class="chip filter-chip" type="button" data-kind="type" data-value="${escapeHtml(name)}">${escapeHtml(name)}<b>${count}</b></button>`)
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>小题复习</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f7f6ef;
      --paper: rgba(255, 255, 255, 0.92);
      --paper-solid: #fffdf8;
      --ink: #182421;
      --muted: #68756f;
      --line: rgba(22, 37, 34, 0.12);
      --accent: #0b7d7b;
      --accent-2: #e57d4f;
      --accent-soft: rgba(11, 125, 123, 0.12);
      --danger: #bd4b4b;
      --danger-soft: rgba(189, 75, 75, 0.12);
      --ok: #287d4b;
      --ok-soft: rgba(40, 125, 75, 0.12);
      --shadow: 0 18px 44px rgba(32, 28, 20, 0.08);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      color: var(--ink);
      font: 15px/1.65 "Microsoft YaHei", "Segoe UI", sans-serif;
      background:
        radial-gradient(circle at 8% 8%, rgba(11, 125, 123, 0.16), transparent 30%),
        radial-gradient(circle at 88% 0%, rgba(229, 125, 79, 0.16), transparent 32%),
        linear-gradient(135deg, #fff9ee 0%, #eef9f7 100%);
    }
    button, input, select {
      font: inherit;
    }
    button {
      cursor: pointer;
    }
    button:disabled {
      cursor: not-allowed;
      opacity: 0.52;
    }
    .app-shell {
      max-width: 1380px;
      margin: 0 auto;
      padding: 22px;
    }
    .hero {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 18px;
      align-items: end;
      padding: 22px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--paper);
      box-shadow: var(--shadow);
      backdrop-filter: blur(16px);
    }
    h1, h2, h3, p {
      margin-top: 0;
    }
    h1 {
      margin-bottom: 6px;
      font-size: 30px;
      letter-spacing: 0;
    }
    .subtitle {
      margin: 0;
      color: var(--muted);
    }
    .hero-stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(92px, 1fr));
      gap: 10px;
    }
    .stat {
      min-width: 98px;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.72);
    }
    .stat strong {
      display: block;
      color: var(--accent);
      font-size: 22px;
      line-height: 1.15;
    }
    .stat span {
      color: var(--muted);
      font-size: 12px;
    }
    .nav {
      margin: 14px 0;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .tab-button, .primary-button, .ghost-button, .danger-button {
      min-height: 40px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 0 14px;
      color: var(--ink);
      background: var(--paper);
    }
    .tab-button.active, .primary-button {
      border-color: var(--accent);
      color: #fff;
      background: var(--accent);
    }
    .danger-button {
      color: var(--danger);
      background: var(--danger-soft);
      border-color: rgba(189, 75, 75, 0.2);
    }
    .main-grid {
      display: grid;
      grid-template-columns: 290px minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }
    aside, .panel, .question-card, .quiz-card, .data-card {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--paper);
      box-shadow: var(--shadow);
    }
    aside {
      position: sticky;
      top: 16px;
      padding: 14px;
      display: grid;
      gap: 12px;
      max-height: calc(100vh - 32px);
      overflow: auto;
    }
    .side-title {
      margin: 0;
      color: var(--accent);
      font-size: 14px;
    }
    .search {
      width: 100%;
      min-height: 42px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 0 12px;
      background: #fff;
    }
    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chip {
      min-height: 32px;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 3px 10px;
      color: var(--accent);
      background: var(--accent-soft);
    }
    .chip b {
      margin-left: 6px;
    }
    .chip.active {
      color: #fff;
      background: var(--accent);
      border-color: var(--accent);
    }
    .filter-list {
      display: grid;
      gap: 5px;
    }
    .filter-button {
      min-height: 34px;
      display: flex;
      justify-content: space-between;
      gap: 8px;
      border: 1px solid transparent;
      border-radius: 7px;
      padding: 6px 8px;
      color: var(--ink);
      background: transparent;
      text-align: left;
    }
    .filter-button:hover, .filter-button.active {
      background: var(--accent-soft);
      border-color: rgba(11, 125, 123, 0.24);
    }
    .filter-button span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .panel {
      padding: 16px;
      min-height: 580px;
    }
    .panel-view {
      display: none;
    }
    .panel-view.active {
      display: block;
      animation: rise 0.22s ease both;
    }
    @keyframes rise {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px;
      align-items: center;
      margin-bottom: 14px;
      color: var(--muted);
    }
    .card-list {
      display: grid;
      gap: 12px;
    }
    .question-card {
      padding: 16px;
      box-shadow: none;
      background: rgba(255, 255, 255, 0.72);
    }
    .question-card h3, .quiz-card h3 {
      margin: 10px 0;
      font-size: 18px;
      line-height: 1.55;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
      color: var(--muted);
      font-size: 13px;
    }
    .answer-box, .explain-box {
      margin-top: 10px;
      padding: 11px 12px;
      border-radius: 8px;
      background: var(--accent-soft);
    }
    .explain-box {
      background: rgba(255, 255, 255, 0.74);
      border: 1px solid var(--line);
    }
    .options {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin: 10px 0;
    }
    .options li {
      display: grid;
      grid-template-columns: 30px 1fr;
      gap: 8px;
      align-items: start;
      min-height: 46px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 9px 10px;
      background: #fff;
      list-style: none;
    }
    .option-button {
      min-height: 46px;
      display: grid;
      grid-template-columns: 30px 1fr;
      gap: 8px;
      align-items: start;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 9px 10px;
      background: #fff;
      color: var(--ink);
      text-align: left;
    }
    .option-button.selected {
      border-color: var(--accent);
      background: var(--accent-soft);
    }
    .option-button.correct {
      border-color: var(--ok);
      background: var(--ok-soft);
    }
    .option-button.wrong {
      border-color: var(--danger);
      background: var(--danger-soft);
    }
    .option-key {
      color: var(--accent-2);
      font-weight: 700;
    }
    .statement-list {
      display: grid;
      gap: 8px;
      margin: 10px 0 12px;
      padding: 10px;
      border: 1px solid rgba(11, 125, 123, 0.18);
      border-radius: 8px;
      background: rgba(11, 125, 123, 0.07);
    }
    .statement-card {
      display: grid;
      grid-template-columns: 34px 1fr;
      gap: 8px;
      align-items: start;
      padding: 8px 10px;
      border-radius: 7px;
      background: rgba(255, 255, 255, 0.82);
    }
    .statement-no {
      color: var(--accent-2);
      font-weight: 700;
      font-size: 16px;
    }
    .missing-statement {
      margin: 10px 0 12px;
      padding: 10px 12px;
      border: 1px dashed rgba(189, 75, 75, 0.34);
      border-radius: 8px;
      color: var(--danger);
      background: var(--danger-soft);
    }
    .combo-list {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 5px;
      vertical-align: middle;
    }
    .combo-token {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      min-height: 26px;
      border-radius: 999px;
      color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
    .quiz-layout {
      display: grid;
      gap: 14px;
    }
    .quiz-controls {
      display: grid;
      grid-template-columns: repeat(4, minmax(120px, 1fr)) auto;
      gap: 10px;
      align-items: end;
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.7);
    }
    label span {
      display: block;
      margin-bottom: 4px;
      color: var(--muted);
      font-size: 12px;
    }
    select, .answer-input {
      width: 100%;
      min-height: 40px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 0 10px;
      background: #fff;
    }
    .quiz-card {
      padding: 18px;
      box-shadow: none;
    }
    .progress {
      height: 8px;
      overflow: hidden;
      border-radius: 999px;
      background: rgba(11, 125, 123, 0.12);
    }
    .progress span {
      display: block;
      height: 100%;
      width: 0;
      background: linear-gradient(90deg, var(--accent), var(--accent-2));
      transition: width 0.25s ease;
    }
    .quiz-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .result-banner {
      display: none;
      margin-top: 12px;
      padding: 12px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.8);
    }
    .result-banner.show {
      display: block;
    }
    .result-banner.correct {
      border-color: rgba(40, 125, 75, 0.25);
      background: var(--ok-soft);
    }
    .result-banner.wrong {
      border-color: rgba(189, 75, 75, 0.25);
      background: var(--danger-soft);
    }
    .wrong-grid, .data-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .data-card {
      padding: 14px;
      box-shadow: none;
      background: rgba(255, 255, 255, 0.72);
    }
    .data-card strong {
      display: block;
      color: var(--accent);
      font-size: 24px;
    }
    .bar-list {
      display: grid;
      gap: 10px;
    }
    .bar-row {
      display: grid;
      grid-template-columns: minmax(120px, 220px) 1fr 44px;
      gap: 10px;
      align-items: center;
    }
    .bar-track {
      height: 12px;
      overflow: hidden;
      border-radius: 999px;
      background: rgba(11, 125, 123, 0.12);
    }
    .bar-track span {
      display: block;
      height: 100%;
      width: 0;
      background: linear-gradient(90deg, var(--accent), var(--accent-2));
      transition: width 0.35s ease;
    }
    .empty {
      padding: 48px 18px;
      text-align: center;
      color: var(--muted);
      border: 1px dashed var(--line);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.58);
    }
    .hidden {
      display: none !important;
    }
    .judgment-reasoning-badge {
      display: inline-flex;
      align-items: center;
      min-height: 28px;
      border-radius: 999px;
      padding: 3px 12px;
      background: linear-gradient(135deg, #e57d4f, #d46a3c);
      color: #fff;
      font-weight: 600;
      font-size: 13px;
    }
    .img-container {
      margin: 10px 0;
      position: relative;
      border: 1px solid var(--line);
      border-radius: 8px;
      overflow: hidden;
      background: rgba(0,0,0,0.02);
    }
    .img-container img {
      display: block;
      max-width: 100%;
      max-height: 420px;
      width: auto;
      height: auto;
      margin: 0 auto;
      cursor: zoom-in;
      transition: transform 0.2s ease;
    }
    .img-container img:hover {
      transform: scale(1.01);
    }
    .img-label {
      position: absolute;
      top: 8px;
      left: 8px;
      padding: 2px 8px;
      border-radius: 4px;
      background: rgba(0,0,0,0.55);
      color: #fff;
      font-size: 11px;
      pointer-events: none;
    }
    .img-upload-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 6px 14px;
      border: 1px dashed var(--line);
      border-radius: 8px;
      color: var(--muted);
      background: transparent;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      transition: border-color 0.2s, color 0.2s;
    }
    .img-upload-btn:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .img-upload-btn.has-image {
      border-style: solid;
      border-color: var(--accent-2);
      color: var(--accent-2);
      background: rgba(240, 135, 84, 0.08);
    }
    .img-delete-btn {
      display: none;
      position: absolute;
      top: 8px;
      right: 8px;
      min-height: 26px;
      min-width: 26px;
      padding: 2px 6px;
      border: 0;
      border-radius: 4px;
      background: rgba(189, 75, 75, 0.85);
      color: #fff;
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
    }
    .img-container:hover .img-delete-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .img-modal-overlay {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(0,0,0,0.82);
      justify-content: center;
      align-items: center;
      cursor: zoom-out;
    }
    .img-modal-overlay.show {
      display: flex;
    }
    .img-modal-overlay img {
      max-width: 92vw;
      max-height: 92vh;
      object-fit: contain;
      border-radius: 4px;
      box-shadow: 0 12px 48px rgba(0,0,0,0.5);
    }
    .img-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 8px;
    }
    @media (max-width: 980px) {
      .hero, .main-grid, .quiz-controls {
        grid-template-columns: 1fr;
      }
      aside {
        position: static;
        max-height: none;
      }
      .hero-stats, .wrong-grid, .data-grid, .options {
        grid-template-columns: 1fr;
      }
      .bar-row {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="hero">
      <div>
        <h1>小题复习</h1>
        <p class="subtitle">收集题目只是入口，现在这里也能做题、看解析、沉淀错题和查看复习数据。生成时间：${escapeHtml(generatedAt)}</p>
      </div>
      <div class="hero-stats">
        <div class="stat"><strong>${records.length}</strong><span>题目总数</span></div>
        <div class="stat"><strong>${typeCounts.length}</strong><span>分类数量</span></div>
        <div class="stat"><strong id="heroWrongCount">0</strong><span>错题数</span></div>
        <div class="stat"><strong>${escapeHtml(latestDate)}</strong><span>最近更新</span></div>
      </div>
    </header>

    <nav class="nav" aria-label="复习功能">
      <button class="tab-button active" type="button" data-tab="library">题库</button>
      <button class="tab-button" type="button" data-tab="practice">开始做题</button>
      <button class="tab-button" type="button" data-tab="wrong">错题本</button>
      <button class="tab-button" type="button" data-tab="judgment">判断推理</button>
      <button class="tab-button" type="button" data-tab="data">数据中心</button>
    </nav>

    <div class="main-grid">
      <aside>
        <section>
          <h2 class="side-title">检索题库</h2>
          <input id="searchInput" class="search" type="search" placeholder="搜题干、选项、答案、解析..." />
        </section>
        <section>
          <h2 class="side-title">高频分类</h2>
          <div id="typeChips" class="chip-row">
            ${typeBadges || '<span class="chip">暂无分类</span>'}
          </div>
        </section>
        <section>
          <h2 class="side-title">按日期</h2>
          <div class="filter-list">
            ${dateCounts.slice(0, 16).map(([name, count]) => `<button class="filter-button" type="button" data-kind="date" data-value="${escapeHtml(name)}"><span>${escapeHtml(name)}</span><b>${count}</b></button>`).join("")}
          </div>
        </section>
        <section>
          <h2 class="side-title">按来源</h2>
          <div class="filter-list">
            ${sourceCounts.slice(0, 10).map(([name, count]) => `<button class="filter-button" type="button" data-kind="source" data-value="${escapeHtml(name)}"><span>${escapeHtml(name)}</span><b>${count}</b></button>`).join("")}
          </div>
        </section>
        <button id="clearFilterButton" class="ghost-button" type="button">清空筛选</button>
      </aside>

      <main class="panel">
        <section id="libraryView" class="panel-view active">
          <div class="toolbar">
            <strong>题库浏览</strong>
            <span id="libraryInfo">共 ${records.length} 道题</span>
          </div>
          <div id="libraryList" class="card-list"></div>
        </section>

        <section id="practiceView" class="panel-view">
          <div class="quiz-layout">
            <div class="quiz-controls">
              <label>
                <span>练习范围</span>
                <select id="practiceScope">
                  <option value="filtered">当前筛选</option>
                  <option value="all">全部题目</option>
                  <option value="wrong">只练错题</option>
                  <option value="unseen">未做题目</option>
                </select>
              </label>
              <label>
                <span>出题顺序</span>
                <select id="practiceMode">
                  <option value="random">随机</option>
                  <option value="sequential">顺序</option>
                </select>
              </label>
              <label>
                <span>题量</span>
                <select id="practiceCount">
                  <option value="5">5 题</option>
                  <option value="10" selected>10 题</option>
                  <option value="20">20 题</option>
                  <option value="9999">全部</option>
                </select>
              </label>
              <label>
                <span>解析显示</span>
                <select id="explainMode">
                  <option value="after">答题后显示</option>
                  <option value="always">始终显示</option>
                </select>
              </label>
              <button id="startPracticeButton" class="primary-button" type="button">开始</button>
            </div>

            <div id="quizEmpty" class="empty">选择范围后点击“开始”，小昕会按你的题库出题。</div>
            <article id="quizCard" class="quiz-card hidden">
              <div class="toolbar">
                <strong id="quizProgressText">第 1 题</strong>
                <span id="quizTypeText"></span>
              </div>
              <div class="progress"><span id="quizProgressBar"></span></div>
              <div id="quizQuestionImgContainer" class="img-container hidden">
                <span class="img-label">题目图片</span>
                <img id="quizQuestionImg" src="" alt="题目图片" onclick="openImgModal(this.src)" />
              </div>
              <h3 id="quizQuestion"></h3>
              <div id="quizStatements"></div>
              <div id="quizOptions" class="options"></div>
              <input id="quizTextAnswer" class="answer-input hidden" type="text" placeholder="输入你的答案..." />
              <div class="quiz-actions">
                <button id="submitAnswerButton" class="primary-button" type="button">提交答案</button>
                <button id="showAnswerButton" class="ghost-button" type="button">先看解析</button>
                <button id="markWrongButton" class="danger-button" type="button">加入错题</button>
                <button id="previousQuestionButton" class="ghost-button" type="button">上一题</button>
                <button id="nextQuestionButton" class="ghost-button" type="button">下一题</button>
              </div>
              <div id="quizResult" class="result-banner"></div>
              <div id="quizExplanationImgContainer" class="img-container hidden" style="margin-top:12px;">
                <span class="img-label">解析图片</span>
                <img id="quizExplanationImg" src="" alt="解析图片" onclick="openImgModal(this.src)" />
              </div>
            </article>
          </div>
        </section>

        <section id="wrongView" class="panel-view">
          <div class="toolbar">
            <strong>错题本</strong>
            <div>
              <button id="practiceWrongButton" class="primary-button" type="button">练错题</button>
              <button id="clearWrongButton" class="danger-button" type="button">清空错题标记</button>
            </div>
          </div>
          <div id="wrongList" class="wrong-grid"></div>
        </section>

        <section id="dataView" class="panel-view">
          <div class="toolbar">
            <strong>数据中心</strong>
            <button id="resetStatsButton" class="danger-button" type="button">重置做题数据</button>
          </div>
          <div class="data-grid">
            <div class="data-card"><span>总练习次数</span><strong id="statAttempts">0</strong></div>
            <div class="data-card"><span>正确率</span><strong id="statAccuracy">0%</strong></div>
            <div class="data-card"><span>已掌握</span><strong id="statMastered">0</strong></div>
            <div class="data-card"><span>待复盘错题</span><strong id="statWrong">0</strong></div>
          </div>
          <div class="data-card" style="margin-top:12px;">
            <h3>分类题量</h3>
            <div id="typeBars" class="bar-list"></div>
          </div>
          <div class="data-card" style="margin-top:12px;">
            <h3>最近更新</h3>
            <div id="dateBars" class="bar-list"></div>
          </div>
        </section>

        <section id="judgmentView" class="panel-view">
          <div class="toolbar">
            <strong>判断推理 & 手动管理</strong>
            <span id="judgmentInfo">手动添加或编辑题目（含图片上传），数据独立存储，不受自动更新影响</span>
          </div>
          <div id="judgmentForm" class="quiz-card" style="margin-bottom:16px;">
            <h3 id="judgmentFormTitle" style="margin:0 0 12px;">新增题目</h3>
            <input id="judgmentEditId" type="hidden" value="" />
            <div style="display:grid; gap:12px;">
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <label>
                  <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">分类</span>
                  <select id="judgmentType" class="search" style="width:100%;min-height:40px;">
                    <option value="判断推理">判断推理</option>
                    <option value="公基">公基</option>
                    <option value="行测">行测</option>
                    <option value="申论">申论</option>
                    <option value="言语">言语</option>
                    <option value="数量">数量</option>
                    <option value="资料">资料</option>
                    <option value="常识">常识</option>
                    <option value="时政">时政</option>
                    <option value="法律">法律</option>
                    <option value="经济">经济</option>
                    <option value="管理">管理</option>
                    <option value="公文">公文</option>
                    <option value="科技">科技</option>
                    <option value="人文">人文</option>
                    <option value="历史">历史</option>
                    <option value="地理">地理</option>
                    <option value="生物">生物</option>
                    <option value="物理">物理</option>
                    <option value="化学">化学</option>
                    <option value="英语">英语</option>
                    <option value="数学">数学</option>
                    <option value="逻辑">逻辑</option>
                    <option value="写作">写作</option>
                    <option value="面试">面试</option>
                  </select>
                </label>
                <label>
                  <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">日期</span>
                  <input id="judgmentDate" class="search" type="date" style="width:100%;min-height:40px;" />
                </label>
              </div>
              <label>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">来源（可选）</span>
                <input id="judgmentSource" class="search" type="text" placeholder="如：某模拟卷、某真题…" style="width:100%;" />
              </label>
              <label>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">题目文字</span>
                <textarea id="judgmentQuestionText" class="search" rows="3" placeholder="输入题目文字描述…" style="width:100%;resize:vertical;"></textarea>
              </label>
              <div>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">题目图片（可选）</span>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <button id="judgmentQuestionImgBtn" class="img-upload-btn" type="button">📷 上传题目图片</button>
                  <span id="judgmentQuestionImgName" style="color:var(--muted);font-size:12px;"></span>
                </div>
                <div id="judgmentQuestionImgPreview" class="img-container hidden" style="margin-top:8px;">
                  <span class="img-label">题目图片预览</span>
                  <img id="judgmentQuestionImg" src="" alt="题目图片" />
                  <button class="img-delete-btn" id="judgmentQuestionImgDelete" type="button">✕</button>
                </div>
              </div>
              <div id="judgmentOptionsBlock" style="display:none;">
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">选项（至少填2个，留空则不生成选项）</span>
                <div id="judgmentOptionsGrid" style="display:grid; grid-template-columns:1fr 1fr; gap:8px;"></div>
              </div>
              <label>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">答案</span>
                <input id="judgmentAnswer" class="search" type="text" placeholder="如：A / 正确 / 选AB…" style="width:100%;" />
              </label>
              <label>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">解析文字（可选）</span>
                <textarea id="judgmentExplanationText" class="search" rows="3" placeholder="输入解析文字…" style="width:100%;resize:vertical;"></textarea>
              </label>
              <div>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">解析图片（可选）</span>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <button id="judgmentExplanationImgBtn" class="img-upload-btn" type="button">📷 上传解析图片</button>
                  <span id="judgmentExplanationImgName" style="color:var(--muted);font-size:12px;"></span>
                </div>
                <div id="judgmentExplanationImgPreview" class="img-container hidden" style="margin-top:8px;">
                  <span class="img-label">解析图片预览</span>
                  <img id="judgmentExplanationImg" src="" alt="解析图片" />
                  <button class="img-delete-btn" id="judgmentExplanationImgDelete" type="button">✕</button>
                </div>
              </div>
              <label>
                <span style="display:block;margin-bottom:4px;color:var(--muted);font-size:12px;">知识点（可选）</span>
                <input id="judgmentKnowledge" class="search" type="text" placeholder="如：三段论推理…" style="width:100%;" />
              </label>
              <div style="display:flex;gap:8px;align-items:center;">
                <button id="saveJudgmentButton" class="primary-button" type="button">保存题目</button>
                <button id="clearJudgmentFormButton" class="ghost-button" type="button">清空表单</button>
                <span id="judgmentEditHint" style="color:var(--muted);font-size:12px;display:none;">⚠ 编辑模式：保存后将覆盖原数据（仅影响本地显示，不影响原始XML）</span>
              </div>
            </div>
          </div>
          <div class="toolbar">
            <strong>已手动添加 / 编辑的题目</strong>
            <span id="judgmentCount">共 0 道</span>
          </div>
          <div id="judgmentList" class="card-list"></div>
          <div id="judgmentEmpty" class="empty hidden">暂无手动添加的题目，请使用上方表单添加。</div>
        </section>
      </main>
    </div>
  </div>

  <script>
    const records = ${serializeForScript(payload)};
    const storageKey = "xiaoxin.review.practice.v1";
    const manualStorageKey = "xiaoxin.review.manual.v1";
    const editStorageKey = "xiaoxin.review.edits.v1";
    const elements = {
      searchInput: document.getElementById("searchInput"),
      clearFilterButton: document.getElementById("clearFilterButton"),
      libraryList: document.getElementById("libraryList"),
      libraryInfo: document.getElementById("libraryInfo"),
      startPracticeButton: document.getElementById("startPracticeButton"),
      practiceScope: document.getElementById("practiceScope"),
      practiceMode: document.getElementById("practiceMode"),
      practiceCount: document.getElementById("practiceCount"),
      explainMode: document.getElementById("explainMode"),
      quizEmpty: document.getElementById("quizEmpty"),
      quizCard: document.getElementById("quizCard"),
      quizProgressText: document.getElementById("quizProgressText"),
      quizProgressBar: document.getElementById("quizProgressBar"),
      quizTypeText: document.getElementById("quizTypeText"),
      quizQuestion: document.getElementById("quizQuestion"),
      quizStatements: document.getElementById("quizStatements"),
      quizOptions: document.getElementById("quizOptions"),
      quizTextAnswer: document.getElementById("quizTextAnswer"),
      submitAnswerButton: document.getElementById("submitAnswerButton"),
      showAnswerButton: document.getElementById("showAnswerButton"),
      markWrongButton: document.getElementById("markWrongButton"),
      previousQuestionButton: document.getElementById("previousQuestionButton"),
      nextQuestionButton: document.getElementById("nextQuestionButton"),
      quizResult: document.getElementById("quizResult"),
      wrongList: document.getElementById("wrongList"),
      practiceWrongButton: document.getElementById("practiceWrongButton"),
      clearWrongButton: document.getElementById("clearWrongButton"),
      resetStatsButton: document.getElementById("resetStatsButton"),
      statAttempts: document.getElementById("statAttempts"),
      statAccuracy: document.getElementById("statAccuracy"),
      statMastered: document.getElementById("statMastered"),
      statWrong: document.getElementById("statWrong"),
      heroWrongCount: document.getElementById("heroWrongCount"),
      typeBars: document.getElementById("typeBars"),
      dateBars: document.getElementById("dateBars"),
      judgmentFormTitle: document.getElementById("judgmentFormTitle"),
      judgmentEditId: document.getElementById("judgmentEditId"),
      judgmentType: document.getElementById("judgmentType"),
      judgmentDate: document.getElementById("judgmentDate"),
      judgmentSource: document.getElementById("judgmentSource"),
      judgmentQuestionText: document.getElementById("judgmentQuestionText"),
      judgmentQuestionImgBtn: document.getElementById("judgmentQuestionImgBtn"),
      judgmentQuestionImgName: document.getElementById("judgmentQuestionImgName"),
      judgmentQuestionImgPreview: document.getElementById("judgmentQuestionImgPreview"),
      judgmentQuestionImg: document.getElementById("judgmentQuestionImg"),
      judgmentQuestionImgDelete: document.getElementById("judgmentQuestionImgDelete"),
      judgmentOptionsBlock: document.getElementById("judgmentOptionsBlock"),
      judgmentOptionsGrid: document.getElementById("judgmentOptionsGrid"),
      judgmentAnswer: document.getElementById("judgmentAnswer"),
      judgmentExplanationText: document.getElementById("judgmentExplanationText"),
      judgmentExplanationImgBtn: document.getElementById("judgmentExplanationImgBtn"),
      judgmentExplanationImgName: document.getElementById("judgmentExplanationImgName"),
      judgmentExplanationImgPreview: document.getElementById("judgmentExplanationImgPreview"),
      judgmentExplanationImg: document.getElementById("judgmentExplanationImg"),
      judgmentExplanationImgDelete: document.getElementById("judgmentExplanationImgDelete"),
      judgmentKnowledge: document.getElementById("judgmentKnowledge"),
      saveJudgmentButton: document.getElementById("saveJudgmentButton"),
      clearJudgmentFormButton: document.getElementById("clearJudgmentFormButton"),
      judgmentEditHint: document.getElementById("judgmentEditHint"),
      judgmentList: document.getElementById("judgmentList"),
      judgmentCount: document.getElementById("judgmentCount"),
      judgmentEmpty: document.getElementById("judgmentEmpty"),
      judgmentInfo: document.getElementById("judgmentInfo"),
      quizQuestionImgContainer: document.getElementById("quizQuestionImgContainer"),
      quizQuestionImg: document.getElementById("quizQuestionImg"),
      quizExplanationImgContainer: document.getElementById("quizExplanationImgContainer"),
      quizExplanationImg: document.getElementById("quizExplanationImg")
    };
    let state = {};
    let manualData = [];
    let editOverrides = {};
    let judgmentTemp = { questionImage: "", explanationImage: "" };
    let activeTab = "library";
    let activeFilter = null;
    let currentSet = [];
    let currentIndex = 0;
    let selectedAnswer = "";
    let answered = false;
    const reviewDbName = "xiaoxin-review-large-storage-v2";
    const reviewStoreName = "documents";
    let reviewDbPromise = null;

    function parseStorageJson(raw, fallback) {
      try {
        const parsed = JSON.parse(raw || "");
        return parsed === undefined || parsed === null ? fallback : parsed;
      } catch {
        return fallback;
      }
    }

    function readLegacyStorageValue(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? parseStorageJson(raw, fallback) : fallback;
      } catch {
        return fallback;
      }
    }

    function clearLegacyStorageValue(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore legacy cleanup failures.
      }
    }

    function openReviewDb() {
      if (!("indexedDB" in window)) {
        return Promise.reject(new Error("IndexedDB unavailable"));
      }

      if (reviewDbPromise) {
        return reviewDbPromise;
      }

      reviewDbPromise = new Promise(function(resolve, reject) {
        const request = indexedDB.open(reviewDbName, 1);
        request.onupgradeneeded = function() {
          const db = request.result;
          if (!db.objectStoreNames.contains(reviewStoreName)) {
            db.createObjectStore(reviewStoreName, { keyPath: "key" });
          }
        };
        request.onsuccess = function() {
          resolve(request.result);
        };
        request.onerror = function() {
          reject(request.error || new Error("IndexedDB open failed"));
        };
        request.onblocked = function() {
          reject(new Error("IndexedDB blocked"));
        };
      });

      return reviewDbPromise;
    }

    function idbGet(db, key) {
      return new Promise(function(resolve, reject) {
        const transaction = db.transaction(reviewStoreName, "readonly");
        const request = transaction.objectStore(reviewStoreName).get(key);
        request.onsuccess = function() {
          resolve(request.result ? request.result.value : undefined);
        };
        request.onerror = function() {
          reject(request.error || new Error("IndexedDB read failed"));
        };
      });
    }

    function idbPut(db, key, value) {
      return new Promise(function(resolve, reject) {
        const transaction = db.transaction(reviewStoreName, "readwrite");
        const request = transaction.objectStore(reviewStoreName).put({
          key: key,
          value: value,
          updatedAt: new Date().toISOString()
        });
        request.onsuccess = function() {
          resolve(true);
        };
        request.onerror = function() {
          reject(request.error || new Error("IndexedDB write failed"));
        };
        transaction.onerror = function() {
          reject(transaction.error || new Error("IndexedDB transaction failed"));
        };
      });
    }

    async function readPersistentValue(key, fallback) {
      const legacy = readLegacyStorageValue(key, undefined);

      try {
        const db = await openReviewDb();
        const stored = await idbGet(db, key);

        if (stored !== undefined) {
          if (legacy !== undefined) {
            clearLegacyStorageValue(key);
          }
          return stored;
        }

        if (legacy !== undefined) {
          await idbPut(db, key, legacy);
          clearLegacyStorageValue(key);
          return legacy;
        }
      } catch {
        if (legacy !== undefined) {
          return legacy;
        }
      }

      return fallback;
    }

    async function writePersistentValue(key, value, label) {
      try {
        const db = await openReviewDb();
        await idbPut(db, key, value);
        clearLegacyStorageValue(key);
        return true;
      } catch (idbError) {
        try {
          localStorage.setItem(key, JSON.stringify(value));
          return false;
        } catch (localError) {
          alert((label || "数据") + "保存失败：浏览器本地存储空间不足。新版页面会优先使用 IndexedDB 大容量存储；如果仍失败，请删除过大的图片或换 Edge/Chrome 打开。");
          return false;
        }
      }
    }

    async function loadState() {
      const parsed = await readPersistentValue(storageKey, {});
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    }

    function saveState() {
      return writePersistentValue(storageKey, state, "做题记录");
    }

    async function loadManualData() {
      const parsed = await readPersistentValue(manualStorageKey, []);
      return Array.isArray(parsed) ? parsed : [];
    }

    function saveManualData() {
      return writePersistentValue(manualStorageKey, manualData, "手动题目");
    }

    async function loadEditOverrides() {
      const parsed = await readPersistentValue(editStorageKey, {});
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    }

    function saveEditOverrides() {
      return writePersistentValue(editStorageKey, editOverrides, "编辑覆盖");
    }

    function applyEditOverrides(record) {
      // Apply user edits on top of XML record
      var override = editOverrides[record.id];
      if (!override) return record;
      var merged = {};
      var key;
      for (key in record) { merged[key] = record[key]; }
      for (key in override) {
        if (override[key] !== undefined && override[key] !== null && override[key] !== "") {
          merged[key] = override[key];
        }
      }
      merged.searchable = normalize([
        merged.date, merged.type, merged.question || "",
        Object.values(merged.options || {}).join(" "),
        merged.answer, merged.explanation, merged.knowledge, merged.source
      ].join(" "));
      return merged;
    }

    function mergeAllRecords() {
      // Merge XML records + manual additions + edit overrides
      var merged = records.slice();
      // Apply edit overrides to XML records
      merged = merged.map(function(r) { return applyEditOverrides(r); });
      // Add manual records that aren't already in XML
      manualData.forEach(function(item) {
        var exists = merged.find(function(r) { return r.id === item.id; });
        if (!exists) {
          merged.push({
            id: item.id,
            date: item.date || "",
            type: item.type || "判断推理",
            question: item.question || "(图片题)",
            options: item.options || {},
            answer: item.answer || "",
            explanation: item.explanation || "",
            questionImage: item.questionImage || "",
            explanationImage: item.explanationImage || "",
            knowledge: item.knowledge || "",
            source: item.source || "手动添加",
            searchable: normalize([item.date, item.type, item.question || "图片题", item.answer, item.explanation || ""].join(" ")),
            createdAt: item.createdAt || ""
          });
        }
      });
      return merged;
    }

    function normalize(text) {
      return String(text || "").toLowerCase().replace(/\\s+/g, " ").trim();
    }

    function escapeHtml(text) {
      return String(text || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function getRecordState(id) {
      if (!state[id]) {
        state[id] = { attempts: 0, correct: 0, wrong: 0, manualWrong: false, lastAnswer: "", lastAt: "" };
      }
      return state[id];
    }

    function isWrongRecord(record) {
      const item = state[record.id];
      return Boolean(item && (item.manualWrong || item.wrong > item.correct));
    }

    function isMastered(record) {
      const item = state[record.id];
      return Boolean(item && item.attempts >= 2 && item.correct >= 2 && item.wrong === 0);
    }

    function getFilteredRecords() {
      const allRecords = mergeAllRecords();
      const query = normalize(elements.searchInput.value);
      return allRecords.filter((record) => {
        const matchesQuery = !query || normalize(record.searchable).includes(query);
        const matchesFilter = !activeFilter || String(record[activeFilter.kind] || "") === activeFilter.value;
        return matchesQuery && matchesFilter;
      });
    }

    function optionEntries(record) {
      return Object.entries(record.options || {}).sort(([a], [b]) => a.localeCompare(b));
    }

    function isNumberCombo(value) {
      return /^[①②③④⑤⑥⑦⑧⑨⑩\\s、,，+＋]+$/.test(String(value || "").trim());
    }

    function optionValueHtml(value) {
      const clean = String(value || "").trim();
      if (!isNumberCombo(clean)) {
        return escapeHtml(clean);
      }
      const tokens = clean.match(/[①②③④⑤⑥⑦⑧⑨⑩]/g) || [];
      return '<span class="combo-list">' + tokens.map((token) => '<span class="combo-token">' + escapeHtml(token) + '</span>').join("") + '</span>';
    }

    function numberedStatements(record) {
      const source = String((record.question || "") + "\\n" + (record.explanation || ""));
      const seen = new Set();
      const statements = [];
      const regex = /([①②③④⑤⑥⑦⑧⑨⑩])\\s*(?:正确|错误)?[：:]\\s*([\\s\\S]*?)(?=(?:[①②③④⑤⑥⑦⑧⑨⑩]\\s*(?:正确|错误)?[：:])|故正确答案|故表述|正确答案|$)/g;
      let match;
      while ((match = regex.exec(source))) {
        const key = match[1];
        const text = String(match[2] || "").replace(/\\n{2,}/g, "\\n").trim();
        if (key && text && !seen.has(key)) {
          seen.add(key);
          statements.push({ key, text });
        }
      }
      return statements;
    }

    function renderStatementList(record) {
      const statements = numberedStatements(record);
      const usesCombo = optionEntries(record).some(([, value]) => isNumberCombo(value));
      if (statements.length) {
        return '<div class="statement-list">' + statements.map((item) =>
          '<div class="statement-card"><span class="statement-no">' + escapeHtml(item.key) + '</span><span>' + escapeHtml(item.text).replace(/\\n/g, "<br>") + '</span></div>'
        ).join("") + '</div>';
      }
      if (usesCombo) {
        return '<div class="missing-statement">这道题的选项使用 ①②③④ 组合，但原始题库没有保存对应编号说法。下次导入时请把编号说法和解析一起发送给小昕。</div>';
      }
      return "";
    }

    function renderQuestionCard(record, options = {}) {
      const item = getRecordState(record.id);
      const optionHtml = optionEntries(record)
        .map(([key, value]) => '<li><span class="option-key">' + escapeHtml(key) + '</span><span>' + optionValueHtml(value) + '</span></li>')
        .join("");
      const questionImg = record.questionImage ? '<div class="img-container"><span class="img-label">题目图片</span><img src="' + escapeHtml(record.questionImage) + '" alt="题目图片" onclick="event.stopPropagation();openImgModal(this.src)" loading="lazy" /></div>' : "";
      const explainImg = record.explanationImage ? '<div class="img-container"><span class="img-label">解析图片</span><img src="' + escapeHtml(record.explanationImage) + '" alt="解析图片" onclick="event.stopPropagation();openImgModal(this.src)" loading="lazy" /></div>' : "";
      const answer = options.hideAnswer ? "" : '<div class="answer-box"><strong>答案：</strong>' + escapeHtml(record.answer || "未填写") + '</div>';
      const explain = options.hideAnswer ? "" : '<div class="explain-box"><strong>解析</strong><p>' + escapeHtml(record.explanation || "暂无解析").replace(/\\n/g, "<br>") + '</p></div>';
      const isJudgment = record.type && record.type.indexOf("判断推理") >= 0;
      const typeBadge = isJudgment ? '<span class="judgment-reasoning-badge">' + escapeHtml(record.type) + '</span>' : '<span class="chip">' + escapeHtml(record.type) + '</span>';
      return '<article class="question-card">' +
        '<div class="meta">' + typeBadge + '<span>' + escapeHtml(record.date) + '</span><span>练习 ' + Number(item.attempts || 0) + ' 次</span><span>错 ' + Number(item.wrong || 0) + ' 次</span></div>' +
        '<h3>' + escapeHtml(record.question) + '</h3>' +
        questionImg +
        renderStatementList(record) +
        (optionHtml ? '<div class="options">' + optionHtml + '</div>' : '') +
        answer + explain + explainImg +
        '<div class="meta"><span class="chip">来源：' + escapeHtml(record.source || "未知") + '</span>' + (record.knowledge ? '<span class="chip">' + escapeHtml(record.knowledge) + '</span>' : '') + '</div>' +
        '<div class="quiz-actions"><button class="ghost-button start-single" type="button" data-id="' + escapeHtml(record.id) + '">练这题</button><button class="ghost-button edit-card" type="button" data-id="' + escapeHtml(record.id) + '">编辑</button><button class="danger-button toggle-wrong" type="button" data-id="' + escapeHtml(record.id) + '">' + (isWrongRecord(record) ? '移出错题' : '加入错题') + '</button></div>' +
      '</article>';
    }

    function renderLibrary() {
      const filtered = getFilteredRecords();
      const allRecords = mergeAllRecords();
      elements.libraryInfo.textContent = "显示 " + filtered.length + " / " + allRecords.length + " 道题（含判断推理）";
      elements.libraryList.innerHTML = filtered.length
        ? filtered.map((record) => renderQuestionCard(record)).join("")
        : '<div class="empty">没有匹配的题目。</div>';
    }

    function setTab(tab) {
      activeTab = tab;
      document.querySelectorAll(".tab-button").forEach((button) => button.classList.toggle("active", button.dataset.tab === tab));
      document.querySelectorAll(".panel-view").forEach((view) => view.classList.remove("active"));
      document.getElementById(tab + "View").classList.add("active");
      if (tab === "wrong") renderWrongBook();
      if (tab === "data") renderDataCenter();
      if (tab === "judgment") renderJudgmentList();
      if (tab === "library") renderLibrary();
    }

    function clearActiveFilters() {
      activeFilter = null;
      elements.searchInput.value = "";
      document.querySelectorAll(".filter-button,.filter-chip").forEach((button) => button.classList.remove("active"));
      renderLibrary();
    }

    function setFilter(kind, value, button) {
      const same = activeFilter && activeFilter.kind === kind && activeFilter.value === value;
      activeFilter = same ? null : { kind, value };
      document.querySelectorAll(".filter-button,.filter-chip").forEach((item) => item.classList.remove("active"));
      if (!same && button) button.classList.add("active");
      renderLibrary();
    }

    function shuffle(items) {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }

    function startPractice(explicitRecords) {
      let pool = explicitRecords || [];
      const allRecords = mergeAllRecords();
      if (!pool.length) {
        const scope = elements.practiceScope.value;
        if (scope === "filtered") pool = getFilteredRecords();
        if (scope === "all") pool = allRecords.slice();
        if (scope === "wrong") pool = allRecords.filter(isWrongRecord);
        if (scope === "unseen") pool = allRecords.filter((record) => !state[record.id] || !state[record.id].attempts);
      }
      if (elements.practiceMode.value === "random") {
        pool = shuffle(pool);
      }
      const count = Number(elements.practiceCount.value || 10);
      currentSet = pool.slice(0, count);
      currentIndex = 0;
      selectedAnswer = "";
      answered = false;
      setTab("practice");
      renderQuiz();
    }

    function renderQuiz() {
      const record = currentSet[currentIndex];
      if (!record) {
        elements.quizCard.classList.add("hidden");
        elements.quizEmpty.classList.remove("hidden");
        elements.quizEmpty.textContent = currentSet.length ? "这组题已经做完。可以再来一组，或去错题本复盘。" : "当前范围没有可练习题目。";
        updateStats();
        return;
      }
      selectedAnswer = "";
      answered = false;
      elements.quizEmpty.classList.add("hidden");
      elements.quizCard.classList.remove("hidden");
      elements.quizProgressText.textContent = "第 " + (currentIndex + 1) + " / " + currentSet.length + " 题";
      elements.quizProgressBar.style.width = Math.round(((currentIndex + 1) / Math.max(1, currentSet.length)) * 100) + "%";
      elements.quizTypeText.textContent = record.type + " · " + record.date;
      elements.quizQuestion.textContent = record.question;
      elements.quizStatements.innerHTML = renderStatementList(record);
      if (record.questionImage) {
        elements.quizQuestionImgContainer.classList.remove("hidden");
        elements.quizQuestionImg.src = record.questionImage;
      } else {
        elements.quizQuestionImgContainer.classList.add("hidden");
        elements.quizQuestionImg.src = "";
      }
      if (record.explanationImage) {
        elements.quizExplanationImgContainer.classList.remove("hidden");
        elements.quizExplanationImg.src = record.explanationImage;
      } else {
        elements.quizExplanationImgContainer.classList.add("hidden");
        elements.quizExplanationImg.src = "";
      }
      elements.quizResult.className = "result-banner";
      elements.quizResult.innerHTML = "";
      const entries = optionEntries(record);
      elements.quizOptions.innerHTML = entries.map(([key, value]) =>
        '<button class="option-button" type="button" data-answer="' + escapeHtml(key) + '"><span class="option-key">' + escapeHtml(key) + '</span><span>' + optionValueHtml(value) + '</span></button>'
      ).join("");
      elements.quizTextAnswer.classList.toggle("hidden", entries.length > 0);
      elements.quizTextAnswer.value = "";
      elements.previousQuestionButton.disabled = currentIndex <= 0;
      elements.nextQuestionButton.textContent = currentIndex >= currentSet.length - 1 ? "完成" : "下一题";
      if (elements.explainMode.value === "always") {
        revealAnswer(false);
      }
    }

    function normalizeAnswer(answer) {
      return String(answer || "").toUpperCase().replace(/[^A-Z0-9一-龥]/g, "");
    }

    function submitAnswer() {
      const record = currentSet[currentIndex];
      if (!record || answered) return;
      const answer = selectedAnswer || elements.quizTextAnswer.value;
      if (!String(answer || "").trim()) {
        elements.quizResult.className = "result-banner show wrong";
        elements.quizResult.textContent = "先选择或输入一个答案。";
        return;
      }
      const correct = normalizeAnswer(answer) === normalizeAnswer(record.answer);
      const item = getRecordState(record.id);
      item.attempts += 1;
      item.lastAnswer = String(answer || "").trim();
      item.lastAt = new Date().toISOString();
      if (correct) {
        item.correct += 1;
        if (item.correct >= item.wrong) item.manualWrong = false;
      } else {
        item.wrong += 1;
        item.manualWrong = true;
      }
      saveState();
      answered = true;
      revealAnswer(correct);
      updateStats();
    }

    function revealAnswer(correct) {
      const record = currentSet[currentIndex];
      if (!record) return;
      const hasResult = typeof correct === "boolean";
      const className = hasResult ? (correct ? "correct" : "wrong") : "";
      elements.quizResult.className = "result-banner show " + className;
      elements.quizResult.innerHTML =
        (hasResult ? '<strong>' + (correct ? '答对了。' : '这题需要复盘。') + '</strong><br>' : '') +
        '<strong>答案：</strong>' + escapeHtml(record.answer || "未填写") +
        '<div style="margin-top:8px;"><strong>解析：</strong><br>' + escapeHtml(record.explanation || "暂无解析").replace(/\\n/g, "<br>") + '</div>' +
        (record.knowledge ? '<div style="margin-top:8px;"><strong>知识点：</strong>' + escapeHtml(record.knowledge) + '</div>' : '');
      document.querySelectorAll(".option-button").forEach((button) => {
        const value = button.dataset.answer;
        button.classList.toggle("correct", normalizeAnswer(value) === normalizeAnswer(record.answer));
        button.classList.toggle("wrong", selectedAnswer && normalizeAnswer(value) === normalizeAnswer(selectedAnswer) && normalizeAnswer(selectedAnswer) !== normalizeAnswer(record.answer));
      });
    }

    function markCurrentWrong() {
      const record = currentSet[currentIndex];
      if (!record) return;
      const item = getRecordState(record.id);
      item.manualWrong = true;
      item.wrong = Math.max(Number(item.wrong || 0), 1);
      item.lastAt = new Date().toISOString();
      saveState();
      updateStats();
      elements.quizResult.className = "result-banner show wrong";
      elements.quizResult.textContent = "已加入错题本。";
    }

    function nextQuestion() {
      currentIndex += 1;
      renderQuiz();
    }

    function previousQuestion() {
      if (currentIndex <= 0) return;
      currentIndex -= 1;
      renderQuiz();
    }

    function renderWrongBook() {
      const allRecords = mergeAllRecords();
      const wrong = allRecords.filter(isWrongRecord);
      elements.wrongList.innerHTML = wrong.length
        ? wrong.map((record) => renderQuestionCard(record)).join("")
        : '<div class="empty">错题本是空的。做题答错或手动加入后会出现在这里。</div>';
    }

    function renderBars(container, items) {
      const max = Math.max(1, ...items.map((item) => item[1]));
      container.innerHTML = items.length
        ? items.map(([name, count]) => '<div class="bar-row"><span>' + escapeHtml(name) + '</span><div class="bar-track"><span style="width:' + Math.round((count / max) * 100) + '%"></span></div><b>' + count + '</b></div>').join("")
        : '<div class="empty">暂无数据。</div>';
    }

    function renderDataCenter() {
      const allRecords = mergeAllRecords();
      const typeCounts = new Map();
      const dateCounts = new Map();
      allRecords.forEach((record) => {
        typeCounts.set(record.type || "未分类", (typeCounts.get(record.type || "未分类") || 0) + 1);
        dateCounts.set(record.date || "未知日期", (dateCounts.get(record.date || "未知日期") || 0) + 1);
      });
      renderBars(elements.typeBars, Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 14));
      renderBars(elements.dateBars, Array.from(dateCounts.entries()).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 14));
      updateStats();
    }

    function updateStats() {
      const allRecords = mergeAllRecords();
      let attempts = 0;
      let correct = 0;
      let wrongCount = 0;
      let mastered = 0;
      allRecords.forEach((record) => {
        const item = state[record.id];
        if (!item) return;
        attempts += Number(item.attempts || 0);
        correct += Number(item.correct || 0);
        if (isWrongRecord(record)) wrongCount += 1;
        if (isMastered(record)) mastered += 1;
      });
      const accuracy = attempts ? Math.round((correct / attempts) * 100) : 0;
      elements.statAttempts.textContent = String(attempts);
      elements.statAccuracy.textContent = accuracy + "%";
      elements.statMastered.textContent = String(mastered);
      elements.statWrong.textContent = String(wrongCount);
      elements.heroWrongCount.textContent = String(wrongCount);
    }

    document.querySelectorAll(".tab-button").forEach((button) => {
      button.addEventListener("click", () => setTab(button.dataset.tab));
    });
    document.querySelectorAll(".filter-button,.filter-chip").forEach((button) => {
      button.addEventListener("click", () => setFilter(button.dataset.kind, button.dataset.value, button));
    });
    elements.searchInput.addEventListener("input", renderLibrary);
    elements.clearFilterButton.addEventListener("click", clearActiveFilters);
    elements.startPracticeButton.addEventListener("click", () => startPractice());
    elements.practiceWrongButton.addEventListener("click", () => startPractice(mergeAllRecords().filter(isWrongRecord)));
    elements.submitAnswerButton.addEventListener("click", submitAnswer);
    elements.showAnswerButton.addEventListener("click", () => revealAnswer(false));
    elements.markWrongButton.addEventListener("click", markCurrentWrong);
    elements.previousQuestionButton.addEventListener("click", previousQuestion);
    elements.nextQuestionButton.addEventListener("click", nextQuestion);
    elements.clearWrongButton.addEventListener("click", () => {
      if (!confirm("确定清空所有错题标记？做题次数和正确率会保留。")) return;
      Object.values(state).forEach((item) => {
        item.manualWrong = false;
        item.wrong = 0;
      });
      saveState();
      renderWrongBook();
      updateStats();
    });
    elements.resetStatsButton.addEventListener("click", () => {
      if (!confirm("确定重置全部做题数据？题库本身不会删除。")) return;
      state = {};
      saveState();
      renderDataCenter();
      renderLibrary();
    });
    elements.quizOptions.addEventListener("click", (event) => {
      const button = event.target.closest(".option-button");
      if (!button || answered) return;
      selectedAnswer = button.dataset.answer;
      document.querySelectorAll(".option-button").forEach((item) => item.classList.remove("selected"));
      button.classList.add("selected");
    });
    document.body.addEventListener("click", (event) => {
      const allRecords = mergeAllRecords();
      const single = event.target.closest(".start-single");
      if (single) {
        const record = allRecords.find((item) => String(item.id) === String(single.dataset.id));
        if (record) startPractice([record]);
        return;
      }
      const editCard = event.target.closest(".edit-card");
      if (editCard) {
        const record = allRecords.find((item) => String(item.id) === String(editCard.dataset.id));
        if (record) {
          populateFormFromRecord(record, true);
          setTab("judgment");
        }
        return;
      }
      const toggle = event.target.closest(".toggle-wrong");
      if (toggle) {
        const record = allRecords.find((item) => String(item.id) === String(toggle.dataset.id));
        if (!record) return;
        const item = getRecordState(record.id);
        item.manualWrong = !isWrongRecord(record);
        if (item.manualWrong) item.wrong = Math.max(Number(item.wrong || 0), 1);
        saveState();
        renderLibrary();
        renderWrongBook();
        updateStats();
      }
    });

    // ---- 手动管理 functions ----

    function buildOptionsGrid() {
      var html = "";
      var labels = ["A","B","C","D","E","F","G","H"];
      for (var i = 0; i < labels.length; i++) {
        html += '<label style="display:flex;align-items:center;gap:6px;">' +
          '<span style="min-width:18px;font-weight:700;color:var(--accent-2);">' + labels[i] + '</span>' +
          '<input class="search judgment-option-input" type="text" data-key="' + labels[i] + '" placeholder="选项 ' + labels[i] + '…" style="flex:1;" />' +
        '</label>';
      }
      elements.judgmentOptionsGrid.innerHTML = html;
    }

    function collectOptionsFromForm() {
      var options = {};
      var inputs = elements.judgmentOptionsGrid.querySelectorAll(".judgment-option-input");
      for (var i = 0; i < inputs.length; i++) {
        var val = inputs[i].value.trim();
        if (val) options[inputs[i].dataset.key] = val;
      }
      var keys = Object.keys(options);
      return keys.length >= 2 ? options : {};
    }

    function fillOptionsToForm(options) {
      var inputs = elements.judgmentOptionsGrid.querySelectorAll(".judgment-option-input");
      for (var i = 0; i < inputs.length; i++) {
        var key = inputs[i].dataset.key;
        inputs[i].value = (options && options[key]) ? options[key] : "";
      }
    }

    function generateJudgmentId() {
      return "manual_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    }

    function renderJudgmentList() {
      var total = manualData.length + Object.keys(editOverrides).length;
      elements.judgmentCount.textContent = "手动 " + manualData.length + " 道  |  编辑覆盖 " + Object.keys(editOverrides).length + " 道";
      var allRecords = mergeAllRecords();
      if (manualData.length === 0 && Object.keys(editOverrides).length === 0) {
        elements.judgmentList.innerHTML = "";
        elements.judgmentEmpty.classList.remove("hidden");
        elements.judgmentEmpty.textContent = "暂无手动添加或编辑的题目。在题库中点击「编辑」即可修改题目；使用上方表单可新增题目。";
      } else {
        elements.judgmentEmpty.classList.add("hidden");
        // Show manual records
        var html = "<h3 style='margin:12px 0 8px;'>手动添加的题目</h3>";
        if (manualData.length === 0) {
          html += '<div class="empty" style="padding:20px;">暂无手动添加的题目</div>';
        } else {
          html += manualData.map(function(item, idx) {
            return renderManualCard(item, idx, "manual");
          }).join("");
        }
        // Show edited records
        html += "<h3 style='margin:20px 0 8px;'>已编辑的题目（覆盖原始数据）</h3>";
        var editedIds = Object.keys(editOverrides);
        if (editedIds.length === 0) {
          html += '<div class="empty" style="padding:20px;">暂无编辑覆盖</div>';
        } else {
          html += editedIds.map(function(id) {
            var record = allRecords.find(function(r) { return String(r.id) === String(id); });
            if (!record) return "";
            var idx = manualData.findIndex(function(m) { return m.id === id; });
            return renderManualCard(record, idx >= 0 ? idx : -1, "edit", id);
          }).join("");
        }
        elements.judgmentList.innerHTML = html;
      }
    }

    function renderManualCard(item, idx, mode, editId) {
      var typeBadge = (item.type && item.type.indexOf("判断推理") >= 0) ?
        '<span class="judgment-reasoning-badge">' + escapeHtml(item.type) + '</span>' :
        '<span class="chip">' + escapeHtml(item.type || "未分类") + '</span>';
      var qImg = item.questionImage ? '<div class="img-container"><span class="img-label">题目图片</span><img src="' + escapeHtml(item.questionImage) + '" alt="题目图片" onclick="event.stopPropagation();openImgModal(this.src)" loading="lazy" /></div>' : "";
      var eImg = item.explanationImage ? '<div class="img-container"><span class="img-label">解析图片</span><img src="' + escapeHtml(item.explanationImage) + '" alt="解析图片" onclick="event.stopPropagation();openImgModal(this.src)" loading="lazy" /></div>' : "";
      var optionsHtml = "";
      var optKeys = Object.keys(item.options || {}).sort();
      if (optKeys.length >= 2) {
        optionsHtml = '<div class="options">' + optKeys.map(function(k) {
          return '<li><span class="option-key">' + escapeHtml(k) + '</span><span>' + escapeHtml(item.options[k]) + '</span></li>';
        }).join("") + '</div>';
      }
      var actionButtons = "";
      if (mode === "manual") {
        actionButtons = '<button class="ghost-button edit-manual" type="button" data-idx="' + idx + '">编辑</button>' +
          '<button class="danger-button delete-manual" type="button" data-idx="' + idx + '">删除</button>';
      } else if (mode === "edit") {
        actionButtons = '<button class="ghost-button edit-override" type="button" data-edit-id="' + escapeHtml(editId) + '">重新编辑</button>' +
          '<button class="danger-button revert-override" type="button" data-edit-id="' + escapeHtml(editId) + '">还原原始数据</button>';
      }
      return '<article class="question-card">' +
        '<div class="meta">' + typeBadge + '<span>' + escapeHtml(item.date) + '</span><span>来源：' + escapeHtml(item.source || "手动添加") + '</span></div>' +
        '<h3>' + escapeHtml(item.question || "(图片题)") + '</h3>' +
        qImg + optionsHtml +
        '<div class="answer-box"><strong>答案：</strong>' + escapeHtml(item.answer || "未填写") + '</div>' +
        '<div class="explain-box"><strong>解析</strong><p>' + escapeHtml(item.explanation || "暂无解析").replace(/\\n/g, "<br>") + '</p></div>' +
        eImg +
        (item.knowledge ? '<div class="meta"><span class="chip">' + escapeHtml(item.knowledge) + '</span></div>' : "") +
        '<div class="quiz-actions">' + actionButtons + '</div>' +
      '</article>';
    }

    function resetJudgmentForm() {
      elements.judgmentEditId.value = "";
      elements.judgmentFormTitle.textContent = "新增题目";
      elements.judgmentEditHint.style.display = "none";
      elements.judgmentType.value = "判断推理";
      elements.judgmentDate.value = new Date().toISOString().slice(0, 10);
      elements.judgmentSource.value = "";
      elements.judgmentQuestionText.value = "";
      elements.judgmentAnswer.value = "";
      elements.judgmentExplanationText.value = "";
      elements.judgmentKnowledge.value = "";
      judgmentTemp = { questionImage: "", explanationImage: "" };
      elements.judgmentQuestionImgPreview.classList.add("hidden");
      elements.judgmentQuestionImg.src = "";
      elements.judgmentQuestionImgName.textContent = "";
      elements.judgmentQuestionImgBtn.classList.remove("has-image");
      elements.judgmentExplanationImgPreview.classList.add("hidden");
      elements.judgmentExplanationImg.src = "";
      elements.judgmentExplanationImgName.textContent = "";
      elements.judgmentExplanationImgBtn.classList.remove("has-image");
      fillOptionsToForm({});
    }

    function readFileAsDataUrl(file) {
      return new Promise(function(resolve, reject) {
        const reader = new FileReader();
        reader.onload = function() {
          resolve(reader.result);
        };
        reader.onerror = function() {
          reject(reader.error || new Error("图片读取失败"));
        };
        reader.readAsDataURL(file);
      });
    }

    function compressImageDataUrl(dataUrl, options) {
      const maxSide = options && options.maxSide ? options.maxSide : 1800;
      const quality = options && options.quality ? options.quality : 0.84;

      return new Promise(function(resolve) {
        const img = new Image();
        img.onload = function() {
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const width = Math.max(1, Math.round((img.width || 1) * scale));
          const height = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", quality);
          resolve(compressed && compressed.length < dataUrl.length ? compressed : dataUrl);
        };
        img.onerror = function() {
          resolve(dataUrl);
        };
        img.src = dataUrl;
      });
    }

    async function readOptimizedImage(file) {
      const dataUrl = await readFileAsDataUrl(file);
      if (!dataUrl || dataUrl.length < 700 * 1024) {
        return dataUrl;
      }
      return compressImageDataUrl(dataUrl, { maxSide: 1800, quality: 0.84 });
    }

    function handleJudgmentImageUpload(target) {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = async function() {
        var file = input.files && input.files[0];
        if (!file) return;
        if (file.size > 40 * 1024 * 1024) {
          alert("图片大小不能超过 40MB。");
          return;
        }
        const nameElement = target === "question" ? elements.judgmentQuestionImgName : elements.judgmentExplanationImgName;
        nameElement.textContent = "正在压缩图片...";
        try {
          const imageData = await readOptimizedImage(file);
          const compressedText = imageData && imageData.length < file.size * 1.2 ? "（已压缩）" : "";
          if (target === "question") {
            judgmentTemp.questionImage = imageData;
            elements.judgmentQuestionImg.src = imageData;
            elements.judgmentQuestionImgPreview.classList.remove("hidden");
            elements.judgmentQuestionImgName.textContent = file.name + compressedText;
            elements.judgmentQuestionImgBtn.classList.add("has-image");
          } else {
            judgmentTemp.explanationImage = imageData;
            elements.judgmentExplanationImg.src = imageData;
            elements.judgmentExplanationImgPreview.classList.remove("hidden");
            elements.judgmentExplanationImgName.textContent = file.name + compressedText;
            elements.judgmentExplanationImgBtn.classList.add("has-image");
          }
        } catch (error) {
          nameElement.textContent = "";
          alert("图片处理失败：" + (error && error.message ? error.message : error));
        }
      };
      input.click();
    }

    function populateFormFromRecord(record, isEdit) {
      elements.judgmentType.value = record.type || "判断推理";
      elements.judgmentDate.value = record.date || new Date().toISOString().slice(0, 10);
      elements.judgmentSource.value = record.source || "";
      elements.judgmentQuestionText.value = record.question || "";
      elements.judgmentAnswer.value = record.answer || "";
      elements.judgmentExplanationText.value = record.explanation || "";
      elements.judgmentKnowledge.value = record.knowledge || "";
      judgmentTemp.questionImage = record.questionImage || "";
      judgmentTemp.explanationImage = record.explanationImage || "";
      if (record.questionImage) {
        elements.judgmentQuestionImg.src = record.questionImage;
        elements.judgmentQuestionImgPreview.classList.remove("hidden");
        elements.judgmentQuestionImgName.textContent = "(已上传)";
        elements.judgmentQuestionImgBtn.classList.add("has-image");
      } else {
        elements.judgmentQuestionImgPreview.classList.add("hidden");
        elements.judgmentQuestionImg.src = "";
        elements.judgmentQuestionImgName.textContent = "";
        elements.judgmentQuestionImgBtn.classList.remove("has-image");
      }
      if (record.explanationImage) {
        elements.judgmentExplanationImg.src = record.explanationImage;
        elements.judgmentExplanationImgPreview.classList.remove("hidden");
        elements.judgmentExplanationImgName.textContent = "(已上传)";
        elements.judgmentExplanationImgBtn.classList.add("has-image");
      } else {
        elements.judgmentExplanationImgPreview.classList.add("hidden");
        elements.judgmentExplanationImg.src = "";
        elements.judgmentExplanationImgName.textContent = "";
        elements.judgmentExplanationImgBtn.classList.remove("has-image");
      }
      fillOptionsToForm(record.options || {});
      if (isEdit) {
        elements.judgmentEditId.value = record.id;
        elements.judgmentFormTitle.textContent = "编辑题目（ID: " + record.id + "）";
        elements.judgmentEditHint.style.display = "inline";
      }
    }

    // Init options grid + date
    buildOptionsGrid();
    elements.judgmentDate.value = new Date().toISOString().slice(0, 10);

    elements.judgmentQuestionImgBtn.addEventListener("click", function() { handleJudgmentImageUpload("question"); });
    elements.judgmentExplanationImgBtn.addEventListener("click", function() { handleJudgmentImageUpload("explanation"); });
    elements.judgmentQuestionImgDelete.addEventListener("click", function() {
      judgmentTemp.questionImage = "";
      elements.judgmentQuestionImgPreview.classList.add("hidden");
      elements.judgmentQuestionImg.src = "";
      elements.judgmentQuestionImgName.textContent = "";
      elements.judgmentQuestionImgBtn.classList.remove("has-image");
    });
    elements.judgmentExplanationImgDelete.addEventListener("click", function() {
      judgmentTemp.explanationImage = "";
      elements.judgmentExplanationImgPreview.classList.add("hidden");
      elements.judgmentExplanationImg.src = "";
      elements.judgmentExplanationImgName.textContent = "";
      elements.judgmentExplanationImgBtn.classList.remove("has-image");
    });

    elements.saveJudgmentButton.addEventListener("click", function() {
      var editId = elements.judgmentEditId.value.trim();
      var now = new Date();
      var dateStr = elements.judgmentDate.value || (now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0"));
      var options = collectOptionsFromForm();
      var item = {
        id: editId || generateJudgmentId(),
        date: dateStr,
        type: elements.judgmentType.value || "未分类",
        question: elements.judgmentQuestionText.value.trim(),
        questionImage: judgmentTemp.questionImage || "",
        options: options,
        answer: elements.judgmentAnswer.value.trim(),
        explanation: elements.judgmentExplanationText.value.trim(),
        explanationImage: judgmentTemp.explanationImage || "",
        knowledge: elements.judgmentKnowledge.value.trim(),
        source: elements.judgmentSource.value.trim() || "手动添加",
        createdAt: now.toISOString()
      };
      if (!item.questionImage && !item.question) {
        alert("请至少输入题目文字或上传题目图片。");
        return;
      }
      if (editId) {
        // If editing a manual record, update it in manualData
        var manualIdx = manualData.findIndex(function(m) { return m.id === editId; });
        if (manualIdx >= 0) {
          manualData[manualIdx] = item;
          saveManualData();
        } else {
          // Editing an XML record - store as override
          var override = {};
          if (item.type) override.type = item.type;
          if (item.question) override.question = item.question;
          if (item.questionImage) override.questionImage = item.questionImage;
          if (item.answer) override.answer = item.answer;
          if (item.explanation) override.explanation = item.explanation;
          if (item.explanationImage) override.explanationImage = item.explanationImage;
          if (item.knowledge) override.knowledge = item.knowledge;
          if (Object.keys(options).length >= 2) override.options = options;
          editOverrides[editId] = override;
          saveEditOverrides();
        }
      } else {
        manualData.push(item);
        saveManualData();
      }
      resetJudgmentForm();
      renderJudgmentList();
      renderLibrary();
      updateStats();
    });

    elements.clearJudgmentFormButton.addEventListener("click", resetJudgmentForm);

    document.getElementById("judgmentList").addEventListener("click", function(event) {
      var delBtn = event.target.closest(".delete-manual");
      if (delBtn) {
        var idx = parseInt(delBtn.dataset.idx, 10);
        if (!isNaN(idx) && idx >= 0 && idx < manualData.length) {
          if (confirm("确定删除这道手动添加的题目？")) {
            manualData.splice(idx, 1);
            saveManualData();
            renderJudgmentList();
            renderLibrary();
            updateStats();
          }
        }
        return;
      }
      var editBtn = event.target.closest(".edit-manual");
      if (editBtn) {
        var editIdx = parseInt(editBtn.dataset.idx, 10);
        if (!isNaN(editIdx) && editIdx >= 0 && editIdx < manualData.length) {
          var item = manualData[editIdx];
          populateFormFromRecord(item, true);
          manualData.splice(editIdx, 1);
          saveManualData();
          renderJudgmentList();
          setTab("judgment");
        }
        return;
      }
      var editOverrideBtn = event.target.closest(".edit-override");
      if (editOverrideBtn) {
        var eid = editOverrideBtn.dataset.editId;
        var allRecs = mergeAllRecords();
        var rec = allRecs.find(function(r) { return String(r.id) === String(eid); });
        if (rec) {
          populateFormFromRecord(rec, true);
          setTab("judgment");
        }
        return;
      }
      var revertBtn = event.target.closest(".revert-override");
      if (revertBtn) {
        var rid = revertBtn.dataset.editId;
        if (confirm("确定还原这道题的原始数据？编辑覆盖将被删除。")) {
          delete editOverrides[rid];
          saveEditOverrides();
          renderJudgmentList();
          renderLibrary();
          updateStats();
        }
      }
    });

    // ---- 图片模态框 ----
    if (!document.getElementById("imgModal")) {
      var modal = document.createElement("div");
      modal.id = "imgModal";
      modal.className = "img-modal-overlay";
      modal.onclick = function() { modal.classList.remove("show"); };
      var modalImg = document.createElement("img");
      modal.appendChild(modalImg);
      document.body.appendChild(modal);
    }

    window.openImgModal = function(src) {
      var modal = document.getElementById("imgModal");
      if (modal) {
        modal.querySelector("img").src = src;
        modal.classList.add("show");
      }
    };

    async function initializeReviewPage() {
      try {
        elements.libraryInfo.textContent = "正在加载大容量题库缓存...";
        const loaded = await Promise.all([
          loadState(),
          loadManualData(),
          loadEditOverrides()
        ]);
        state = loaded[0];
        manualData = loaded[1];
        editOverrides = loaded[2];
        elements.libraryInfo.textContent = "已启用 IndexedDB 大容量本地存储，可保存更多手动题目、图片和做题记录。";
      } catch (error) {
        elements.libraryInfo.textContent = "大容量存储加载失败，已使用临时缓存。";
      }
      renderLibrary();
      updateStats();
    }

    initializeReviewPage();
  </script>
</body>
</html>`;
}

function writeTextFileAtomic(filePath, content) {
  ensureDir(path.dirname(filePath));
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, content, "utf8");
  fs.renameSync(tempPath, filePath);
}

async function storeReviewQuestion(options = {}) {
  const paths = getOutputPaths(options.outputDir);
  const existingRecords = parseExistingXml(paths.xmlPath);
  const incomingRecords = parseMessageRecords(options.messageText || "", options.source || "桌宠自动整理");
  const records = mergeRecords(existingRecords, incomingRecords);

  if (!records.length) {
    return {
      ok: false,
      content: "没有识别到可整理的小题。请发送包含题目、答案或解析的内容。",
      importedCount: 0,
      recordsCount: 0,
      ...paths
    };
  }

  const xml = buildXml(records);
  const html = buildReviewPracticeHtml(records);
  writeTextFileAtomic(paths.xmlPath, xml);
  writeTextFileAtomic(paths.htmlPath, html);

  return {
    ok: true,
    content: incomingRecords.length > 0
      ? `小题复习已更新：新增/合并 ${incomingRecords.length} 道题，共 ${records.length} 道题。`
      : `小题复习已重建：共 ${records.length} 道题。`,
    importedCount: incomingRecords.length,
    recordsCount: records.length,
    ...paths
  };
}

module.exports = {
  shouldHandleReviewTrigger,
  storeReviewQuestion
};
