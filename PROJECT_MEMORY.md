# 项目记忆

## 2026-12-15 按负责人看项目与跨项目进度

- 项目「任务」直接选人，或从「成员与设置 / 项目成员」点「查看进度」进入 `/projects/:id/work-items?ownerId=成员编号`。项目进度和范围数字跟随该成员，切换状态、清除普通筛选保留成员。选择「全部负责人」恢复项目范围。任务分组行保留整组进度并注明全组。
- 工作空间「成员进度」沿用 `/workload`。点姓名或搜索成员进入 `/workload?ownerId=成员编号`。进行中、接下来、最近交付独立分页。最近交付按实际交付日倒序，缺失日期排末尾。选定周只影响名单中的到期列。姓名重复时用编号区分。旧的数字明细入口保留。
- 个人统计按当前负责人，已交付数除以该人未取消任务数，零任务不显示百分比。进展署名仍取实际作者，Bug 按执行人另计。跨项目仅汇总可读的进行中项目，管理员与观察者全局可读，项目经理作为 USER 只能看已加入项目。查看进度不转移任务、不改变写权限，不修改数据库。旧「人员负载」入口名称已废弃。
- 接口 #28 增加 deliveryDoneCount，进入或切换个人、返回名单时重新核对人员和汇总，丢弃旧请求。明细走 #74、#75，在数据库分页前排序，业务日来自后端。单项详情返回时保留原成员和页码。原 `/workload` 和项目任务链接继续有效。

## 2026-12-15 任务页提供可选分组

- 项目默认「任务」列表。没有分组时允许 PM 或 ADMIN 直接输入标题创建，隐藏无意义的分组选择、筛选及移动。需要分类再点「新建分组」。有组后在「任务分组」中维护，组名直接通向组内工作页，设置提供同一个入口。
- 「分组」沿用模块，「未分组」沿用项目级工作项。既有文件、审批、日志和原 ID 均保留。分组没有阶段日期，不计入任务分母。分组汇总按整组未取消任务统计，正文服从筛选。组内先看未交付，能直接录入和推进，完成与取消留在历史区。
- 任务页用分组编号区分重名和「未分组」等系统选项。输入标题后，原分组不可用时须重新选择，不能自动移入其他分组。进入「未分组」再后退时恢复原搜索和折叠。
- /projects/:id/modules 已合并至 /projects/:id/work-items?group=module。旧单组链接 /projects/:projectId/modules/:moduleId 不变。角色、归档、权限、服务端日期和数据库结构未变。此前独立模块目录及「按模块分组 → 管理分组」操作已废弃。

## 2026-12-15 甘特图优先展示接下来的安排

- 项目进度继续按已交付任务数占比计算。下一次只有一件事时直接写日期、动作和名称，同时有多项时按开始、截止、阶段目标分别计数。仍有未完成任务但没有下一次安排时明确显示「暂无后续排期」。
- 未完成任务的横条只使用计划开始和截止日。计划仅一天就只占一天，缺一端只标已知日期。实际开工、逾期天数和改期情况跟随任务显示，均不把工期延长到今天。无计划但有实际开始日的任务可标开工点。
- 有即将开始、截止的任务或阶段目标时，默认显示包含下一次安排的最多 14 天，较远日期可在同一张图中查看全部排期。视野外的未完成任务保留名称、状态、日期和改期入口。没有后续安排时先回看未完成任务的原计划。剩余任务均无日期时先列待安排，可切回历史排期。历史交付按实际日期查阅。仅前端调整，下方历史方案与本节冲突时以本节为准。

## 2026-12-15 任务详情、操作记录与时间线

- 项目首个导航入口统一叫「任务」，点击进入项目任务列表。进入单项后，面包屑显示「任务详情」，标签表示所属栏目。保留原链接、返回位置、筛选和草稿保护。
- 操作记录只展开一层。创建记录直接展示名称和中文类型。按既有字段映射比较变更，兼容旧快照、写库参数别名和日期数组。未识别结构留在服务端日志，不展示原始 JSON。
- 甘特图把负责人单独列出，手机或无刻度时加字段名。重名才补充分组或「未分组」，其余任务在详情查看分组。取消独立月份栏，每个刻度写月日。此前按逾期和开工至今延长横轴的做法已废弃，替代方案见上节。
- 仅前端展示改动，未变更日期、统计、接口、权限、实体和数据库。以下历史方案与本节冲突时以本节为准。
- 原项目只读核对单项、列表和时间线。前端 lint、typecheck、build、独立复审与 45 个相关浏览器用例通过。

## 2026-12-14 时间线视觉与甘特图日期含义（导航、任务列和日期刻度以上方为准）

- 统一时间线保持单页。交付数、进度和最近安排同行，桌面「计划开始」「截止日」分列，窄屏逐行显示字段名。缩放和横移只影响视图。长时间线按可用空间分层显示月份和日期，业务今天独立标示。
- 每行突出一条工期。已开工时灰蓝细条表示计划，靛蓝条表示实际开工至业务今天，未开始只画计划。红色点线表示超过截止日仍未交付的区间，逾期天数紧跟在截止日下方。绿条和绿勾表示实际工期及交付，晚交仅作历史提示。取消跨越日期轴的悬浮说明，图例放在图下，时间条链接保留完整日期读屏文本。
- 项目时间线 #7 对有明确证据的未关闭任务提供 postponedFrom。最近一次有效截止日变动为推迟才显示橙色虚线、原截止日和推迟天数。忽略普通编辑，不从逾期或说明文字推断改期。无数据库变更，既有记录和通知正文保持原样。

## 2026-12-14 统一时间线内嵌甘特图（日期和图例以上方决定为准）

