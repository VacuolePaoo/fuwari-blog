# 友链管理

申请通过 Issue 表单提交；预检只评论，不改名单、不自动审核。真正写入 `src/data/friends.yaml` 的操作由站长给 Issue 加标签触发。

## 标签

| 标签 | 作用 |
| --- | --- |
| `友链申请` | 申请单标记，普通 Issue 不加 |
| `友链：待审核` | 新申请默认状态；只做预检，不改 YAML |
| `友链：已通过` | 首次通过：写入 YAML、下载头像并提交 `main`；已收录/已隐藏时：恢复显示 |
| `友链：已隐藏` | 给 YAML 对应条目加 `visible: false`，不删除数据 |
| `友链：未通过` | 关闭待审核申请，不写 YAML；已收录的申请不能用它删除 |
| `友链分类：<分类名>` | 必须先在 YAML 建好同名分类和图标；审核时由站长添加 |

状态标签是单选：加新状态会自动移除旧状态。先加“已通过”但没加分类时会评论提醒，补上分类标签后自动继续。审核通过后 Issue 自动关闭，之后仍可改标签隐藏或恢复。

其他规则：

- 同一域名（含隐藏条目和待审核申请）会拦截。
- 隐藏只修改 `visible`；恢复只移除 `visible` 并按需调整分类，不改 `date`、`issue`，不重复创建条目。
- 已显示的友链移除再添加 `友链：已通过`，会按 Issue 当前内容更新资料和头像，保留原 `date`、`issue`。
- 只有仓库所有者或有写权限的维护者可触发；机器人事件会被忽略；只删标签不做切换。
- 隐藏/恢复/调整分类复用同一个 Issue，不删 Issue。

## 首次配置

1. 创建标签（包含 YAML 中现有的全部分类）：

   ```bash
   GITHUB_TOKEN=<token> GITHUB_REPOSITORY=VacuolePaoo/fuwari-blog pnpm friends:labels
   ```

   token 需要 Issues 和 Contents 的读写权限。以后新增分类：先在 `src/data/friends.yaml` 建好 `category`、`icon`、`links`，再重跑一次上面的命令创建对应分类标签。

2. 仓库 Settings → Actions → General → Workflow permissions，允许工作流读写（或确保 `GITHUB_TOKEN` 有 `contents: write`、`issues: write`；工作流文件里已声明这两个权限）。

3. 部署检查：
   - 由外部平台监听 `main` 推送部署：机器人提交可直接触发部署。
   - 依赖 GitHub Actions 的 push 工作流部署：`GITHUB_TOKEN` 推送不会触发后续 workflow，需要给 checkout 配一个权限受限的 PAT。

4. `main` 开了分支保护的话，要允许 `github-actions[bot]` 推送。

## 新分类

1. 在 `src/data/friends.yaml` 添加分类对象（`category`、`icon`、`links`）。
2. 跑 `pnpm friends:labels`。
3. 给对应友链申请加 `友链分类：<新分类名>` 和 `友链：已通过`。

## 本地验证

```bash
pnpm friends:test
pnpm friends:validate
pnpm friends:dry-run --issue issue.json --status approved --category 常去的小站 --avatar avatar.png
```

`dry-run` 支持 `approved`、`hidden`、`rejected`；新增友链时 `--issue` 可以是 JSON，也可以是纯正文 Markdown，`--number` 传 Issue 编号，`--avatar` 可传本地图片（不传则下载表单里的头像）。只打印差异，不写仓库文件。