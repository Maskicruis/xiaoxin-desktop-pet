# 发布稳定版

1. 在干净工作区更新 package.json、package-lock.json 的版本，执行 npm ci、npm run validate、npm test、npm run test:ui。检查 git diff，确认没有凭据、模型或个人数据。
2. 合并到 main 后创建对应标签（例如 git tag v0.2.1），执行 git push origin v0.2.1。GitHub Actions 在 Windows 构建，核对标签版本并发布便携版及校验文件。失败时检查 Actions 日志，未公开的草稿不会推送。
3. 默认在发布后前 24 小时向 10% 设备提示，随后 50%，72 小时后全量。设备分组只在本地生成，无需上传设备 ID。每 12 小时检查，已提示的同一版本不重复打扰。手动检查不受分组限制。
4. 在 Release 描述中加入 HTML 注释 `<!-- rollout:25 -->` 可固定为 25%；改成 `<!-- rollout:0 -->` 暂停推送（包括手动检查）。删除注释可恢复默认进度。
5. 仅接受本仓库的稳定标签 vX.Y.Z 和 AnimeDesktopPet-X.Y.Z-portable.exe，校验 GitHub API 的资产长度及 SHA-256。摘要校验不是数字签名。请保护仓库发布权限，不要复用已发布的版本号。

Fork 时需先修改 src/updates.js 中的仓库、package.json 的 repository 以及 README 下载链接。
