const BING_SEARCH_ENDPOINT = "https://www.bing.com/search";
const DUCK_SEARCH_ENDPOINT = "https://html.duckduckgo.com/html/";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) AnimeDesktopPet/0.1";

function decodeHtml(value) {
  return String(value || "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(html) {
  return decodeHtml(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDuckDuckGoUrl(rawUrl) {
  let value = decodeHtml(rawUrl || "").trim();

  if (value.startsWith("//")) {
    value = `https:${value}`;
  }

  try {
    const parsed = new URL(value);
    const redirected = parsed.searchParams.get("uddg");

    if (redirected) {
      return decodeURIComponent(redirected);
    }

    return parsed.href;
  } catch (error) {
    return value;
  }
}

function normalizeBingUrl(rawUrl) {
  const value = decodeHtml(rawUrl || "").trim();

  try {
    const parsed = new URL(value);
    const direct = parsed.searchParams.get("u") || parsed.searchParams.get("url");

    if (direct) {
      return direct.startsWith("a1") ? Buffer.from(direct.slice(2), "base64").toString("utf8") : direct;
    }

    return parsed.href;
  } catch (error) {
    return value;
  }
}

async function fetchText(url, timeoutMs = 12000, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromParent = () => controller.abort();

  if (signal && signal.aborted) {
    controller.abort();
  } else if (signal) {
    signal.addEventListener("abort", abortFromParent, { once: true });
  }

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.6"
      }
    });

    const contentType = response.headers.get("content-type") || "";

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    if (!/text|html|json|xml/i.test(contentType)) {
      return "";
    }

    return await response.text();
  } finally {
    clearTimeout(timeout);
    if (signal) {
      signal.removeEventListener("abort", abortFromParent);
    }
  }
}

function parseDuckDuckGoResults(html, limit) {
  const results = [];
  const linkPattern = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = linkPattern.exec(html)) && results.length < limit) {
    const url = normalizeDuckDuckGoUrl(match[1]);
    const title = stripTags(match[2]);
    const nearbyHtml = html.slice(match.index, Math.min(html.length, match.index + 3600));
    const snippetMatch =
      nearbyHtml.match(/<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i) ||
      nearbyHtml.match(/<div[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/div>/i);
    const snippet = stripTags(snippetMatch ? snippetMatch[1] : "");

    if (title && /^https?:\/\//i.test(url)) {
      results.push({
        title,
        url,
        snippet
      });
    }
  }

  return results;
}

function parseBingResults(html, limit) {
  const results = [];
  const resultPattern = /<li[^>]+class="b_algo"[\s\S]*?<\/li>/gi;
  let match;

  while ((match = resultPattern.exec(html)) && results.length < limit) {
    const block = match[0];
    const linkMatch = block.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);

    if (!linkMatch) {
      continue;
    }

    const url = normalizeBingUrl(linkMatch[1]);
    const title = stripTags(linkMatch[2]);
    const snippetMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = stripTags(snippetMatch ? snippetMatch[1] : "");

    if (title && /^https?:\/\//i.test(url) && !/bing\.com\/(search|ck\/a)/i.test(url)) {
      results.push({
        title,
        url,
        snippet
      });
    }
  }

  return results;
}

function extractReadableText(html) {
  const titleMatch = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";
  const text = stripTags(html)
    .replace(/\b(function|var|let|const)\b[\s\S]{0,200}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    title,
    excerpt: text.slice(0, 1400)
  };
}

async function enrichResult(result, signal) {
  try {
    const html = await fetchText(result.url, 10000, signal);
    const readable = extractReadableText(html);

    return {
      ...result,
      pageTitle: readable.title,
      excerpt: readable.excerpt
    };
  } catch (error) {
    return {
      ...result,
      excerpt: ""
    };
  }
}

async function searchAndReadWeb(query, limit, options = {}) {
  const requestedLimit = Number(limit);
  const safeLimit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.round(requestedLimit)
    : Number.POSITIVE_INFINITY;
  const signal = options.signal;
  const attempts = [
    {
      url: `${BING_SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`,
      parse: parseBingResults
    },
    {
      url: `${DUCK_SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`,
      parse: parseDuckDuckGoResults
    }
  ];
  let searchResults = [];
  let lastError = null;

  for (const attempt of attempts) {
    try {
      const html = await fetchText(attempt.url, 15000, signal);
      searchResults = attempt.parse(html, safeLimit);

      if (searchResults.length > 0) {
        break;
      }
    } catch (error) {
      lastError = error;
    }
  }

  if (searchResults.length === 0) {
    return {
      ok: false,
      query,
      results: [],
      content: lastError ? `搜索失败：${lastError.message}` : "没有找到可用的网页搜索结果。"
    };
  }

  const settled = await Promise.allSettled(searchResults.map((result) => enrichResult(result, signal)));
  const results = settled.map((item, index) =>
    item.status === "fulfilled" ? item.value : searchResults[index]
  );

  return {
    ok: true,
    query,
    results
  };
}

function formatSearchContext(searchPayload) {
  const now = new Date().toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false
  });

  return [
    `联网搜索时间：${now}`,
    `搜索问题：${searchPayload.query}`,
    "",
    ...searchPayload.results.map((result, index) => {
      const number = index + 1;
      const excerpt = result.excerpt || result.snippet || "无可读正文摘录。";

      return [
        `[${number}] ${result.title}`,
        `URL: ${result.url}`,
        result.snippet ? `搜索摘要: ${result.snippet}` : "",
        `正文摘录: ${excerpt}`
      ]
        .filter(Boolean)
        .join("\n");
    })
  ].join("\n");
}

module.exports = {
  formatSearchContext,
  searchAndReadWeb
};
