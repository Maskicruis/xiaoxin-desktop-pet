const fs = require("node:fs");
const path = require("node:path");
const initSqlJs = require("sql.js");

let sqlPromise = null;

function getSqlJs() {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile(file) {
        const resolved = require.resolve(`sql.js/dist/${file}`);
        const resourcesPath = process.resourcesPath || "";
        const candidates = [
          resourcesPath
            ? path.join(resourcesPath, "app.asar.unpacked", "node_modules", "sql.js", "dist", file)
            : "",
          resolved.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`),
          resourcesPath
            ? path.join(resourcesPath, "app", "node_modules", "sql.js", "dist", file)
            : "",
          resolved
        ].filter(Boolean);

        return candidates.find((candidate) => fs.existsSync(candidate)) || resolved;
      }
    });
  }

  return sqlPromise;
}

function nowIso() {
  return new Date().toISOString();
}

function compactKnowledgeText(value, maxLength = 400) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function cleanFactFragment(value, maxLength = 120) {
  return compactKnowledgeText(value, maxLength)
    .replace(/^[：:，,。.、\s]+/, "")
    .replace(/[。！？!?，,；;：:\s]+$/, "")
    .trim();
}

function extractUserFacts(text, sender = "用户") {
  const clean = String(text || "");
  const subject = compactKnowledgeText(sender, 120) || "用户";
  const rules = [
    { pattern: /我(?:叫|名叫|是)([^，。！？!?；;\n]{1,40})/g, predicate: "自称" },
    { pattern: /我(?:喜欢|偏好|爱)([^，。！？!?；;\n]{1,80})/g, predicate: "喜欢" },
    { pattern: /我(?:不喜欢|讨厌)([^，。！？!?；;\n]{1,80})/g, predicate: "不喜欢" },
    { pattern: /我(?:需要|希望|想要|想)([^，。！？!?；;\n]{1,120})/g, predicate: "需求" },
    { pattern: /记住[:：]?([^。！？!?\n]{1,140})/g, predicate: "要求记住" },
    { pattern: /(?:我的|我现在的)([^，。！？!?；;\n]{1,20})(?:是|为)([^，。！？!?；;\n]{1,80})/g, predicate: "属性" }
  ];
  const facts = [];

  for (const rule of rules) {
    for (const match of clean.matchAll(rule.pattern)) {
      const object = cleanFactFragment(match[2] || match[1], 140);
      const predicate =
        rule.predicate === "属性" && match[1]
          ? cleanFactFragment(match[1], 40)
          : rule.predicate;

      if (predicate && object && object.length >= 2) {
        facts.push({
          subject,
          predicate,
          object
        });
      }
    }
  }

  return facts.slice(0, 8);
}

class AgentMemoryStore {
  constructor({ userDataPath }) {
    this.dbPath = path.join(userDataPath, "agent-memory.sqlite");
    this.db = null;
  }

  async open() {
    if (this.db) {
      return this;
    }

    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    const SQL = await getSqlJs();
    const bytes = fs.existsSync(this.dbPath) ? fs.readFileSync(this.dbPath) : null;

    try {
      this.db = bytes ? new SQL.Database(bytes) : new SQL.Database();
    } catch (error) {
      if (!bytes) {
        throw error;
      }

      const backupPath = `${this.dbPath}.broken-${new Date().toISOString().replace(/[:.]/g, "-")}`;
      fs.copyFileSync(this.dbPath, backupPath);
      this.db = new SQL.Database();
    }

    this.db.run("PRAGMA user_version = 1");
    this.migrate();
    this.save();
    return this;
  }

  migrate() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'chat',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL DEFAULT 'fact',
        text TEXT NOT NULL,
        importance INTEGER NOT NULL DEFAULT 3,
        source TEXT NOT NULL DEFAULT 'conversation',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS knowledge_edges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT NOT NULL,
        predicate TEXT NOT NULL,
        object TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0.6,
        source TEXT NOT NULL DEFAULT 'memory',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_conversations_created ON conversations(created_at);
      CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at);
      CREATE INDEX IF NOT EXISTS idx_edges_subject ON knowledge_edges(subject);
    `);
  }

  save() {
    if (!this.db) {
      return;
    }

    const data = this.db.export();
    fs.writeFileSync(this.dbPath, Buffer.from(data));
  }

  close() {
    if (!this.db) {
      return;
    }

    try {
      this.db.close();
    } catch {}

    this.db = null;
  }

  addConversation({ role, content, mode }) {
    const text = String(content || "").trim();

    if (!text) {
      return;
    }

    const stmt = this.db.prepare(
      "INSERT INTO conversations (role, content, mode, created_at) VALUES (?, ?, ?, ?)"
    );
    stmt.run([String(role || "user"), text.slice(0, 12000), String(mode || "chat"), nowIso()]);
    stmt.free();
    this.save();
  }

  addMemory({ kind = "fact", text, importance = 3, source = "manual" }) {
    const clean = String(text || "").trim();

    if (!clean) {
      return;
    }

    const stmt = this.db.prepare(
      "INSERT INTO memories (kind, text, importance, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    );
    const timestamp = nowIso();
    stmt.run([
      String(kind || "fact"),
      clean.slice(0, 2000),
      Math.min(Math.max(Math.round(Number(importance) || 3), 1), 5),
      String(source || "manual"),
      timestamp,
      timestamp
    ]);
    stmt.free();
    this.save();
  }

  addKnowledgeEdge({ subject, predicate, object, confidence = 0.6, source = "manual" }) {
    const cleanSubject = String(subject || "").trim();
    const cleanPredicate = String(predicate || "").trim();
    const cleanObject = String(object || "").trim();

    if (!cleanSubject || !cleanPredicate || !cleanObject) {
      return;
    }

    const stmt = this.db.prepare(
      "INSERT INTO knowledge_edges (subject, predicate, object, confidence, source, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    );
    stmt.run([
      cleanSubject.slice(0, 200),
      cleanPredicate.slice(0, 120),
      cleanObject.slice(0, 400),
      Math.min(Math.max(Number(confidence) || 0.6, 0), 1),
      String(source || "manual"),
      nowIso()
    ]);
    stmt.free();
    this.save();
  }

  addMessageKnowledge({
    sender = "用户",
    text,
    source = "conversation",
    importance = 2,
    relation = "提到"
  }) {
    const cleanSender = compactKnowledgeText(sender, 120) || "用户";
    const cleanText = compactKnowledgeText(text, 1200);
    const result = {
      memories: 0,
      edges: 0
    };

    if (!cleanText) {
      return result;
    }

    this.addMemory({
      kind: source.includes("wechat") ? "wechat-message" : "message",
      text: `${cleanSender}: ${cleanText}`,
      importance,
      source
    });
    result.memories += 1;

    this.addKnowledgeEdge({
      subject: cleanSender,
      predicate: relation,
      object: compactKnowledgeText(cleanText, 360),
      confidence: 0.8,
      source
    });
    result.edges += 1;

    for (const fact of extractUserFacts(cleanText, cleanSender)) {
      this.addKnowledgeEdge({
        ...fact,
        confidence: 0.86,
        source
      });
      result.edges += 1;
    }

    return result;
  }

  addConversationKnowledge({
    userText,
    assistantText,
    source = "desktop-chat",
    sender = "用户"
  }) {
    const cleanUser = compactKnowledgeText(userText, 1200);
    const cleanAssistant = compactKnowledgeText(assistantText, 1200);
    const result = {
      memories: 0,
      edges: 0
    };

    if (!cleanUser && !cleanAssistant) {
      return result;
    }

    this.addMemory({
      kind: "conversation-turn",
      text: [`用户：${cleanUser}`, `小昕：${cleanAssistant}`].filter(Boolean).join("\n"),
      importance: 2,
      source
    });
    result.memories += 1;

    if (cleanUser) {
      const userResult = this.addMessageKnowledge({
        sender,
        text: cleanUser,
        source,
        importance: 2,
        relation: "提出"
      });
      result.memories += userResult.memories;
      result.edges += userResult.edges;
    }

    if (cleanAssistant) {
      this.addKnowledgeEdge({
        subject: "小昕",
        predicate: "回答",
        object: compactKnowledgeText(cleanAssistant, 360),
        confidence: 0.78,
        source
      });
      result.edges += 1;
    }

    return result;
  }

  listRecentMemories(limit = 8) {
    const safeLimit = Math.min(Math.max(Math.round(Number(limit) || 8), 1), 100);
    const result = this.db.exec(
      `SELECT kind, text, importance, source, updated_at
       FROM memories
       ORDER BY importance DESC, updated_at DESC
       LIMIT ${safeLimit}`
    );

    return rowsFromExec(result).map((row) => ({
      kind: row.kind,
      text: row.text,
      importance: row.importance,
      source: row.source,
      updatedAt: row.updated_at
    }));
  }

  listKnowledgeEdges(limit = 12) {
    const safeLimit = Math.min(Math.max(Math.round(Number(limit) || 12), 1), 300);
    const result = this.db.exec(
      `SELECT subject, predicate, object, confidence, source
       FROM knowledge_edges
       ORDER BY created_at DESC
       LIMIT ${safeLimit}`
    );

    return rowsFromExec(result).map((row) => ({
      subject: row.subject,
      predicate: row.predicate,
      object: row.object,
      confidence: row.confidence,
      source: row.source
    }));
  }

  listRecentConversation(limit = 10) {
    const safeLimit = Math.min(Math.max(Math.round(Number(limit) || 10), 1), 200);
    const result = this.db.exec(
      `SELECT role, content, mode, created_at
       FROM conversations
       ORDER BY id DESC
       LIMIT ${safeLimit}`
    );

    return rowsFromExec(result)
      .reverse()
      .map((row) => ({
        role: row.role,
        content: row.content,
        mode: row.mode,
        createdAt: row.created_at
      }));
  }

  seedKnowledgeFromRecentConversations(limit = 40) {
    const result = {
      conversations: 0,
      memories: 0,
      edges: 0
    };
    const recent = this.listRecentConversation(limit);

    for (const message of recent) {
      const text = compactKnowledgeText(message.content, 1200);

      if (!text) {
        continue;
      }

      result.conversations += 1;

      if (message.role === "assistant") {
        const item = this.addMessageKnowledge({
          sender: "小昕",
          text,
          source: "knowledge-graph-backfill",
          importance: 2,
          relation: "历史回答"
        });
        result.memories += item.memories;
        result.edges += item.edges;
        continue;
      }

      const isWechat = String(message.mode || "").includes("wechat");
      const item = this.addMessageKnowledge({
        sender: isWechat ? "微信用户" : "用户",
        text,
        source: isWechat ? "wechat-history-backfill" : "knowledge-graph-backfill",
        importance: isWechat ? 3 : 2,
        relation: isWechat ? "微信提到" : "历史提到"
      });
      result.memories += item.memories;
      result.edges += item.edges;
    }

    return result;
  }

  buildMemoryContext() {
    const memories = this.listRecentMemories(8);
    const edges = this.listKnowledgeEdges(12);

    if (memories.length === 0 && edges.length === 0) {
      return "长期记忆：暂无。";
    }

    const lines = ["长期记忆："];

    for (const memory of memories) {
      lines.push(`- [${memory.kind}/重要性${memory.importance}] ${memory.text}`);
    }

    if (edges.length > 0) {
      lines.push("", "知识图谱片段：");
      for (const edge of edges) {
        lines.push(`- ${edge.subject} --${edge.predicate}--> ${edge.object}`);
      }
    }

    return lines.join("\n");
  }
}

function rowsFromExec(result) {
  if (!Array.isArray(result) || result.length === 0) {
    return [];
  }

  const table = result[0];
  return table.values.map((values) => {
    const row = {};
    table.columns.forEach((column, index) => {
      row[column] = values[index];
    });
    return row;
  });
}

module.exports = {
  AgentMemoryStore
};
