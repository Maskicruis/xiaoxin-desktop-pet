# 小昕桌宠 · XiaoXin Desktop Pet

<img src="assets/characters/lake-girl/pet.png" alt="小昕 · 星光" width="160" align="right">

Windows 桌面伴侣，基于 Electron。对话和内置智能体直连 DeepSeek，微信通过 OpenClaw 的微信插件收发消息。无需安装或登录其他编程智能体。

- 对话与智能体两种模式：联网检索、翻译、长期记忆和知识图谱。
- 日程提醒、消费看板、小题练习与错题本。题库与记账数据在本机保存。
- 静态角色支持轻微跟随、点击和朗读动作；兼容外部 Live2D 包的视线跟随和口型驱动。
- 微信首次扫码后自动上线，网关退出后退避重试，手动关闭后跨重启保持关闭。

## 使用

从 [Releases](https://github.com/Maskicruis/xiaoxin-desktop-pet/releases/latest) 下载 Windows x64 便携版，放在固定的可写目录运行。开源版使用单独生成的星光角色，不包含个人素材、模型权重、语音样本或登录状态。首版未进行 Windows 代码签名。

1. 在「AI 模型」填写自己的 [DeepSeek API Key](https://platform.deepseek.com/)，选择模型、保存并测试。调用 API 可能产生费用。
2. 可选微信：先安装 [Node.js 24 x64](https://nodejs.org/) 和 npm。打开「平台 → 安装/扫码连接」，按提示安装 OpenClaw 和微信插件并完成授权。以后启动时会自动连接已绑定账号。授权过期需重新扫码。关闭「微信 ClawBot 自动上线」会停止本应用管理的网关和微信提醒，不会删除凭据。仅需微信时不必启用额外 HTTP 回调。
3. 可选语音：Edge TTS 需要本地 Python 和 edge-tts；自建语音服务可在语音设置中配置。角色动作可在「角色」中关闭。
4. 程序从 GitHub Releases 检查稳定版；可关闭自动检查或手动检查。用户确认后才下载，核对 SHA-256，校验成功后打开所在文件夹。退出旧版，在固定目录运行新版。外部角色、runtime、portable-data 留在原目录，不要公开上传。更新不会自动覆盖程序。

## 开发与验证

Windows 10/11 x64、Node.js 24、npm、系统自带 tar.exe。安装时从锁文件还原依赖、准备 Electron，并从 npm 依赖复制 PixiJS 和渲染适配器。

```powershell
npm ci
npm run validate
npm test
npm run test:ui
npm start
npm run build:win
```

输出在 release/。测试使用临时数据目录，不需要 API 密钥。使用外部角色时，在可执行文件同级建立 characters/index.json，格式参考 assets/characters/index.json。每个子目录需有 manifest.json、图标和静态回退图。Live2D 另外提供自己有使用权的模型和运行库，如：

```json
{
  "id": "my-character", "displayName": "My character", "icon": "icon.png",
  "sprites": { "idle": "pet.png" },
  "live2d": { "version": "cubism4", "model": "live2d/model.model3.json", "runtime": "live2d/live2dcubismcore.js" }
}
```

## 隐私与安全

对话、相关记忆、工具结果会发送到配置的 DeepSeek 服务；启用联网、微信或在线朗读时，相应内容还会交给各自服务。配置及密钥在本机存储，非加密保险箱。不要分享 AppData、工作目录、导出的网页或 portable-data。只加载可信的角色脚本和自定义技能，后者可运行本机命令。微信网关只监听本机，使用令牌鉴权。首次绑定请确认账号与可访问的会话。不要将敏感数据或他人信息发给机器人。

## 发布与许可

按 [发布流程](docs/release.md) 推送版本标签。代码采用 [MIT](LICENSE)。公开版的星光角色为本项目单独生成；第三方依赖遵循各自许可证。仓库未附带 Live2D Cubism Core、示例模型或私有角色。互动设计参考 [HiyoriAI](https://github.com/luckui/HiyoriAI) 与 [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)。
