# Skills Library

这个目录会随桌宠程序一起打包，用来存放内置技能说明和自定义技能模板。

运行时会读取两个位置：
- 程序内置：`skills/custom/*.json`
- 用户自定义：`%APPDATA%\anime-desktop-pet\skills\*.json`

同名技能以用户自定义目录为准，方便你升级程序时保留自己的工作流。

当前内置技能由代码实现，说明文件在 `skills/builtin`：
- `web_search`
- `remember_fact`
- `add_knowledge_edge`
- `translate_text`
- `search_selected_text`
- `schedule_wechat_reminder`
- `wechat_send_message`

正式自定义技能建议放到：

```text
%APPDATA%\anime-desktop-pet\skills
```

桌宠会把这些技能暴露给智能体 ReAct 循环，由模型在需要时选择调用。
