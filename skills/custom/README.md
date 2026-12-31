# Custom Skills

自定义技能是一个 JSON 文件，用来把桌宠里的工具调用转成本机命令、脚本或工作流。

正式技能建议放到：

```text
%APPDATA%\anime-desktop-pet\skills
```

最小格式：

```json
{
  "name": "my_skill",
  "description": "技能说明，会提供给大模型作为工具选择参考。",
  "command": "python",
  "argsTemplate": ["C:/tools/my_skill.py", "{{input}}"],
  "parameters": {
    "type": "object",
    "properties": {
      "input": { "type": "string", "description": "输入文本" }
    },
    "required": ["input"]
  }
}
```

`argsTemplate` 支持 `{{字段名}}` 占位符。技能执行结果会回传给模型，模型再继续回答或决定下一步动作。