- 项目时间线默认显示甘特图。保留交付率与最近安排，一行对应一项任务或一个目标，任务名、模块名、日期分别进入任务、模块和改截止日操作。旧链接仍进入同页，不恢复视图切换。
- 计划条含起止日，单端计划只标明已知日期。蓝色表示实际开工至业务日，绿色表示实际工期和交付，紫色菱形表示项目目标。无日期时只列任务，已取消不绘制。不估算完成比例或推断缺失日期。
- 最近安排在上，延期、待安排及历史在后。全程自适应，放大后可横移，改期后回到全程。保留按实际交付日展开明细。前端沿用真实接口，权限、数据和交付率口径不变。
- 业务日不可用时仅标实际开始点，计划开始和实开文字可同时查看。独立复审、前端 lint、typecheck、build 与 117 项浏览器测试通过，真实项目只读核验。

## 2026-12-14 统一项目时间线（前一版，甘特图按上方最新决定）

- /projects/:id/timeline 打开即见交付率、任务状态数量和最近一天的安排，风险可进入对应的任务清单。移除视图切换、横向网格和第二套筛选。旧 view=chart 地址也展示同一页面，targets=open 仍可展开目标。
- 一项任务只有一行。未开始且今天或以后计划开工的项目任务或模块任务优先放在开始日，同行显示截止日。同一天起止用截止日。其余按截止日排，延期与待安排分列，目标按目标日展示。使用业务日期和现有项目权限。行内只改截止日，保存后定位任务。
- 交付记录按实际交付日倒序，展开可查原计划。缺失日期不补造，往期目标和已取消任务折叠保留。交付进度条只表示实际已交付比例。接口、数据库和权限不变。
- 无业务日期时只显示计划日期和服务端风险，恢复或跨日后刷新。重名任务保留独立模块入口。独立复审、前端 lint、typecheck、build 和 113 项浏览器测试通过，真实项目只读核验。

## 2026-12-14 排期图分开计划与实际交付（历史方案）

- 排期图按任务而非模块排列，未完成且有截止日才绘制工期条或截止标记。缺截止日的任务单独列出，可直接定截止日。无可绘制任务且无阶段目标时不显示空日历。时间线默认的按截止日视图不变。
- 实际交付按 actualEnd 分日，点击当日展开名称、原计划和负责人，缺实际日期不推断。查看原排期仅使用已交付任务自己的计划日。取消的任务保留折叠入口。权限、实体、接口及数据库不变。
- 同名任务在排期图中补全归属。改期会定位到新日期，超出筛选范围时恢复全部。前端 lint、typecheck、build 和 110 项浏览器测试通过，独立复审通过。实机只读验收，写操作使用模拟接口。

## 2026-12-14 按截止日跟进和统一资料

- 早期时间线的双视图已由上方统一项目时间线替代。报告 Bug 在清单和任务内办理。
- 资料统一从项目附件汇总读取。项目共享资料通过本页上传或维护，其他资料链接原来源。原“全部文件”和“项目级文档”页签已合并。
- 项目导航固定为任务清单、时间线、资料、每周进展、成员与设置（非管理者显示项目信息）。任务分组沿用模块模型，从清单按模块分组或项目设置进入。周报草稿与快照沿用原接口。
- 改期保存中锁定视图切换和筛选，旧周报缺少 progressNotes 时不显示进展数。前端 lint、typecheck、build 和 102 项浏览器测试通过，独立复审通过。真实项目只读查看，写操作在模拟接口验证。后端及数据库不变。

## 2026-12-14 任务详情直接跟进

- 进入详情直接写进展或改派、改截止日。标题旁一个主要动作，补记、纠正、编辑及取消归入更多操作。资料、Bug、历史任务按需打开，操作日志默认收起。原通知、看板和页签链接保持可用。进展与风险原因相同只显示一次。窄屏侧栏导航在 850px 收起。
- #78 允许同一次提交用正文填延期说明及受阻原因，状态与计划日期在锁内复核。#18 允许已分配有效负责人、未受阻且显式声明 NOT_STARTED 的任务直接按业务今天交付，保留未知开工日和要求快照。权限、项目关系、历史补记接口和数据库 V17 保留。
- 环境本地 5173 / 58080，启动使用仓库根目录 .env 和 data/files，已重新打包后端、核对健康并从运行中的 OpenAPI 重生成类型。
- Maven 143 项、前端 lint、typecheck、build 及 92 项 Playwright 通过。独立复审通过，Vite 仍有大包提示。当前不可用的负责人只显示姓名，需改派才能开工。旧看板筛选和重试发布时的草稿清理均有回归。真实项目只读验收桌面与窄屏，写入在测试环境验证。

## 2026-12-14 清单内跟进与排期

- 项目入口合并到任务清单，overview 保留别名。原工作项在日常入口称任务，底层仍是 node。按模块为可选视图，阶段目标、历史任务、Bug、权限和日期口径保留。摘要独立切换，浏览历史返回时恢复筛选。
- 支持标题回车、就地改人改期、时间线点条改截止日、清单与我的任务共享进展草稿及同步报阻、列表与当周进展摘要。原任务由 PM/ADMIN 通过 #84 一次补记交付，实际开工可未知。无数据库迁移。旧已发布周报按原快照展示。
- 后端 139 项测试通过，隔离实例运行 OpenAPI 并生成 schema.d.ts。前端 lint、typecheck、build 和 83 项 Playwright 通过，独立审核意见已修复并复审通过，保留现有 Vite 大包警告。浏览器用模拟接口，未连接实际业务库做端到端验收。

## 2026-11-09 灰色提示精简

