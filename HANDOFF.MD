# 通知中枢网页交接

## 2026-11-04 列表排序和页内刷新

- `needsAttention()` 把 `event.status === 'open'` 或 `bugFix.status === 'pending_approval'` 的记录归为待处理。各组按 `createdAt` 倒序。来源分类把待处理卡片放在时间折叠组之前，回收站独立读取。
- 首页请求 `GET /v1/events?limit=8&order=attention`。后端在 `LIMIT` 前排序，较早的待处理项才不会被 8 条上限挡掉。展开和筛选仍读取至多 500 条，再由页面筛选。
- `#refreshHistory` 调用 `loadHistory()`。请求期间禁用按钮并显示「刷新中…」，成功或失败后恢复。手动刷新保留当前视图，审批或确认成功才滚动到列表顶部。

## 发布与复核

- [README](README.md) 有页面入口和回归命令。[后端 API 说明](https://github.com/liangzai4322/notification-hub/blob/main/docs/api.md) 记录 `order=attention` 的调用约定。调整排序契约时先验证 API，再发布页面。
- 2026-11-04 的排序提交为 `deeaf2ae8e4a68b8b0123b2022975bd83a7c7e21`，刷新提交为 `dc75265b56df19f28d5101ea5b4a7de8d8c6e82b`。回归覆盖桌面、390px 移动端、请求失败后重试及视图保留。
- GitHub 提交完成后，Pages 构建期间仍可能返回旧页面。等目标构建完成，再比对线上页面与预期 `docs/index.html`。刷新已打开的旧页面一次，即可载入新版按钮。

## 2026-11-06 日报项静默

- API GET events/trash 返回服务器计算的 dailyOnly 布尔值；与渠道 suppressImmediate 同源，不改变事件审计状态。先部署API，再发布网页。
- SSE/前台恢复仍走 loadHistory；dailyOnly 为 false 的新 open 一级/二级事件才提醒。true 显示“日报项”，缺字段不播放；即时失败/设备离线/独立业务保留，T18 B 选择尚未上线。
- 新增 tests/daily-only.test.mjs 与无依赖 client-lab，原排序/刷新/审批回归保留。已打开的旧网页需刷新一次；Android 原生安装包未改，本轮网页测试不证明原生运行。
- 历史客户端无提醒日志；control-center/collab/from-codex/T17-P2-replay.json 是隔离旧/新脚本重放，不是历史送达计数。生产30分钟观察结果由同目录 T17-P2-verification.md 交 Claude 审计。

## 2026-12-08 网页新通知同步优化（本轮权威交接）

- 基线是 `c9a96b3733aaaf78516eb1065fbd70c66d4a1a67`，已包含安卓轮次顺带发布的缓存／单请求合并；不要重复实施旧方案。当前主要问题是旧内容可见但新通知同步等待。
- 确认的网页缺口：断线重试退避可达 30 秒，原来没有 `online` 事件即时恢复；收到 SSE 后还人为等 120ms。新版复用可见页恢复逻辑，联网时立即取列表并重连，将额外合并延迟降为事件循环下一轮。
- 保留单在途请求与一个跟进；主动刷新会清除过期跟进意图，不增加固定密集轮询。长连接成功不再提前清除数据请求失败／缓存提示。
- 复用 Intl 时间格式化器，添加 API preconnect；未换框架、未改变默认 8 条、排序／来源时间分类／审批／日报静默／音效／回收站／登录契约，未改安卓及后端。
- 本机生产网页优化前热刷新 244/413ms，8 条渲染 0.3–1.1ms；接口传输仍是主要时间。GET 8 条约 22,065 bytes，其中页面实际使用字段约 5,367 bytes；本轮没有改后端，不能声称已减少线上响应体。
- 同浏览器、相同 8 条合成输入、固定 200ms API 延迟：正常更新旧版 332/336/337ms，新版 212/213/216ms；中位数减少 36.6%。人为预置真实存在的 30 秒退避状态并发 online 后：旧版 30,344ms、新版 209ms（145.2 倍）。后一个结果只证明受控恢复场景，不证明所有刷新或用户真实网络都快 100 倍。
- 运行时 JS 23,907→24,028 bytes，298→302 行；没有做到代码减半，不以压缩／删功能／移走代码凑指标。
- 18 项 Node 回归通过；390px 真实浏览器无横向溢出；隔离 SSE 更新与重新联网的浏览器验收通过。未创建、确认或删除生产测试通知。
- 踩坑：旧 tests/client-lab.mjs 把旧启动语句写死，上一轮改入口后导致日报静音测试 3 项未执行；本轮同步测试入口，将此前隔离目录的 8 项刷新回归收入 owning web 仓库并补上联网恢复等用例。新增 CI 对所有用例执行 `node --test tests/*.test.cjs tests/*.test.mjs`。
- 基准服务：`tests/browser-fixture.mjs`；输出与窄屏截图在本地 `artifacts/`（不含真实通知内容或凭据，已 gitignore）。报告 `docs/performance.html`。发布／回退只操作本轮网页改动，保留 docs/android/ 与其他人的新提交。
- 发布状态以本轮最终发布与线上字节回读为准，后续有据追加；用户浏览器需刷新一次加载新版。

- 本轮修复 PR：https://github.com/liangzai4322/notification-hub-web/pull/1 。新增 Web regression CI，回归结果以 PR 对应 head 为准；发布前需通过后再合并，禁止强推绕过别人的 main 变化。
