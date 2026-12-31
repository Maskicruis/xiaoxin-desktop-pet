const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { formatSearchContext, searchAndReadWeb } = require("./webSearch");
const { createReminder } = require("./scheduleStore");
const { sendChat } = require("../llm");

function safeJsonParse(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function truncate(value, length = 4000) {
  return String(value || "").slice(0, length);
}

function fillTemplate(value, args) {
  return String(value).replace(/\{\{(\w+)\}\}/g, (_, key) => String(args && args[key] !== undefined ? args[key] : ""));
}

class SkillRegistry {
  constructor({ settings, character, memoryStore, userDataPath, signal }) {
    this.settings = settings;
    this.character = character;
    this.memoryStore = memoryStore;
    this.userDataPath = userDataPath;
    this.signal = signal;
    this.skills = new Map();
    this.registerBuiltins();
    this.loadCustomSkills();
  }

  register(skill) {
    if (!skill || !skill.name) {
      return;
    }

    this.skills.set(skill.name, skill);
  }

  registerBuiltins() {
    this.register({
      name: "web_search",
      description: "搜索网页并读取摘要，适合查找最新资料、政策、新闻、价格和可验证来源。",
      tool: {
        type: "function",
        function: {
          name: "web_search",
          description: "搜索网页并读取摘要。",
          parameters: {
            type: "object",
            properties: {
              query: { type: "string", description: "搜索关键词或问题" },
              limit: { type: "integer", description: "可选的结果数量；不填则尽量读取搜索页返回的全部结果", minimum: 1 }
            },
            required: ["query"]
          }
        }
      },
      execute: async (args) => {
        const agent = (this.settings && this.settings.agent) || {};
        const settingLimit = agent.searchResultLimitEnabled ? Number(agent.searchResultLimit) : 0;
        const requestedLimit = Number(args.limit);
        const limit = settingLimit > 0
          ? requestedLimit > 0
            ? Math.min(requestedLimit, settingLimit)
            : settingLimit
          : requestedLimit > 0
            ? requestedLimit
            : undefined;
        const payload = await searchAndReadWeb(args.query, limit, { signal: this.signal });
        return payload.ok
          ? {
              ok: true,
              query: payload.query,
              results: payload.results
            }
          : payload;
      }
    });

    this.register({
      name: "remember_fact",
      description: "把用户偏好、长期事实、项目要求或手动规则写入长期记忆。",
      tool: {
        type: "function",
        function: {
          name: "remember_fact",
          description: "写入一条长期记忆。",
          parameters: {
            type: "object",
            properties: {
              text: { type: "string", description: "要记住的事实、偏好或规则" },
              kind: { type: "string", description: "memory 类型，例如 preference/fact/project/manual" },
              importance: { type: "integer", description: "重要性 1 到 5", minimum: 1, maximum: 5 }
            },
            required: ["text"]
          }
        }
      },
      execute: async (args) => {
        this.memoryStore.addMemory({
          text: args.text,
          kind: args.kind || "fact",
          importance: args.importance || 3,
          source: "tool"
        });
        return { ok: true, content: "已写入长期记忆。" };
      }
    });

    this.register({
      name: "add_knowledge_edge",
      description: "把知识图谱三元组写入长期记忆，例如 用户-偏好-简短中文回答。",
      tool: {
        type: "function",
        function: {
          name: "add_knowledge_edge",
          description: "写入知识图谱三元组。",
          parameters: {
            type: "object",
            properties: {
              subject: { type: "string", description: "主体" },
              predicate: { type: "string", description: "关系" },
              object: { type: "string", description: "客体" },
              confidence: { type: "number", minimum: 0, maximum: 1 }
            },
            required: ["subject", "predicate", "object"]
          }
        }
      },
      execute: async (args) => {
        this.memoryStore.addKnowledgeEdge({
          subject: args.subject,
          predicate: args.predicate,
          object: args.object,
          confidence: args.confidence || 0.7,
          source: "tool"
        });
        return { ok: true, content: "已写入知识图谱。" };
      }
    });

    this.register({
      name: "translate_text",
      description: "Translate selected or provided text into the target language. Use it when the user asks for follow translation or text translation.",
      tool: {
        type: "function",
        function: {
          name: "translate_text",
          description: "Translate text into a target language.",
          parameters: {
            type: "object",
            properties: {
              text: { type: "string", description: "Text to translate" },
              targetLanguage: { type: "string", description: "Target language, default Chinese" }
            },
            required: ["text"]
          }
        }
      },
      execute: async (args) => {
        const text = String(args.text || "").trim();
        const targetLanguage = String(args.targetLanguage || "中文").trim() || "中文";

        if (!text) {
          return {
            ok: false,
            content: "没有可翻译的文本。"
          };
        }

        const response = await sendChat({
          llm: this.settings.llm,
          character: this.character,
          systemAddon: "你是小昕的跟随翻译技能。请只输出翻译结果，不要解释。",
          messages: [
            {
              role: "user",
              content: `请把下面文本翻译成${targetLanguage}：\n\n${text.slice(0, 8000)}`
            }
          ],
          options: {
            signal: this.signal
          }
        });

        return response.ok
          ? {
              ok: true,
              content: response.content
            }
          : response;
      }
    });

    this.register({
      name: "schedule_wechat_reminder",
      description: "Create a calendar/schedule reminder. At the due time, desktop pet will send it via ClawBot/OpenClaw WeChat.",
      tool: {
        type: "function",
        function: {
          name: "schedule_wechat_reminder",
          description: "Schedule a future WeChat reminder through ClawBot/OpenClaw.",
          parameters: {
            type: "object",
            properties: {
              dueAt: { type: "string", description: "Reminder time, e.g. 10分钟后, 明天 9:00, 2026-06-29 18:30" },
              contact: { type: "string", description: "WeChat target/person. Use 我 for the latest ClawBot session." },
              message: { type: "string", description: "Reminder content" }
            },
            required: ["dueAt", "message"]
          }
        }
      },
      execute: async (args) => createReminder(this.userDataPath, {
        dueAt: args.dueAt || args.time || args.when,
        contact: args.contact || args.person || args.target || "我",
        message: args.message || args.content || args.text
      })
    });

    this.register({
      name: "search_selected_text",
      description: "Search and explain selected text for report reading/writing. Use when the user wants follow search, concept explanation, source lookup, or quick research on highlighted text.",
      tool: {
        type: "function",
        function: {
          name: "search_selected_text",
          description: "Search the web for selected text and summarize useful context.",
          parameters: {
            type: "object",
            properties: {
              text: { type: "string", description: "Selected text or question to search" },
              limit: { type: "integer", description: "Optional number of search results" }
            },
            required: ["text"]
          }
        }
      },
      execute: async (args) => {
        const query = String(args.text || args.query || "").replace(/\s+/g, " ").trim();

        if (!query) {
          return {
            ok: false,
            content: "没有可搜索的文本。"
          };
        }

        const agent = (this.settings && this.settings.agent) || {};
        const settingLimit = agent.searchResultLimitEnabled ? Number(agent.searchResultLimit) : 0;
        const requestedLimit = Number(args.limit);
        const limit = settingLimit > 0
          ? requestedLimit > 0
            ? Math.min(requestedLimit, settingLimit)
            : settingLimit
          : requestedLimit > 0
            ? requestedLimit
            : undefined;
        const searchPayload = await searchAndReadWeb(query.slice(0, 500), limit, { signal: this.signal });

        if (!searchPayload.ok) {
          return searchPayload;
        }

        const response = await sendChat({
          llm: this.settings.llm,
          character: this.character,
          systemAddon: [
            "你是小昕的跟随搜索技能，帮助用户阅读报告、写材料、理解陌生概念。",
            "请结合搜索结果输出中文：核心解释、可用于报告的要点、注意事项、来源链接。"
          ].join("\n"),
          messages: [
            {
              role: "user",
              content: `选中文本：\n${query.slice(0, 6000)}\n\n搜索资料：\n${formatSearchContext(searchPayload)}`
            }
          ],
          options: {
            signal: this.signal
          }
        });

        return response.ok
          ? {
              ok: true,
              content: response.content,
              results: searchPayload.results
            }
          : response;
      }
    });

    this.register({
      name: "wechat_send_message",
      description: "发送微信消息。默认提供技能接口，需要绑定本地自动化脚本后才能真正发送。",
      tool: {
        type: "function",
        function: {
          name: "wechat_send_message",
          description: "发送微信消息给指定联系人。",
          parameters: {
            type: "object",
            properties: {
              contact: { type: "string", description: "联系人或群聊名称" },
              message: { type: "string", description: "要发送的内容" }
            },
            required: ["contact", "message"]
          }
        }
      },
      execute: async (args) => {
        const custom = this.skills.get("custom_wechat_send_message");
        if (custom) {
          return custom.execute(args);
        }

        return {
          ok: false,
          content:
            "微信发送技能尚未绑定自动化脚本。请在用户数据 skills 目录添加 custom_wechat_send_message.json，指定 command 和 argsTemplate。"
        };
      }
    });
  }

  ensureExample(skillsDir) {
    const examplePath = path.join(skillsDir, "custom_wechat_send_message.example.json");

    if (fs.existsSync(examplePath)) {
      return;
    }

    fs.writeFileSync(
      examplePath,
      JSON.stringify(
        {
          name: "custom_wechat_send_message",
          description: "示例：把微信发送动作交给自己的 AutoHotkey/Python/UIAutomation 脚本。",
          command: "python",
          argsTemplate: ["C:/tools/send_wechat.py", "{{contact}}", "{{message}}"],
          parameters: {
            type: "object",
            properties: {
              contact: { type: "string" },
              message: { type: "string" }
            },
            required: ["contact", "message"]
          }
        },
        null,
        2
      ),
      "utf8"
    );
  }

  loadCustomSkills() {
    const userSkillsDir = path.join(this.userDataPath, "skills");
    fs.mkdirSync(userSkillsDir, { recursive: true });
    this.ensureExample(userSkillsDir);

    const packagedCustomDir = path.resolve(__dirname, "..", "..", "skills", "custom");
    this.loadCustomSkillFiles(packagedCustomDir);
    this.loadCustomSkillFiles(userSkillsDir);
  }

  loadCustomSkillFiles(skillsDir) {
    if (!fs.existsSync(skillsDir)) {
      return;
    }

    const files = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json") && !entry.name.endsWith(".example.json"));

    for (const file of files) {
      const fullPath = path.join(skillsDir, file.name);
      const config = safeJsonParse(fs.readFileSync(fullPath, "utf8"));

      if (!config || config.enabled === false || !config.name || !config.command) {
        continue;
      }

      this.register({
        name: String(config.name),
        description: String(config.description || "用户自定义技能"),
        tool: {
          type: "function",
          function: {
            name: String(config.name),
            description: String(config.description || "用户自定义技能"),
            parameters: config.parameters || {
              type: "object",
              properties: {}
            }
          }
        },
        execute: (args) => this.executeCustomCommand(config, args)
      });
    }
  }

  listForPrompt() {
    return [...this.skills.values()].map((skill) => ({
      name: skill.name,
      description: skill.description
    }));
  }

  getTools({ mode }) {
    return [...this.skills.values()].filter((skill) => mode.allowTools && skill.tool)
      .map((skill) => skill.tool);
  }

  async execute(name, args) {
    const skill = this.skills.get(name);

    if (!skill) {
      return {
        ok: false,
        content: `未找到技能：${name}`
      };
    }

    try {
      return await skill.execute(args || {});
    } catch (error) {
      return {
        ok: false,
        content: `技能 ${name} 执行失败：${error.message || error}`
      };
    }
  }

  executeCustomCommand(config, args) {
    const command = String(config.command || "").trim();
    const template = Array.isArray(config.argsTemplate) ? config.argsTemplate : [];
    const argv = template.map((item) => fillTemplate(item, args));

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let settled = false;
      const child = spawn(command, argv, {
        windowsHide: true,
        shell: Boolean(config.shell),
        cwd: config.cwd || this.userDataPath
      });

      const finish = (payload) => {
        if (settled) {
          return;
        }

        settled = true;
        if (this.signal) {
          this.signal.removeEventListener("abort", handleAbort);
        }
        resolve(payload);
      };

      const handleAbort = () => {
        try {
          child.kill();
        } catch {
          // Ignore process cleanup failures.
        }

        finish({
          ok: false,
          content: "自定义技能已停止。"
        });
      };

      if (this.signal) {
        if (this.signal.aborted) {
          handleAbort();
          return;
        }

        this.signal.addEventListener("abort", handleAbort, { once: true });
      }

      if (child.stdout) {
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
          stdout += chunk;
        });
      }

      if (child.stderr) {
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
          stderr += chunk;
        });
      }

      child.on("error", (error) => {
        finish({
          ok: false,
          content: `自定义技能启动失败：${error.message}`
        });
      });
      child.on("exit", (code) => {
        finish({
          ok: code === 0,
          content: truncate(stdout || stderr || `自定义技能退出码：${code}`)
        });
      });
    });
  }
}

module.exports = {
  SkillRegistry
};