- 用户要求减少无必要的灰色提示，已精简项目/工作/资料/模块/设置/通知等页头介绍、模块规则、标题生成/保存机制、常规已交付说明和重复文件用途说明。Markdown用法、历史日期归周与负载统计范围使用context-help原生details/summary默认收起，键盘可展开，移动入口44px。
- 只变文案/模板与帮助样式，不按颜色全局隐藏；负责人/日期/风险/计数、错误/重试、未保存/恢复草稿、上传状态、归档及关闭限制保留，权限/接口/数据库/业务逻辑不变。复用库和需求已同步。
- 分支feature/trim-helper-copy-20261109从最新develop建立。lint/typecheck/build通过；相关38项Playwright中37项首轮通过，1项因两个旧常驻提示断言失败，更新断言后完整该用例通过，后续调整原因/状态锁定验证保留。独立全新review上下文未发现阻止合并问题。
- 真实管理UI桌面/390窄屏核对资料/新建工作/记录/文档/负载；必填报错、未保存提醒仍出现，帮助默认收起且Enter/空格可展开。前端由原localhost:5173 Vite热更新，未重启后端或田小妖服务。无后端改动未跑Maven；未逐像素视觉验收，截图查看工具仍不支持。实施见docs/提示精简-2026-11-09.md。
- 已以功能提交37a7e64、no-ff合并1443f42集成并推送develop，独立复审通过，前端树一致，本地/远程功能分支已清理；main未发布。

## 2026-11-09 原项目进度同步与Claude体验复查

- 本轮仅业务记录与文档维护，无产品代码改造、合并或发布。先读取旧会话01a1a998-becc-72e3-921d-4ff2079508e4及田小妖最新交接，通过正常UI更新原项目7，显示名“田小妖（TXY）”、代号TXY保留。141 V1-2补录11月6日交付，实际开工未知留空；140新增雨天修复/改名/运行恢复记录；142–144仍未交付/未排期。刷新及只读数据库复核14条、11已交付、3未开始；79%仅计数。
- 原用户库proj_timeline当前已是Flyway V17（本轮只读核验，未执行升级）。这覆盖下方11月5日“用户库未升级”的历史状态。当前管理localhost:5173为IPv6/Vite26748，后端58080/8988健康UP；田小妖127.0.0.1:5173为IPv4/14140，8000/30088，ready为0004_memory_review，未停止。5174启动曾被自动审批拒绝，用户随后自行恢复实际5173服务。
- 真实Claude Code2.1.153两批只读评审成功，请求claude-sonnet-5[1M]，本机映射vercel/claude-opus-5-5，响应自报claude-opus-5-5；无写入工具、无模型切换。当前仍需修改：已交付待排期、已有事项补历史交付绕路、窄屏工作表324/820、审计无变化ID/JSON、文档版本平铺。概览与草稿等已有改善，目标区仍靠后但本项目无真实目标。见docs/proj-timeline-claude-ux-review-2026-11-09.md及docs/ux-review-evidence-2026-11-09/。
- 新进度与Claude核实报告均通过原项目资料页新建并刷新预览；原始Claude结果和DOM/尺寸证据保留本地。截图工具返回Unsupported Image，不声称逐像素视觉验收。未复跑产品mvn/lint/typecheck/build，11月6日田小妖662/111仅历史验收。后续产品改造等待用户选定范围。

## 2026-11-05 UX报告改造当前状态

已按报告实现并在隔离环境验收。产品代码由用户指定Claude Code路由编写，Codex设计、审查及运行验证。后端135项、前端70项回归及lint/typecheck/build通过；真实HTTP13组、MySQL并发2组、V16到V17保留升级和浏览器文档/目标/重开/批量流程通过。前后端独立复审均可合并。证据见docs/UX验收-2026-11-05/README.md。

- 基线4219bb5，功能分支feature/ux-review-20261105，按审核流程集成develop；最终提交信息见交付记录。
- 仅隔离库proj_timeline_ux_20261105_test已升级V17；用户库未升级，58080旧服务保持。测试58181/41732使用合成数据。
- 新口径覆盖旧规则：仅标题必填、可空计划/负责人、历史实际日期、受控纠错/移动、进行中要求有理由修订、已登记范围统计、草稿恢复、四主导航与计划页目标维护。模块仍无阶段日期，项目开始日必填，任务独立详情保留。
- V17产生空字段后不得只回退旧应用，需匹配数据库/文件备份或前向修复。不自动修正用户已有134–139等数据。
- 截图已保存但工具无法显示图像；视觉验收依据真实操作与DOM量测，不声称逐像素验证。

本文件记录当前已确认的产品决定、代码现状和开发上下文。每次需求改变后更新对应条目；实施过程和旧版本验证记录保留在 [PLAN.md](PLAN.md)，不要把历史记录当成当前契约。

## 项目定位

- 名称：项目时间线。面向约 10 人以内团队的自托管进度管理系统。
- 业务主线：项目 → 任务（可选分组）。工作项是最小功能交付单位，包含负责人、日期、功能说明、交付资料与关联 Bug。项目级工作项和项目阶段目标继续保留。现有 tasks 非 BUG 行作为历史任务保留，tasks.kind=BUG 继续承载独立问题记录，记录与附件的 id/归属不批量改写。
- `docs/需求文档与产品设计方案.md` 说明产品需求；`docs/接口设计.md` 说明 HTTP 路径、权限和统计口径；`docs/database.sql` 是新库 DDL 参考；实际应用升级由 `backend/src/main/resources/db/migration/` 中的 Flyway 脚本完成。
- `prototype/` 是早期视觉参考，界面实现以 `frontend/src/` 为准。
- 2026-10-27 已先交付改善文档与原型，随后用户明确授权按方案改动。已实施 [体验改善设计方案-v1](docs/体验改善设计方案-v1.md)：我的工作、项目概览、统一工作项与任务详情、独立日期行时间线、设置/周报流程；验收见 [记录](docs/体验改善验收/README.md)。静态图册仍是视觉参考，正式契约见需求和接口设计。

