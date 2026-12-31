const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function getReminderStorePath(userDataPath) {
  return path.join(userDataPath, "schedules.json");
}

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf8");
}

function normalizeReminderStore(raw) {
  const reminders = Array.isArray(raw && raw.reminders) ? raw.reminders : [];

  return {
    version: 1,
    reminders: reminders
      .filter((item) => item && item.id && item.dueAt)
      .map((item) => ({
        id: String(item.id),
        dueAt: String(item.dueAt),
        contact: String(item.contact || "我"),
        message: String(item.message || ""),
        status: ["pending", "sending", "sent", "failed", "canceled"].includes(item.status)
          ? item.status
          : "pending",
        createdAt: String(item.createdAt || new Date().toISOString()),
        updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
        sentAt: item.sentAt ? String(item.sentAt) : "",
        lastError: item.lastError ? String(item.lastError) : "",
        lastResult: item.lastResult ? String(item.lastResult).slice(-4000) : "",
        attempts: Math.max(0, Number(item.attempts || 0))
      }))
  };
}

function loadReminderStore(userDataPath) {
  return normalizeReminderStore(readJsonFile(getReminderStorePath(userDataPath), { version: 1, reminders: [] }));
}

function saveReminderStore(userDataPath, store) {
  writeJsonFile(getReminderStorePath(userDataPath), normalizeReminderStore(store));
}

function parseNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildLocalDate(year, month, day, hour = 9, minute = 0) {
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseReminderTime(input, now = new Date()) {
  const raw = String(input || "").trim();

  if (!raw) {
    return null;
  }

  const clean = raw
    .replace(/[，。]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const relative = clean.match(/^(\d+(?:\.\d+)?)\s*(秒|分钟|分|小时|时|天|日)后$/);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2];
    const ms =
      unit === "秒"
        ? amount * 1000
        : unit === "分钟" || unit === "分"
          ? amount * 60 * 1000
          : unit === "小时" || unit === "时"
            ? amount * 60 * 60 * 1000
            : amount * 24 * 60 * 60 * 1000;
    return new Date(now.getTime() + ms);
  }

  const tomorrow = clean.match(/^明天\s*(\d{1,2})(?:[:点：](\d{1,2}))?/);
  if (tomorrow) {
    const date = new Date(now);
    date.setDate(date.getDate() + 1);
    date.setHours(Number(tomorrow[1]), Number(tomorrow[2] || 0), 0, 0);
    return date;
  }

  const todayTime = clean.match(/^今天?\s*(\d{1,2})(?:[:点：](\d{1,2}))?$/) || clean.match(/^(\d{1,2})(?:[:点：](\d{1,2}))$/);
  if (todayTime) {
    const date = new Date(now);
    date.setHours(Number(todayTime[1]), Number(todayTime[2] || 0), 0, 0);

    if (date.getTime() <= now.getTime()) {
      date.setDate(date.getDate() + 1);
    }

    return date;
  }

  const monthDay = clean.match(/^(\d{1,2})月(\d{1,2})日?\s*(?:(\d{1,2})(?:[:点：](\d{1,2}))?)?/);
  if (monthDay) {
    const candidate = buildLocalDate(
      now.getFullYear(),
      Number(monthDay[1]),
      Number(monthDay[2]),
      Number(monthDay[3] || 9),
      Number(monthDay[4] || 0)
    );

    if (candidate && candidate.getTime() <= now.getTime()) {
      candidate.setFullYear(candidate.getFullYear() + 1);
    }

    return candidate;
  }

  const full = clean.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?\s*(?:(\d{1,2})(?:[:点：](\d{1,2}))?)?/);
  if (full) {
    return buildLocalDate(
      Number(full[1]),
      Number(full[2]),
      Number(full[3]),
      Number(full[4] || 9),
      Number(full[5] || 0)
    );
  }

  const parsed = new Date(clean.replace(/-/g, "/"));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function createReminder(userDataPath, input) {
  const due = parseReminderTime(input && (input.dueAt || input.time || input.when));
  const contact = String((input && (input.contact || input.person || input.target)) || "我").trim() || "我";
  const message = String((input && (input.message || input.content || input.text)) || "").trim();

  if (!due || due.getTime() <= Date.now() - 1000) {
    return {
      ok: false,
      content: "提醒时间无效或已经过去。请使用 2026-06-29 18:30、明天 9:00、10分钟后 这类格式。"
    };
  }

  if (!message) {
    return {
      ok: false,
      content: "提醒内容不能为空。"
    };
  }

  const store = loadReminderStore(userDataPath);
  const now = new Date().toISOString();
  const reminder = {
    id: crypto.randomUUID(),
    dueAt: due.toISOString(),
    contact,
    message,
    status: "pending",
    createdAt: now,
    updatedAt: now,
    sentAt: "",
    lastError: "",
    lastResult: "",
    attempts: 0
  };

  store.reminders.push(reminder);
  saveReminderStore(userDataPath, store);

  return {
    ok: true,
    reminder,
    content: `已创建微信提醒：${contact} · ${due.toLocaleString("zh-CN", { hour12: false })} · ${message}`
  };
}

function listReminders(userDataPath, options = {}) {
  const includeDone = options.includeDone !== false;
  const store = loadReminderStore(userDataPath);

  return includeDone
    ? store.reminders
    : store.reminders.filter((item) => item.status === "pending" || item.status === "sending");
}

function getDueReminders(userDataPath, now = new Date()) {
  return listReminders(userDataPath, { includeDone: false }).filter((item) => {
    const due = new Date(item.dueAt);
    return item.status === "pending" && !Number.isNaN(due.getTime()) && due.getTime() <= now.getTime();
  });
}

function updateReminder(userDataPath, id, patch) {
  const store = loadReminderStore(userDataPath);
  const index = store.reminders.findIndex((item) => item.id === id);

  if (index < 0) {
    return null;
  }

  store.reminders[index] = {
    ...store.reminders[index],
    ...(patch || {}),
    updatedAt: new Date().toISOString()
  };
  saveReminderStore(userDataPath, store);
  return store.reminders[index];
}

function deleteReminder(userDataPath, id) {
  const store = loadReminderStore(userDataPath);
  const before = store.reminders.length;
  store.reminders = store.reminders.filter((item) => item.id !== id);
  saveReminderStore(userDataPath, store);
  return before !== store.reminders.length;
}

module.exports = {
  createReminder,
  deleteReminder,
  getDueReminders,
  getReminderStorePath,
  listReminders,
  loadReminderStore,
  parseReminderTime,
  saveReminderStore,
  updateReminder
};