## 用户已经确认的关键决定

1. 项目开始日期必填，项目完成日期可以不填。项目完成日期未知时仍可创建和维护项目。
2. 阶段性目标直接属于**项目**，包含名称、可选说明和一个目标日期（可选的量化指标见第 9 条）；一个项目可以有多个目标。目标日期不得早于项目开始日期；项目完成日期存在时也不得晚于该日期。
3. 模块是**功能划分**，包含名称、可选描述和一位负责人。模块没有阶段开始/完成日期，也不承载项目阶段性目标。Flyway V2 曾临时加入模块日期，V3 已移除；不得依据 V2 恢复这一设计。
4. 分组负责人可在分组页查看任务，快速添加或用完整表单填写名称、说明、计划起止日期和负责人。分组行、任务详情和时间线同名任务的分组链接通向同一工作页。新建任务默认继承分组负责人，可改派给项目内有效且非 VIEWER 的成员。
5. “本周实际人天”按每日工时明细的 `work_date` 在自然周内汇总。更正未发布周的工时会改变实时周报；已发布周报保留发布时的 JSON 快照。
6. **2026-10-27 用户批准功能交付模型，覆盖旧任务完成率规则**：工作项负责人开始并确认交付，不要求创建子任务，不由旧任务/交付资料数量阻断交付；状态 DONE=已交付，兼容 progress=100，其他状态 progress=0，进行中不再估算50%。模块/项目按未取消工作项的已交付数 ÷ 总数计算完成率，界面优先显示已交付x/y。阶段目标量化进度仍独立。
7. **产品定位不做 OKR**（2026-10 明确）。团队按项目交付为主、项目结束后进入维护期，管理方式是排期抓进度，目前没有季度量化目标、评分与对齐流程，负责人也不熟悉 OKR。因此不引入 Objective/KeyResult、周期、评分、对齐等概念；`阶段性目标` 仍是“带日期的项目里程碑”，不升级为 O。重新评估的触发条件：真正按季度定 3–5 条量化目标且有人维护、目标达成度要跨部门比较或与绩效挂钩、超过 10 人需要逐层对齐——满足两条以上再讨论。
8. **交付资料**：复用node_deliverables与NODE附件、多文件关联和原权限。未开始自由维护；进行中新增/删除/改名/改派/排序须changeReason（删除reason查询参数），保留开工基线与完整前后快照；状态/备注/文件无需原因。已交付/取消仍仅改状态。要求与文件数不作为交付门槛、不换算进度。覆盖2026-10-31完全冻结决定。
9. **阶段性目标的量化指标是“可选附件式”扩展，不是 OKR**：`metricName / metricUnit / metricTarget / metricCurrent` 四列全空就是原来的日期型里程碑；填了才由 `ProgressRules.metricProgress` 派生 `progress`（当前值 ÷ 目标值，四舍五入，夹 0–100，超额按 100）。指标不参与项目/模块/工作项进度聚合，不进周报，没有周期、评分、对齐、信心指数。这样回答“季度目标达成多少”但不需要引入 OKR 的方法论。
10. **模块变更申请**（成员改别人模块的唯一通道）：只覆盖模块的**名称 / 描述 / 负责人**，没有模块编辑权限的项目成员（非 VIEWER）提交并可填申请说明，PM/ADMIN 审批。同一模块同时只允许一个待审批申请（`pending_module_id` 生成列 + 唯一键兜底）；通过时在**同一事务**内改模块并记录审批人/时间，驳回必须填原因；申请人可撤回自己待审批的申请。已有直接编辑权限的人（PM、该模块负责人）调用提交接口返回 409。审批结果与待审批各发一条站内通知（通知枚举扩到 7 类）。
11. **独立 Bug**：成员报告必须关联同项目工作项，未开始/进行中/已交付均可，已取消不可新报；默认执行人为功能负责人。不再自动寻找进行中的项目级 BUGFIX。已交付功能的 Bug 可继续修复、改派、记录和附件，保留功能交付状态与日期。Bug 复用 TODO/DOING/DONE（待修复/修复中/已解决），接口/storage 保留 tasks.kind=BUG；旧分流 Bug 的有效同项目 related_node_id 作为业务来源，否则回退 node_id。来源职务及执行人决定能力，不得跨项目追溯；归档与 VIEWER 只读。

12. **体验主线**：USER 登录默认“我的工作”，展示本人负责的功能工作项和本人待处理 Bug；ADMIN/VIEWER 默认项目总览。任务详情默认进展和安排，交付资料、问题按需打开，有旧任务时才显示历史任务入口。旧任务/看板/通知深链仍可读，默认不再新建通用子任务。阶段目标属于项目，在设置和时间线复用项目级表单。模块只作功能分组，清单默认平铺，按模块或模块列表可见空模块。
13. **当前风险与成员进度**：当前延期/受阻仅计未关闭功能；成员进度主要展示可读有效项目的已交付/未交付/进行中/逾期/所选周到期任务和未解决/逾期 Bug，数字与展开同范围。旧任务人天字段/API和已发布周报快照保留历史兼容，不用 Bug 或资料数换算功能进度。

14. **进展记录是命名的 Markdown 文件**（2026-10-28 用户指定）：Bug/历史任务修复区的记录编辑区支持 Markdown，保存时命名并生成一份 `.md` 记录（缺后缀自动补），一个任务可保存多份，按时间倒序展示。粘贴/拖入的图片与文件立即上传为**本任务附件**（分类 `TASK_RECORD`「进展记录附件」），正文只保存 `attachment:{id}`：图片用 Blob 内联预览，其他文件显示为可点击超链接（预览或下载），并同步出现在「附件」页签。**编辑区为单栏所见即所得**：直接显示渲染后的标题、列表、图片与文件名链接，输入时由 turndown 序列化回 Markdown，需要手写语法时可切「源码」；不再保留编辑/预览分栏。编辑区列出本次上传并可移除（同时软删除任务附件、去掉正文占位）；非文件拖放不拦截。**已保存记录可由作者本人或任务管理者再编辑标题与正文**（原地更新，记录最后编辑人/时间，不新增记录）；删除限作者本人或管理者。初始 Markdown 渲染固定 `html:false`，不允许原始 HTML；粘贴 HTML 经 DOMPurify 白名单清洗。正文上限 20000 字，记录名 ≤120 字且禁止路径字符。附件仍按任务权限校验，不改四层文件体系。
15. **最小单位任务详情使用独立页面**（2026-10-28 用户指定）：Bug 与历史任务不再用右侧抽屉，点击任务名称/查看详情直接进入 `/nodes/:nodeId/tasks/:taskId` 页面；工作项列表、看板、我的工作、成员进度统一用 `router.push` 进入。页面保留说明、进展记录、附件、状态操作、编辑 Bug、草稿与未保存离开提示；旧 `/nodes/:id?task=...` 深链自动重定向到新页面。

16. **进度对照计划** 仅统计未取消工作项，DONE 计 1，其余 0。待排期计分母但不计延期。结论按延期、受阻、待排期、暂无延期排序，全交付限定已登记范围。导航为任务、时间线、资料、每周进展和成员与设置（非管理者为项目信息）。分组可选，快速录入仅需标题，手动选择或清空负责人后切换分组保留选择。时间线提供单截止日标记，从「未分组」可查看已交付的项目级任务。

17. **工作项也有进展记录**（2026-10-30 用户要求“工作项也需要记录编辑功能，能产出文件”）：工作项详情新增「进展记录」页签，形态与第 14 条完全一致（命名 .md、单栏所见即所得、粘贴文件即上传、可再编辑/删除/下载）。表 `node_notes`（V15），接口 `GET/POST /nodes/{id}/notes`、`PUT/DELETE /node-notes/{id}`；粘贴文件为**工作项附件**（分类 `NODE_RECORD`），同时出现在「交付资料」文件列表。写入限工作项负责人/模块负责人/PM/ADMIN（同工作项级附件），改删限作者本人或上述管理者；已交付/取消的工作项仍可补记录，归档与 VIEWER 只读。前后端分别复用 `WorkService.noteTitle/noteContent` 与 `NoteRecords` 组件；草稿由页面 `useNoteDraft` 持有，重新加载失败时出错页仍显示草稿并保留离开提示。

## 当前实现定位

| 内容 | 当前位置 |
|---|---|
| 工作台读取与业务上下文 | `backend/src/main/java/com/projtimeline/workspace/`、`frontend/src/views/MyWorkView.vue` |
| 项目概览与共享上下文 | `frontend/src/views/ProjectOverviewView.vue`、`stores/project.ts`、`stores/app.ts`、`composables/useProjectContext.ts` |
| 当前功能交付契约与实施状态 | `docs/功能交付模型实施计划.md`（本轮用户授权覆盖旧默认任务流程） |
| 项目、成员、模块、阶段目标与时间线业务 | `backend/src/main/java/com/projtimeline/project/` |
| 工作项、任务、逐日工时、工作项交付物 | `backend/src/main/java/com/projtimeline/work/` |
| 进度派生与聚合口径 | `backend/src/main/java/com/projtimeline/common/ProgressRules.java`（工作项、模块/项目聚合、阶段性目标量化进度）、`project/ProjectService.java`（模块/项目聚合） |
| 项目权限 | `backend/src/main/java/com/projtimeline/security/PermissionService.java` |
| 项目设置与阶段目标编辑 | `frontend/src/views/ProjectSettingsView.vue` |
| 任务与分组 | `frontend/src/views/WorkItemsView.vue`、`ModuleDetailView.vue`、`frontend/src/components/TaskQuickAdd.vue` |
| 项目时间线、工作项详情 | `frontend/src/views/TimelineView.vue`、`NodeDetailView.vue` |
| 工作项进展记录 | 后端 `work/NodeNoteService.java`、`NodeNoteController.java`、Flyway V15；前端 `components/NoteRecords.vue`（任务与工作项共用）、`composables/useNoteDraft.ts`、`views/NodeDetailView.vue` |
| 进度对照计划 | `frontend/src/utils/progress.ts`、`components/ProgressSummary.vue`（概览、时间线、项目卡片） |
| 路由、会话、HTTP 客户端 | `frontend/src/router.ts`、`stores/auth.ts`、`api/client.ts` |
| 项目、模块、工作项与任务的文档附件 | `backend/src/main/java/com/projtimeline/file/`、`frontend/src/components/AttachmentPanel.vue`、`AttachmentPreview.vue`、`ProjectDocsView.vue`、`utils/attachment.ts` |
| 进展记录（命名 Markdown 文件，可再编辑） | 后端 `work/WorkService.java`（`taskNotes/addTaskNote/updateTaskNote`、`noteTitle`）、Flyway V13–V14；前端 `components/MarkdownEditor.vue`（单栏所见即所得）、`MarkdownView.vue`、`utils/markdown.ts`、`utils/editableMarkdown.ts`、`views/TaskDetailView.vue`、全局 `.markdown-body` 样式 |
| 任务详情页（Bug/历史任务） | `frontend/src/views/TaskDetailView.vue`、路由 `frontend/src/router.ts`、入口 `NodeDetailView.vue`/`MyWorkView.vue`/`WorkloadView.vue`；旧深链重定向在 `NodeDetailView.vue` |
| 模块变更申请 | 后端 `project/ChangeRequestService.java`（提交/列表/审批/撤回）与 `project/ChangeRequestController.java`；前端 `components/ChangeRequestDialog.vue`（模块页提交）、`views/ProjectSettingsView.vue`（审批列表） |
| 站内通知写入口 | `backend/src/main/java/com/projtimeline/notification/NotificationService.java`（读取与已读仍在 `report/ReportingService.java`） |
| 工作项交付物清单 | 口径 `backend/src/main/java/com/projtimeline/common/DeliverableRules.java`，读写 `work/WorkService.java`，多文件关联表 `node_deliverable_attachments`（Flyway V16）；前端 `frontend/src/components/DeliverablePanel.vue`（接入 `NodeDetailView.vue`，时间线计数在 `TimelineView.vue`） |
| 工作项类型、项目级工作项与缺陷提交 | 后端 `work/WorkService.java`（`createNode` 的 `moduleId` 可空、`reportBug` 路由）；前端 `components/WorkItemFormDialog.vue`、`BugReportDialog.vue`、`utils/workItem.ts`；时间线项目级泳道在 `TimelineView.vue`，模块视图项目级区块在 `ModulesView.vue` |

- 后端：Java 17、Spring Boot 3.5.16、MyBatis-Plus 3.5.17、Spring Security、Flyway、MySQL 8。
- 前端：Vue 3、TypeScript、Vite、Vue Router、Pinia、Element Plus、Axios；使用 npm 和 `package-lock.json`。文件预览额外依赖 `docx-preview` 与 `read-excel-file`（按需动态加载，不进入主包）；Markdown 渲染依赖 `markdown-it`（`html:false`，随任务详情页加载），单栏编辑区额外依赖 `turndown`/`turndown-plugin-gfm`（DOM→Markdown）与 `dompurify`（粘贴 HTML 清洗）。
- 当前代码Flyway版本V17，用户库仍V16。V1 建表，V2 将项目开始日期设为必填并过渡性增加模块日期，V3 建立 `project_stage_targets` 并移除模块日期，V4 建立 `attachments` 文档附件表，V5 只修正 `owner_type` 注释（V4 已应用到环境，不得再改写），V6 建立 `task_notes` 并让 `attachments.owner_type` 支持 TASK，V7 只把 `nodes.progress` 列注释改为「已弃用」（进度改为任务完成率派生，保留列与历史值，不删列），V8 给 `tasks` 增加 `situation`/`handling` 并为 `node_logs.action` 增加 `TASK_UPDATE`/`TASK_DELETE`，V9 建立 `node_deliverables` 并为 `node_logs.action` 增加 `DELIVERABLE_ADD`/`DELIVERABLE_UPDATE`/`DELIVERABLE_DELETE`，V10 给 `project_stage_targets` 增加四个可空指标列（`metric_name/metric_unit/metric_target/metric_current`），V11 建立 `module_change_requests` 并把 `notifications.type` 扩到 7 类，V12 让 `nodes.module_id` 可空、增加 `nodes.type`，给 `tasks` 增加 `kind` 和 `related_node_id`，V13 给 `task_notes` 增加 `title`（默认「进展记录.md」）并把 `content` 扩为 `MEDIUMTEXT` 存 Markdown，V14 给 `task_notes` 增加 `updated_by`/`updated_at` 支持再编辑，V15 建立 `node_notes`（工作项进展记录），V16 建立 `node_deliverable_attachments`（一条交付记录可关联多个工作项文件；先把 `node_deliverables.attachment_id` 的历史值回填成关联行，再把该列标注弃用、不删列）。已有迁移文件不能改写；V17允许计划/负责人为空并增加historical（补录或人工纠正）；后续从V18追加。
- 当前OpenAPI为83个/api操作；新增reopen、actual-dates、move；schema.d.ts已从运行中的58181新版服务生成。
- 认证为 8 小时 JWT，仅保存用户 ID；每次请求重新检查账号启用状态与角色。浏览器会话存于 `sessionStorage`。
- 日期判定使用注入的 `Clock`，默认业务时区 `Asia/Shanghai`。延期和临近到期由服务端实时计算。
- 演示数据只在显式执行 `docs/demo_seed.sql` 时导入；不属于 Flyway 正式迁移。根目录 `.env` 和本机数据库凭据不得写入文档或提交。

## 权限和数据边界

- 全局角色：`ADMIN`、`USER`、`VIEWER`。ADMIN 可管理全部项目；VIEWER 可全局读取业务数据，但不能写入业务数据；USER 只读取其加入的项目。
- 每个项目恰有一个有效 PM。PM 管项目、成员、模块、阶段目标和周报。模块负责人管理自己模块下的工作项和任务；工作项负责人管理自己的工作项和任务；任务执行人管理自己的任务状态和工时。项目级工作项由 PM/ADMIN 创建，负责人可为项目内任意有效成员，PM 兜底。实际授权必须由后端校验，前端按钮可见性只是提示。
- 归档项目保留可读历史；除恢复项目外，项目业务写操作被拒绝。改派目标必须是本项目有效且非 VIEWER 的成员。
- 文档与附件分四层：项目级由 PM 上传，模块级由模块负责人上传，工作项级由工作项负责人/模块负责人/PM 上传，任务级由执行人/工作项负责人/模块负责人/PM 上传；删除限上传者本人或对应层级负责人。下载统一按所属项目校验，VIEWER 可下载不可上传，归档项目只读。删除为软删除，磁盘文件保留以维持痕迹；删除模块时其模块文档一并软删除。项目文档页「全部文件」汇总四层文件并标明归属。
- 默认流程不再新建通用任务；现有非 BUG 任务、工时、说明、记录、附件保留历史入口。历史任务关闭父项后仍沿原限制不能改内容/状态。Bug 在来源功能已交付后仍可独立修改内容/状态；来源取消后内容/状态禁止修改，记录/附件沿原权限。
- 工作项与 Bug 快捷状态带 expectedStatus；服务端行锁校验，冲突返回409并刷新，文字草稿保留。Bug内容编辑不可悄悄改变关联功能或脱离Bug类型。
- 文档内容类型由服务端按扩展名推导，不采用客户端声明；仅 PDF 与图片内联展示，其余强制下载，并带 `X-Content-Type-Options: nosniff`。
- 在线预览在浏览器内完成，不新增服务端接口、不引入转换服务：PDF/图片用浏览器原生能力，txt/csv只读文本、md用html:false安全渲染，docx 用 docx-preview，xlsx 用 read-excel-file；`doc/xls/ppt` 等旧格式与压缩包只提供下载。
- 进展记录（`task_notes`）的 Markdown 渲染固定在浏览器完成，`markdown-it` 以 `html:false` 配置转义用户 HTML；单栏编辑区初始渲染同样走 `renderMarkdown`，输入时用 `turndown` 序列化回 Markdown，粘贴 HTML 只经 DOMPurify 白名单进入编辑区（允许段落、标题、列表、表格、代码、链接、图片等，禁止脚本/事件属性），不把 token 放进 URL。正文中的 `attachment:{id}` 只由前端解析成本任务附件的 Blob 或下载链接，服务端不解析、不执行 Markdown。记录的再编辑与删除限作者本人或任务管理者（工作项负责人/模块负责人/PM/ADMIN），归档项目与 VIEWER 只读；编辑为原地更新并记录最后编辑人/时间，不新增记录、不写 `node_logs`。
- 预览的安全边界：SVG 不提供预览（blob: 文档继承应用源，脚本可在新标签页执行）；docx 渲染必须保持 `renderAltChunks/renderChanges/renderComments: false`（altChunk 会把内嵌 HTML 渲染成同源 iframe），渲染后还要清洗超链接（只留 http(s)/mailto/锚点）。PDF 走浏览器内置阅读器（独立扩展源），未加 iframe `sandbox`，原因与待验证项见 PLAN。改动这两个库的选项前先看 PLAN 里的 PoC 记录；Markdown 渲染器同理不得开启原始 HTML。
- 模块变更申请是成员改别人模块的**唯一通道**：只覆盖名称/描述/负责人，PM/ADMIN 审批，通过后同一事务内生效；同一模块同时只有一个待审批；撤回仅申请人。审批时会重新校验负责人是项目内有效且非 VIEWER 的成员。
- 验收要求写入用requireNodeManager；进行中结构变化须原因，完整快照写node_logs；关闭仅status。附件限同工作项，旧软删除关联不阻止纯状态更新。相关写事务READ_COMMITTED+节点行锁+锁后复核，避免MySQL RR旧快照。
- 项目/模块交付完成率只计未取消工作项；DONE已交付计1，进行中不估算完成量。兼容百分比由ProgressRules派生，界面显示交付计数；工作项的资料/Bug/历史任务均不改变功能进度。周报按周一至周日归周，已发布快照不改。

## 验证与已知边界

- 2026-10-26 的体验走查问题现已按批准方案实施：修正工作项/模块的项目导航、增加我的工作与独立项目概览、按日期独立分行的时间线、按项目职务显示操作。历史问题证据保留在 [走查记录](docs/用户体验走查与简化建议.md)，不代表当前仍存在。

- 功能交付轮次验证：Maven 71 项测试通过；前端 lint/typecheck/build 通过；Playwright 当时 29 项通过；另在明确命名的本机隔离 MySQL 库执行真实 HTTP 与浏览器流程。详细命令、截图、边界见 [功能交付验收](docs/功能交付验收/README.md)。2026-10-28 模块入口恢复后前端 lint/typecheck/build、完整 Playwright 31 项通过（含 320px 窄屏）；用户原库只读确认仍有 12 条模块记录，5173 页面与 58080 健康接口均返回 200。
- 2026-10-28 Markdown 进展记录轮次验证：Maven 73 项测试通过；前端 lint/typecheck/build 通过；Playwright 37 项通过（含命名 .md、粘贴截图进正文与附件、编辑区实时预览图片与文件名链接、图片真实内联、粘贴附件可移除、预览态粘贴、已保存记录再编辑与编辑中关闭草稿提示、上传在途暂停编辑）；在本机隔离 MySQL 库执行 V1–V14 迁移并跑真实 HTTP（创建/编辑/读取进展记录、`updatedBy/updatedAt`、文件名与长度校验；assignee 非作者编辑 403、工作项负责人成功、VIEWER 403），验证后删除测试库并停止临时服务。随后重启 58080 后端（IntelliJ 进程已停止，改由 `mvn spring-boot:run` 后台运行），V14 已应用到本机 `proj_timeline`，健康接口 UP、OpenAPI 76 个操作并已重新生成 `schema.d.ts`；5173 页面 HTTP 200。再编辑功能经独立审核两轮（`bb3b91d`、`f3296e4`）均“可合并”、无 P1/P2，最终提交 `89fbd59` 以合并提交 `bfde145` 集成 develop 并推送，功能分支已删除。随后按用户反馈把编辑区改为左右分栏实时预览（图片内联、文件只显示文件名），以合并提交 `dbcc361` 集成 develop；前端 Vite 热更新，后端无改动。用户再反馈编辑区太小，任务抽屉加宽到 960px、编辑区源码:预览改为 3:2、最小高度 `min(360px,52vh)`、容器窄于 780px 自动堆叠，以合并提交 `b533c46` 集成 develop（前端热更新，无后端/迁移变更）。
- 2026-10-28 单栏编辑区轮次验证：按用户“不分编辑/预览”要求，把进展记录编辑器改为 contenteditable + turndown/DOMPurify 的单栏所见即所得，保留源码开关；前端 `lint`/`typecheck`/`build` 通过，Playwright **44 项**通过（含既有复杂 Markdown 在真实键入后的保真、超 20MB 图片占位保留、粘贴 HTML 消毒、工具栏加粗/标题、源码模式、行首快捷标题、上传暂停、移动端）；本轮无后端/接口/迁移变更，58080 后端与 5173 前端保持运行。独立审核 `86eea9d`“可合并”（无 P1/P2），清理尾项后提交 `0786df3` 以合并提交 `162a09f` 集成 develop 并推送，功能分支已删除。已知 turndown 会规范化列表缩进/表格列对齐/裸链接/任务列表转义等排版，要求逐字保留时用「源码」。
- 2026-10-28 任务详情页轮次验证：按用户要求把 Bug/历史任务从右侧抽屉改为独立页面 `/nodes/:nodeId/tasks/:taskId`；前端 `lint`/`typecheck`/`build` 通过，Playwright **45 项**通过（含直接打开/刷新任务 URL、从 Bug 列表点击进入、返回工作项、草稿与上传保护、旧 `?task=` 重定向、移动端无横向溢出）；本轮无后端/接口/迁移变更，58080/5173 保持运行。独立审核 `313c2f5`“可合并”、无 P1/P2，清理 P3 后提交 `c23cae5`，以合并提交 `24b71aa` 集成 develop 并推送，功能分支已删除。
- 2026-10-31 交付物多文件 + 模块工作项卡片轮次验证：Maven **83 项**通过（含新增 `DeliverableAttachmentTest` 6 项、`DeliverableRulesTest` 关联集合比较用例）；前端 `lint`/`typecheck`/`build` 通过；Playwright 单跑「交付资料」用例通过（mock 已改为 `attachments` 数组）。在本机隔离库 `proj_timeline_v16_verify` 重放 V1–V16 验证迁移：回填使有 `attachment_id` 的记录生成 1 条关联、无文件的不生成，旧列注释改为“已弃用”且历史值保留，唯一键拦住重复关联，验证后删库。修复独立审核的 2 条 P2（`attachmentIds` 小数曾被静默截断、弹窗上传中被关闭后仍写库）后，Maven **85 项**通过。用户确认后已重启本机 58080 后端，Flyway 应用 V16（`Successfully applied 1 migration ... now at version v16`），`/actuator/health` UP、5173 返回 200、库内新表已存在；`git push origin develop` 首次因网络中断失败，重试成功，origin/develop 已到 `7050b21`。
- 2026-10-31 交付要求三档锁轮次验证：Maven **96 项**通过（`DeliverableAttachmentTest` 17 项）；前端 `lint`/`typecheck`/`build` 通过；Playwright `task-flow.spec.mjs` **27 项**通过。独立审核「可合并、无 P1」，3 条 P2 + 7 条 P3 全部处置。已提交 `4a96cad` 以合并提交 `81ca12d` 集成 develop 并推送；本机 58080 已重启（`Schema proj_timeline is up to date. No migration necessary`，健康接口 UP）。本轮零迁移、零表结构变更。
- PLAN.md旧数字为历史快照。当前83个API，V17不新增表；用户库升级状态须实时核对。
- 已知限制：工作项页重新加载时若项目上下文刷新失败（两次请求之间失去项目权限），App 外壳会直接替换页面，未保存的工作项记录草稿不经提示丢失；触发窗口很窄，暂不处理。
- 当前工作站此前未运行 Docker Compose 的真实构建；部署仍需在具备 Docker 的目标环境验证。
- 文件存储当前用本地磁盘（`app.storage.root` 默认 `./data/files`，容器内 `/app/data/files` 挂 `file-data` 卷）。未接入 MinIO/对象存储：存储层已抽成 `FileStorage` 接口，切换时只加实现并改配置。单文件上限 50MB，Nginx 侧 `client_max_body_size 60m`，后端 `spring.servlet.multipart` 与 `app.storage.max-file-bytes` 同步。
- Git 远程：`https://github.com/txy1785/proj-timeline.git`。分支模型：`main` 版本上线、`develop` 开发主线、`feature/<描述>` 功能分支从 `develop` 拉出；功能代码必须经独立审核（干净会话/子代理）后合并 `develop`，发布从 `develop` 合并 `main` 并打 tag。GitHub 默认分支为 `main`，远程仅保留 `main` 与 `develop`（旧 `master` 已删除）。提交前先 `git status` 核对未被 .gitignore 遗漏的文件。
- 曾在本机启动 Vite 5173 与后端供用户试用（后端默认端口 8080，用户本机 `.env` 设 `SERVER_PORT=58080`，当前实际监听 58080）；进程是否仍运行应实时检查，不能依据本文假定。2026-10-28 后端已改为 `mvn spring-boot:run` 后台进程，`UPLOAD_ROOT` 显式指向仓库根 `data/files` 以与历史文件一致；本轮重启后浏览器会话（sessionStorage）仍在，但如遇登录页属会话过期正常现象。
- 2026-10-27 起本地试用服务需支持局域网访问：`frontend/vite.config.ts` 固定 `server.host: true`（监听 0.0.0.0、`strictPort`），局域网客户端访问 `http://<本机IP>:5173` 即可，`/api`、`/actuator` 仍由 Vite 服务端代理到后端 58080，客户端无需直连后端端口；不要再以 `--host 127.0.0.1` 启动开发服务。后端 58080 已监听全网卡（Java 双栈），Windows 防火墙对 node.exe（Private 网络）有入站放行；换机器或换网段时若仍拒绝访问，先查网络配置文件与防火墙入站规则，而不是改应用代码。
