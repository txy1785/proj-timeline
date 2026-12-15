# 项目时间线 v1 实施记录

## 2026-12-15 让个人工作进度一眼能看懂

用户在个人进度页看到逾期未开始的任务被称为「接下来」，还要跨列寻找逾期项。验收以打开页面就能读出谁、还剩几项、其中几项逾期为准。六项未交付可在一张表中看到，不混入历史交付，逾期、状态、日期与项目在同一行。已交付和 Bug 各有直接入口。

开始时 5173 与 58080 服务正常，基于 develop 7929331 创建 feature/member-progress-focus。原成员进度和工作台 13 项 Playwright 全部通过。沿用已有的 #28、#74、#75 和服务端排序，只改前端。个人跟进不写数据，不变更项目权限、数据库和会话。回退可整体还原本次前端变更。

| 编号 | 负责人、依赖和输入 | 涉及范围 | 完成与验证 |
| --- | --- | --- | --- |
| C1 | Codex，用户截图与 #28 | WorkloadView、MemberPicker、DeliveryMeter | 姓名出现一次，明确剩余、逾期子集和交付分母，处理无任务和全部完成 |
| C2 | Codex，依赖 C1 和 #74 | MemberTaskList、进度页及测试数据 | 合成一个按风险优先的列表，按状态与逾期筛选，已交付按实际日期。保留历史链接、翻页、跨人隔离、错误重试与原任务入口。运行 member-progress、workspace 专项用例 |
| C3 | Codex，依赖 C1、C2 | Playwright、产品契约、复用库与项目记忆 | 用截图所示的任务分布、手机、跨年、日期缺失、权限和晚响应复验。运行 npm --prefix frontend run lint、typecheck、build、test:e2e。真实页面只读核验 |
| C4 | 全新只读审核会话，依赖 C3 的暂存版本 | git diff --cached，禁止写入 | 对照契约、权限、统计、复用与测试检查差异。Codex 复验并按项目规则集成 |

### 实施与核验

- C1、C2 已完成。个人页标题标明成员，交付率旁说明还剩几项、其中逾期几项。默认只请求当前列表，未交付任务同表显示项目、状态和截止日，可组合筛选。已交付按实际交付日查看。图片和文件摘要改为纯文字提示，原记录与附件保持不变。
- C3 已完成。用合成数据重现 17 项任务、11 项已交付、3 项逾期和 3 项未设截止日的分布。前端 lint、typecheck、build 通过，保留原有 Vite 大包提示。首轮 158 项 Playwright 通过，补充回归后最终 161 项全部通过。Maven 147 项通过，无跳过。
- 本机 5173、58080 只读核验了真实数据、姓名搜索、键盘筛选、换人、交付翻页与刷新。从 320 至 1704 像素抽查布局。手机控件高度 44 像素，未发现横向滚动。未改业务数据、服务配置、数据库或接口。
- C4 已完成。独立初审发现翻页未固定交付范围、汇总更新滞后及手机触控范围偏小。另补充成员可见范围变化后关闭旧弹窗的检查。4 项在修复前复现，修复后通过。新分页固定范围，列表与汇总统计不符时仅重读汇总。暂存树 `b01ab6b5` 独立复审通过，复审后只补本实施记录。

## 2026-12-15 项目内与跨项目的成员进度

目标是从项目任务或成员列表直接查看某个人的进度。选择负责人后，交付比例和任务范围都限定到这个人的全部未取消任务，切换状态保留人选。跨项目从成员姓名进入，分别查看进行中、未开始的安排和最近实际交付，能追到原任务的最新记录。已有的周到期、逾期和 Bug 明细仍可查看。个人归属按任务负责人，进展记录保留实际作者。管理者与普通账号都遵守原项目读取权限。

开始时 5173 可用、58080 健康 UP，从最新 develop 90d706d 建立 feature/member-progress。已运行 FeatureWorkspaceTest 原 7 项和 workspace.spec.mjs 原负载展开用例，均通过。

| 顺序 | 目标与负责人 | 输入及依赖 | 文件范围 | 验收和验证 |
| --- | --- | --- | --- | --- |
| T1 | 主代理核实交付数和日期顺序 | #28、#74、已有权限、Clock、业务日 | ReportingService、WorkspaceService、后端测试、接口文档、类型 | 有效项目按人计数，取消和归档不混入，按实际交付日及下一计划日期在分页前排序。FeatureWorkspaceTest、Maven 全量 |
| T2 | 主代理完成项目内选人 | T1 口径、现有筛选历史和分组 | WorkItemsView、ProjectOverviewView、ProjectSettingsView、成员选择与进度组件、前端测试 | 项目成员能直达，切换人员和状态、清空、空任务及回退正确。Playwright 成员进度和任务清单 |
| T3 | 主代理整合跨项目入口和明细 | T1、T2、既有 #75 | App、WorkloadView、成员进度组件、配套测试 | 点姓名可见进展、交付及安排，明细按人分页，不混入无权项目。保留数字展开、窄屏入口和只读权限。Playwright 成员进度、workspace |
| T4 | 主代理验证、独立审查、集成 | T1 至 T3 完成 | 文档、复用库、项目记忆、测试，审核只读 | 前端 lint、typecheck、build、全量 Playwright，本机浏览器、OpenAPI、独立审核、git diff --cached --check。审核通过后按仓库约定集成 |

无数据库或写入规则变动。重启前保留原运行配置及可回退构建。回滚按前后端一起恢复，旧统计字段和原链接保留。

实施与验收结果

- T1 以现有节点和 Bug 为准。#28 对每位当前负责人返回 deliveryDoneCount，未交付、周到期、逾期与 #74 的同人筛选一致。#74 在 SQL 分页前按实际交付日或下一计划日期排序。FeatureWorkspaceTest 9 项、Maven 全量 147 项通过。保留了原构建，核验本项目进程后重新打包并启动。58080 和 5173 代理的健康检查均为 UP。从运行中的 OpenAPI 重新生成 schema.d.ts，#28 的动态对象结构未使生成文件变化，手写类型同步增加字段。
- T2 直接在项目任务标题旁选人，成员表提供同一入口。搜索和分组只筛任务，个人摘要仍使用该人全量任务。T3 将工作空间入口调整为「成员进度」，姓名可搜索，个人三列分别翻页，点击项目、任务、最新记录和逾期等数字可看明细。周筛选只影响到期列。名单无任务者保留一行，窄侧栏保留文字，手机上三列纵向排列。
- T4 首轮独立审查发现进入个人页时有沿用旧名单统计的风险。改为先刷新可见范围和汇总，再加载个人明细。同步修复从未分配链接选人丢失关键词、编号标签与原名碰撞。新增切人慢响应、成员移出范围及同名回归。复审 8ee67960 通过，未发现剩余阻断。检查接口文档、复用登记和暂存差异，用户已有的无关文件未纳入。
- 本机浏览器用已登录账号只读核对了成员行、项目交付比例、跨项目姓名搜索、两人切换、两列独立翻页、逾期与 Bug 明细、任务返回，以及最近交付回到同人已交付列表。未改真实项目数据。其他角色、权限变化、请求乱序和写入交互使用隔离数据验证。前端 lint、typecheck、build 均通过，保留 Vite 既有大包提示。最终 Playwright 全量 152 项全部通过，含成员进度和工作台专项 13 项。

## 2026-12-15 把模块简化为任务页的可选分组

目标是打开项目直接记任务，需要分类时在清单查看分组、负责人和交付进度。保留原模块 ID、成员权限、变更申请、资料和所有历史链接。分组不产生新计划日期，不改变项目交付分母。开始时 5173、58080 正常，从最新 develop d63f544 创建 feature/optional-task-groups。回滚可整体还原合并，业务库无需迁移。

| 顺序 | 目标与负责方 | 输入/依赖 | 可变更范围 | 验收与命令 |
| --- | --- | --- | --- | --- |
| T1 | 主代理合并分组入口 | 模块契约、原 tasks 与 modules 路径 | router、App、WorkItemsView、ProjectOverviewView、ModulesView、分组表单和相关测试 | 任务页直接分组，旧链接、空组、筛选及分组进度可用。Playwright modules、progress |
| T2 | 主代理简化组内跟进 | T1、TaskPlan、TaskActions 和共享上下文 | ModuleDetailView、任务快捷录入、资料入口、权限相关展示 | 普通任务只填标题，组内自动归组。变更申请和只读边界保留。Playwright modules、simplify、ux-batch-safety |
| T3 | 主代理统一表述、验证并登记 | T1、T2 | 表单、详情、资料、设置、时间线、回归测试、需求文档、复用库、项目记忆 | 前端 lint、typecheck、build、浏览器回归和本地只读核对 |
| T4 | 独立审核，主代理集成 | T3 暂存差异、测试结果 | 只读审查，主代理按问题修复 | git diff --cached --check，审核通过后按仓库规则合并并核实远端 |

实施与核验

- T1 已完成。独立目录合入任务页，旧列表重定向保留查询条件，单组仍走原地址。修正装饰箭头进入链接名称的问题后，分组入口、筛选和进度首批 8 项通过。旧链接、新建后刷新、320px 布局均已覆盖。
- T2 已完成。统一快捷录入、失败处理和离开保护，组内复用任务改派、改期、进展与交付。空组可直接创建任务，已全部结束的组自动展开历史。首次连录测试发现从「全部」筛到「未分组」时输入框可能仍选旧组，已修正并复测。切换账号测试依赖开发版 Vue，使用仓库的 Vite 开发配置执行通过。
- T3 已完成界面与契约登记。旧分组通知跳转到申请列表，资料与审批只翻译固定系统称谓。浏览器只读走查本机田小妖项目，5 组共 14 项，已交付 11 项。原 /projects/7/modules/15 进入工程与运行保障，可见未交付、已交付各 1 项，点击返回可看整组进度。所有写入测试使用 Playwright 拦截接口。首轮 133 项中 132 项通过，1 项仍断言旧地址，已改为校验保留分组参数及选中状态，并增加首组、权限与移回未分组的测试。
- T4 独立初审在 136 项回归通过后发现两处问题。刷新时若分组失效，保留已输入的标题，停止提交并提示重选。用户失去全部可写分组时仍可复制标题。从「未分组」后退时按原历史项恢复筛选、搜索和折叠，切换到新范围时不带入旧快照。另外给同名组及与系统选项重名的组加显示编号，编辑保留原名，组内发布进展结果未知时保留草稿并提示核对。新增 6 项定向测试通过，独立复审通过。
- 复核命令为 `npm --prefix frontend run lint`、`npm --prefix frontend run typecheck`、`npm --prefix frontend run build` 和 `npm --prefix frontend run test:e2e -- --workers=1 --reporter=line --timeout=60000 --trace=off`。未改后端、数据库、接口和 OpenAPI。
- 最终验证通过。前端 lint、typecheck、build 成功，构建继续提示主包大于 500 kB。Playwright 全量 142 项通过，`git diff --cached --check` 通过。本地 5173 返回 200，健康检查 UP。本次仅改前端和配套文档，未跑后端测试。

## 2026-12-15 甘特图聚焦项目进度和下一步

从已同步的 develop 21b48e1 建立 feature/upcoming-gantt。已确认 5173 与 58080 正常。保持业务日期、交付比例、风险、角色与改期接口不变。仅调整前端，回退时可整体还原本次合并，无数据迁移。

| 任务 | 依赖与输入 | 范围与交付 | 验证 |
| --- | --- | --- | --- |
| T1 计划与近期安排 | 用户的一日计划逾期 53 天实例、时间线契约和复用库 | gantt.ts、TimelineGantt、TimelineView、project-spaces 用例 | 检查起止日、实际开工、逾期天数、近期和无排期场景 |
| T2 回归与记录 | T1 | 前端检查、浏览器、项目记忆、需求文档和复用库 | 检查桌面、手机、历史、角色和改期 |
| T3 独立审核与集成 | T2 | 独立只读审核变更，修复后复审，按仓库流程集成 | 核对审核结论、提交与远端分支 |

- 取消延长横轴的逾期线和开工至今的工期条，风险与改期保留文字。只读核对本机项目，10 月 23 日的两项计划各占一天，12 月 15 日仍显示逾期 53 天和 0/2 已交付。
- 近期窗口最多 14 天，范围外任务保留跟进入口。回归发现旧交付会把无日期任务挤出首屏，现优先展示待安排，仍可展开历史排期。独立审核指出跨年同日汇总在手机可能被截断以及 F6 保留旧规则，已修正并增加 320px 用例。
- 独立复审通过。前端 lint、typecheck、build 通过，构建仍提示主包体积较大。以本地构建预览串行运行 project-spaces、progress、delivery-presentation 和 simplify，57 个 Playwright 用例全部通过。原项目只读核对，未来安排和改期使用测试数据。未涉及后端或数据库，未运行 Maven 测试。

## 2026-12-15 任务详情和时间线的四处标注

从 develop 14f685f 更新后建立 feature/task-context。5173 和 58080 已启动，健康检查通过。使用 #7、#15 的数据，仅调整前端展示，保留草稿、权限、日志原文和业务日期。

|顺序|目标与负责人|输入和文件|依赖|验收与验证|
|---|---|---|---|---|
|1|主会话，辨明单项与项目，读懂操作记录|App.vue、NodeDetailView.vue、utils/nodeLog.ts、工作项和导航测试|现有项目上下文及 WorkService 日志|打开 /nodes/125 后直接读懂创建详情，没有原始数据。点击任务回到列表，草稿保护仍生效|
|2|主会话，精简任务行与跨月刻度|TimelineGantt.vue、utils/gantt.ts、project-spaces.spec.mjs|现有甘特图与任务重名标记|/projects/6/timeline 按月日直接读出时间，保留业务今天、缩放、重名区分和改期|
|3|主会话，文档和核验|复用库、需求、记忆、本记录、前端测试|1、2|前端 lint、typecheck、build、Playwright，核对标注页面和移动布局|
|4|独立只读审查，主会话集成|上述文件的 git diff|1、2、3|按仓库清单复审，通过后合并。回滚只需回退前端变更|

- 在用户标注的 1097 × 883 窗口实测。从时间线打开「多轮面试」，操作记录只展开一次就显示任务名和「功能开发」。点「任务」看到两个项目任务，再回时间线确认 10/23 至 12/15 跨月，12/07 与今天同时可见。实际项目仅做读取，改期等写入使用模拟接口。
- 开发服务器冷启动时存在等待页面超时。第一次前端 lint、typecheck、build 通过后，使用独立 41731 端口预览构建产物，沿用 Playwright 原有用例和模拟接口，延长等待时间。项目空间、模块及工作项记录共 44 项通过，覆盖窄屏、重名、只读、归档、日期与草稿。
- 独立初审发现同名改派可能漏显，且仅改交付状态时无法识别交付物。现按标识区分同名成员或模块，有对象名时补到更新标题。旧任务状态仅有状态的记录保留原有信息，不猜测对象名。新增回归，独立复审通过。
- 修正临时预览配置的 URL 导入后，最新代码通过 npm --prefix frontend run lint、typecheck、build，Vite 仍提示主包大于 500 kB。最新构建上复测创建、历史日志、同名改派和离开保护 4 项，两轮共覆盖 45 个不同用例。临时配置已移除，没有改动正式测试的等待配置。未改后端或数据库，未运行 Maven 和无关前端用例。

## 2026-12-14 时间线视觉重排

基线 develop 73efa76，feature/timeline-design。前端 5173 和后端 58080 已运行。参考 [Linear 时间线](https://linear.app/docs/timeline) 的日期层次、[Asana 甘特图](https://help.asana.com/s/article/gantt-view) 的任务与日期分列和 [TeamGantt](https://support.teamgantt.com/article/48-baselines/) 的计划基线后，以「面试预约系统」两条同日到期的任务为验收场景。仅调整前端，保留 #7、权限、日历和进度口径。

|顺序|负责人和范围|依赖|验收|
|---|---|---|---|
|1|主会话，进度摘要、甘特图与图例|已有任务数据和日期轴|减少重复文字，弱化逾期区间，区分开工和未开工，移除覆盖刻度的长提示|
|2|主会话，桌面和窄屏验证、复用库及产品文档|1|真实项目只读对照，验证改期、缩放、读屏、跨月日期和布局，运行前端检查与测试|
|3|独立只读复审，主会话集成|2|核对 AGENTS 六项，修复复审后合并。纯展示变更可回退前端|

- 进度摘要并排展示，计划开始、截止日分列。首屏突出实际工期，计划细条和逾期点线做对照，图例移至图下。移除横跨表头的提示，悬停和聚焦仅高亮行，保留时间条链接的完整无障碍名称。
- 验证时发现窄屏相邻刻度与今天可能挤在一起、分隔符进入链接无障碍名称，均已纠正。独立初审发现移动触控高度偏小，修正并加入有日期、缩放后和待安排三种状态的回归测试，复审通过。使用三个本地项目只读验证，截图所示项目在 320–1920 像素共 13 档宽度下默认视图无横向溢出或刻度相撞。
- 前端 lint、typecheck、build 和 122 项 Playwright 测试通过。Vite 保留原有主包大于 500 kB 提示。未改后端、接口或数据库，不涉及迁移。

## 2026-12-14 甘特图自解释与逾期、改期区分

基线 develop 0c7a3ef，feature/gantt-clarity。前端 5173 和后端 58080 健康。截图中两个任务的当前截止日同为 10 月 23 日，均逾期未交，其中一个实际已开工。计划、已过时间、超期和改截止日须分别表达。

|顺序|负责人、输入与范围|依赖|验收与验证|
|---|---|---|---|
|1|主会话，项目时间线 #7 和改期日志|现有 node_logs、项目读取权限、业务日期|只返回有证据的上一个截止日，正常改名、换人、清空和初次排期不产生推迟提示，无迁移|
|2|主会话，甘特图、逾期文案、契约和复用登记|1|无需猜颜色和符号，明确开始与截止，未交的逾期、推迟截止及晚交不混用。前后端测试、构建、运行中的 OpenAPI、真实项目只读检查|
|3|独立子代理只读审查，主会话集成|1–2|按 AGENTS 六项复核，修复复审后合并。可回滚前后端，旧接口缺少可选字段时不展示推迟信息|

- 已完成。项目 #7 使用 MySQL 8 的 JSON_EXTRACT 和 ROW_NUMBER 取各未关闭任务最近一次截止日变化。用 H2 覆盖首次排期、改名、改早、清空后重设、逾期及关闭场景。实际 MySQL 8.0.42 只读事务返回 10 月 27 日推至 28 日的记录。无需迁移。按当前接口从本地服务重生成 OpenAPI 类型无差异，NodeItem 补可选字段。
- 图例匹配可见图形。已过截止日仍未交付统一称逾期，截止日推迟、晚交各自独立。计划与实际分层，原有符号换成文字操作。真实项目只读验证 320 至 1920 像素、同日截止、待安排、交付、推迟后逾期和缩放恢复。改期写入仅在隔离测试中执行。
- 首轮独立审核指出整体改期时浅蓝计划条被遮挡、全量日志查询开销偏大。修复为计划上方单独的橙色虚线，补三种宽度下的几何断言，改期查询每项最多返回一对日期。复审通过。Maven 145 项、前端 lint、typecheck、build、Playwright 120 项通过。Vite 仍提示已有主包超过 500 kB。

## 2026-12-14 统一时间线内嵌甘特图

基线 develop c228a2c，feature/timeline-gantt。本地前端 5173 和后端 58080 健康。保留首屏交付率和最近安排，在同一页用共享日期轴展示甘特图，不恢复两套页面。复用 #7、#16、#17 与业务日，前端热更新，无数据迁移。

|顺序|负责人、输入与范围|依赖|验收与验证|
|---|---|---|---|
|1|主会话，TimelineView、任务改期和甘特图|F6、项目任务与目标、实际日期|计划与实际分开、日期不补造，工作安排与已交付一眼可读，同一任务无需两处维护|
|2|主会话，文档和前端测试|1|lint、typecheck、build、Playwright，验证跨年、长短计划、同日、缩放、手机和权限，真实项目只读检查|
|3|独立子代理只读审查，主会话集成|1–2|按 AGENTS 六项复核，修复复审后集成。回滚前端即可|

- 在进度摘要下直接显示甘特图，保留原先按下一件事排列的顺序，移除与图形重复的逐日清单。计划、开工至今、已交付和项目目标共用日期轴。日期单端缺失时只标已知日期。复用 TaskPlan 改截止日，详情仍可调整起止日。
- 使用本机项目 7、6、3 只读查看，覆盖实际开工未定截止日、同日延期、原计划与实际交付不一致。项目 7 在 320–1920 像素的九种宽度下默认无水平溢出，放大、平移和全程复位正常。使用模拟接口验证未来排期、改期与业务日期缺失。
- 第一轮 116 项浏览器测试通过。独立审查指出只有计划开始日时，手机端可能看不到该日期，且业务日未知时实开点的颜色含义不清。已保留计划开始文字，用蓝色标注进行中的实际开工点，并补充手机回归。独立复审通过。
- 最终 lint、typecheck、build、117 项 Playwright 和 git diff --check 通过。Vite 仍提示既有主包大于 500 kB。没有后端或数据库变更，未运行 Maven。

## 2026-12-14 合并时间线，打开即见进度和下一步

基线 develop ba4058e，feature/unified-timeline。5173 与 58080 健康，前端热更新。范围限时间线展示与操作，不改接口、数据和权限。

|顺序|负责人、输入与范围|依赖|验收与验证|
|---|---|---|---|
|1|主会话，TimelineView 和既有排期、交付展示|#7、#16、#17、项目业务日期、F6|一个入口，首屏见整体进度和最近安排，任务不重复，阶段目标、原地改期、原计划和实际交付仍可查|
|2|主会话，文档与前端验证|1|lint、typecheck、build、Playwright，覆盖真实数据形态、日期、历史、权限、手机和旧链接。本机真实项目只读核验|
|3|独立子代理只读审查，主会话集成|1–2|按 AGENTS 六项复核，必要时修正和复审。无迁移，回滚前端即可|

- 删除双视图切换、排期网格和重复筛选，旧链接自动进入统一时间线。上方只按已交付计算比例。任务依下一件要办的事显示一次，往期计划在实际交付记录中核对。定截止日和改截止日使用原单字段接口，保留权限限制。
- 首轮 111 项通过后，独立审查指出业务日期失效或跨日时的信息冲突，以及重名任务的模块入口丢失。已补上日期降级、跨日刷新和独立模块链接。日期读取失败恢复、跨日刷新、同名任务改期与跳转三项专项回归和独立复审通过。
- 本机只读检查项目 7、6、3，核实无未来日期、同日延期和多日延期。项目 7 在 320、390、768、860、1024、1366 像素宽度下无水平溢出，旧链接下已交付 11/14、进度 79%，三个待排任务可跳转到对应清单。未来日期与实际写入使用模拟数据。
- 最终前端 lint、typecheck、build、Playwright 全部 113 项和 git diff --check 通过。构建仍有现有的大分块提示。无后端改动或迁移，未运行 Maven。

## 2026-12-14 排期图分清待排、计划与实际交付

基线 develop 3e8a350，feature/focus-schedule-chart。前端 5173 和后端 58080 健康，使用前端热更新。截图项目 14 项中 3 项没截止日、11 项已交付，只有 6 项已交付任务有截止日。以真实排期为准，不生成虚构日期。

|顺序|负责人、输入与范围|依赖|验收与验证|
|---|---|---|---|
|1|主会话，ScheduleChart、TimelineView 与既有排期工具|#7、#17、业务日期与项目权限|排期图只画有排期的任务。待排任务可原地安排，历史实际交付可按日展开、可查原排期|
|2|主会话，前端回归与文档|1|测试真实数据形态、原计划和实绩区分、空状态、改期、权限、窄屏。npm --prefix frontend run lint、typecheck、build、test:e2e，实际项目只读检查|
|3|独立审核子代理，只读差异|1–2|按 AGENTS 六项审查，修复复审后集成。无数据库迁移，前端可单独回退|

- 已将当前排期、待排任务和交付历史分开。主图仅呈现可用的当前计划与项目目标，删除逐模块统计横条和重复的截止日期输入框。历史按实际日期汇总，可展开详情或单独查看有原截止日的计划条。
- 独立审查发现窄屏同月改期后看不到截止标记、同名任务难以辨认。已修复并增加回归，同步 F6 与复用库，独立复审通过。
- npm --prefix frontend run lint、typecheck、build 通过，仍有既有的 Vite 大包提示。npm --prefix frontend run test:e2e -- --workers=3 --reporter=line 最终 110 项通过。实际项目只读核对三项待排、三日的 1/8/2 项交付、展开 8 项明细、查看 6 项原计划。检查桌面、390px 与 320px 窄屏，写操作使用模拟接口。未改后端和数据库，未运行 Maven。仅集成 develop。

## 2026-12-14 按截止日跟进、统一资料与项目导航

基线 develop 8e35ebd，分支 feature/clear-project-navigation。改动前本机 5173 代理到 58080 健康检查 UP。沿用时间线、附件汇总及成员权限接口，前端热更新。

|顺序|负责人、输入与范围|依赖|验收与验证|
|---|---|---|---|
|1|主会话，截图及当前项目外壳 App、清单、模块、周报、设置|现有项目路由|移除含糊菜单，分组回到任务，进展和成员一跳可达，手机可见|
|2|主会话，附件契约、ProjectDocsView、AttachmentPanel|1|资料按来源检索，上传、编辑、预览及删除不换页，保留权限及旧版本|
|3|主会话，业务日期与项目上下文、TimelineView、TaskPlan|1|日期归组、图上改期、阶段目标、不同屏宽和延期可读性|
|4|主会话，tests、需求、复用库、记忆|1–3|npm --prefix frontend run lint、typecheck、build、test:e2e，实机只读浏览|
|5|独立审核子代理，只读审查本轮差异|1–4|按 AGENTS 审查六项，修复复审后集成。回退仅需还原前端，无迁移|

- 已实现按截止日归组和一键切换排期图。日期条自动适应宽度，单日刻度补星期，无目标时收起空行。统一资料列表、来源跳转和项目共享上传入口。分组放在任务清单和设置，每周进展只展开有内容的分区。
- 独立审核指出改期保存时切换视图导致刷新丢失、旧已发布周报将未统计误报为零、两处旧入口说明。已修复、补充切换与历史快照回归，复审通过。
- lint、typecheck、build 全部通过，保留 Vite 现有大包提示。Playwright 使用模拟接口，最终 102 项全部通过。另核对模拟资料的链接保存、编辑加载。真实本机只读检查面试预约系统的时间线、排期图、资料、每周进展、设置与任务分组。桌面、手机视口均核对过排期与日期弹窗。
- 仅改前端与说明，没有后端或数据库改动，未运行 Maven，未在现有项目执行写入。集成 develop，不发布 main。

## 2026-12-14 任务详情减法

目标是在截图中的未开始、延期、无进展场景下，打开即可写一句进展、改派和改期，短任务一次确认交付。基线 develop 769bf2b，分支 feature/simplify-task-detail。启动前已确认本机前端 5173、后端 58080 与健康检查。前端用热更新，后端验证通过后重启当前项目实例，不改既有库表。

|阶段|负责人及范围|前置|验收|
|---|---|---|---|
|1|主会话，服务端与接口文档|既有权限、业务日、记录与交付快照|同事务用进展说明延期、直接交付不推断开始日，Maven 单测、运行中 OpenAPI|
|2|主会话，前端组件、页面和测试|阶段 1|详情默认写进展、原地改人改期、折叠辅助信息，旧深链、草稿和窄屏回归|
|3|主会话，需求、复用库与记忆|阶段 1–2|lint、typecheck、build、Playwright、真实页面只读检查，前后端可成对回退|
|4|独立 review 子代理，只读|阶段 1–3|按 AGENTS 六项审查，修复复审后集成|

- 完成详情首屏重排，取消重复路径、空计数、独立延期大卡和常驻的五个页签。负责人和截止日可就地修改，进展可同时说明延期和标记受阻。未开工的短任务可直接确认今天交付。
- 独立审核提出两个 P2 和两个 P3。已修正旧看板切换筛选后侧栏关闭、刷新失败后重试会带回已提交草稿、负责人停用后仍能看到开工入口、发布后附件临时项未清理，补回归后复审通过。
- Maven 143 项通过。首次打包因旧进程占用 jar 未完成，停止该实例后已重新打包并启动。健康检查为 UP，Flyway 仍为 V17。运行中的 OpenAPI 已重新生成前端声明，通用请求体没有类型差异。
- 前端 lint、typecheck、build、92 项 Playwright 全部通过，保留 Vite 既有大包提示。真实本机服务只读检查了“多轮面试”详情和资料入口，覆盖桌面和 320、390、780 像素宽度。写操作由隔离后端测试、模拟接口浏览器测试覆盖，未改现有项目记录。
- 本轮无数据库迁移。需要回退时一起回退前端和后端并重新构建，避免旧服务无法处理合并提交的延期说明。仅集成到 develop，未发布 main。

## 2026-12-14 简化日常跟进与排期

用户批准按走查方案做减法。基线 develop 9992563 已快进检查，feature/simplify-project-work。验收以一屏看风险、原地改人改期、写一句进展让同事能看见为准。保持原项目、模块、工作项和历史任务关系，权限、业务日、已发布快照不变，无迁移。按依赖顺序集成。

|任务|负责人及文件范围|输入 / 前置|验收与验证|
|---|---|---|---|
|T1|主会话 backend、API 类型与契约|现有节点、记录、周报、权限|锁内记录并报受阻、单次补记、清单与当周摘要，运行 Maven test 和 OpenAPI 生成|
|T2|主会话 frontend/src、tests|T1 字段、现有列表与时间线|合并项目入口、直接操作、个人页与手机可用，lint、typecheck、build、Playwright|
|T3|主会话 docs、记忆与计划|T1 T2|同步复用库、契约、验证与回退，git diff --check|
|R1|全新 review 子代理，只读|T1–T3 diff 与验证证据|按 AGENTS 六项审核，问题修复后复审再合并|

回退需前后端成对回退，已有新增记录继续保存在原表，旧客户端忽略扩展字段。保留原未跟踪走查材料。初始未检测到 5173/58080 运行实例。

T1–T3 已实施。服务端隔离测试 139 项通过，运行中 OpenAPI 重新生成类型。前端 lint、typecheck、build 通过，仍有 Vite 大包警告。首轮发现空模块重复空态以及模拟数据下日期选择未提交，已修复。Playwright 全量 80 项通过，覆盖数字切换、历史返回、标题录入、清单和时间线单字段改期、手机报阻、个人页草稿、补记和只读权限。前端使用模拟接口，未操作用户库。

R1 首轮审核要求修复手动指定负责人后换位置、单截止日任务时间线无标记、全交付项目任务链接显示空表。已修复并加三项回归，非延期任务也可直接点调整计划。独立复审通过。最终 Playwright 83/83，lint、typecheck、build 重跑通过，仍有原有大包提示，git diff --check 通过。没有修改用户库或发布 main。

## 2026-11-09 灰色提示与常驻教程精简

- 用户指出无必要灰色提示使页面杂乱，范围收敛为前端提示呈现，沿用实体/权限/日期/统计契约。先读记忆/复用库/需求与相关组件；develop与origin一致，checkout/pull后建立feature/trim-helper-copy-20261109。
- 删除重复页头、模块规则、自动标题/存储机制和正常成功说明；保留错误/草稿/上传/只读限制及真实业务信息。Markdown用法、历史日期、统计范围按需展开，context-help登记复用库，原生键盘与移动44px。
- npm --prefix frontend run lint/typecheck/build通过；现有大包警告保留。相关Playwright38项：37初轮通过，交付要求用例的两个旧提示断言改为不存在后复跑整项通过，原因校验/结构变更提交/关闭状态锁仍验证。首次传不存在project=chromium导致配置退出，改用当前默认项目；没有削弱业务断言。
- 正常UI实际核对资料、项目级tab、空标题校验、历史模式、进展记录、文档编辑和负载；帮助默认收起，Enter/Space可展开，390窄屏summary44px/原生list-item，页面宽390。灰色业务元信息保留。自动化使用41731隔离前端和模拟数据，真实库未新增测试工作项；仅合成浏览器草稿在独立会话，关闭会话后不留到用户会话。
- 独立review子代理使用全新上下文审核，无P1/P2；文案和样式无脚本业务改动。更新需求、复用库、记忆与本记录。后端/API/DB无改动，Maven未复跑。未重启用户两套服务，Vite热更新。
- 最终功能提交37a7e64，经独立复审通过后no-ff合并1443f42并推送develop；校验合并前后前端树一致，删除本地/远程功能分支。管理前端200/后端UP，main未发布。

## 2026-11-09 原项目7进度同步与真实Claude体验评审

- 读取旧录入会话、当前契约/记忆/复用库、田小妖11月9日交接与11月6日候选审核/雨天修复/改名证据。范围仅同步和评审，未实施产品方案。
- 服务识别：管理后端58080健康；独立5174启动被自动审批blocked by policy拒绝，未绕过。用户自行恢复实际localhost:5173 IPv6管理前端后继续；田小妖127.0.0.1:5173 IPv4及8000未停止。原库proj_timeline已V17，SELECT复核，无迁移/清库。
- 正常UI更新原项目7名称/摘要；141状态已交付，实际完成11月6日、开工未知清空并留原因；140新增修复与运行补充进展记录；142–144保持未开始。刷新UI、展开14行及只读数据库一致为11交付/3待办，79%仅事项计数。新进度与新评审报告通过资料页保存并刷新预览，旧文件/版本保留。
- 真Claude Code2.1.153只读两批成功，会话d1dfbb3a-93cb-44d2-bcc3-9d025beafd6c、38c8b198-89df-42bb-9bcf-5cafaa812151。请求别名claude-sonnet-5[1M]，映射vercel/claude-opus-5-5，自报claude-opus-5-5；空工具，无代码写入/模型切换/重试风暴。原始输出、脱敏任务、DOM、截图和量测在docs/ux-review-evidence-2026-11-09/。
- 已核实五项优先建议与R1–R6分类见docs/proj-timeline-claude-ux-review-2026-11-09.md。桌面需处理y287/目标y1111，390手机需处理y360/目标y1264；工作表324/820、资料表324/1210。审计无变化项与ID/JSON、旧版本编辑、两个上传入口仍在；草稿刷新恢复、返回搜索、固定表单底栏与深蓝按钮是已有改善。
- 限制：截图返回Unsupported Image，没有逐像素视觉验收；普通成员权限、键盘/网络错误、批量失败等未复测；无产品代码变化，不运行全量mvn/lint/typecheck/build。历史662/111等未冒充本次测试。未创建PR、提交、合并或发布。

## 2026-11-05 UX报告最终验收

- 功能提交58c2bc6，独立审核后以f1563bc（--no-ff）合入本地develop；主目录复验Maven135项及前端lint/typecheck/build通过，产品树与验收分支相同。远程同步与分支清理以最终交付结果为准。

- 按用户指定chatgpt-claude-delivery技能真实调用Claude实现，Codex独立审查及验收。功能从develop4219bb5建立feature/ux-review-20261105，前端两隔离工作区只按文件集成，未覆盖主目录用户修改。
- 完成待排期/历史日期/草稿/纠错移动/要求修订、批量与紧凑列表、文档版本与预览、通知/统计、导航首屏及移动适配；OpenAPI83操作已重新生成。
- Maven135项、Playwright70项、lint/typecheck/build通过。测试库V16→V17保留数据，真实HTTP13组和MySQL锁等待并发2组通过；浏览器文档v1/v2、安全渲染、目标新建、重开审计、历史批量通过。
- 独立审核发现MySQL旧快照与历史基线、批量清日期和草稿错位/账号/重试等风险，均修复并复审可合并。截图工具无法显示图像，布局以DOM量测验证并保存截图。
- 用户库未升级、58080旧服务不变；隔离58181/41732保留。V17产生NULL后不能仅回退旧应用，升级用户库需匹配备份。详细证据docs/UX验收-2026-11-05/README.md。

## 2026-11-05 UX 报告实施中（功能分支，未部署）

截至22:11：后端134项全过，前端lint/typecheck/build全过，纯函数7项全过；新增4项浏览器回归尚未运行。主要报告功能已写入隔离集成目录，真实MySQL迁移/并发、OpenAPI生成和浏览器验收因服务启动审批待用户回复而未完成，未提交合并。以UX改造记录最后检查点为准，下文129项为中间快照。

用户要求按 E:/vibcoding/txy/docs/proj-timeline-ux-review-2026-11-05.md 修改，并指定 chatgpt-claude-delivery 分工。Codex设计/验收，Claude Code实际写产品代码；用户选定网关显示名 vercel/claude-opus-5-5，响应自报claude-opus-5-5。

- 基线develop4219bb5；主目录未被功能修改。实施区 E:/vibcoding/proj-timeline-ux-20261105，前端分工区 -ux-flow-20261105 / -ux-ui-20261105；改动均未提交/未合并。
- 本轮需求覆盖旧的工作项计划必填/开工后要求完全冻结：工作项仅标题必填、负责人和计划日期可空；排期与执行状态独立；显式历史模式PM/ADMIN录入真实实际日期；项目开始日期仍必填，模块仍无日期。
- 新增PM/ADMIN重开及实际日期纠正、同项目受权限控制的移动，保留ID与关联并追加审计；进行中要求结构变更须原因并保留基线/快照，关闭项仍仅改要求状态。
- 统计明确为已登记未取消工作项，新增待排期/待分配/空模块计数；通知跳过动作发起者并补上下文；不自动修正用户已有134–139数据。
- 新版代码仍未整体验收，不得据本段假定用户库已升级。V17仅存在于功能分支，用户库仍沿旧版本；新的OpenAPI尚未生成。
- 已实际通过后端129项测试；前端已通过多批次lint/typecheck/build（最新增量仍需复验）。隔离旧版MySQL库已准备合成数据，新迁移/真实HTTP/浏览器未验证。
- 服务启动命令曾被自动审批拒绝，已请求用户仅授权58181/41732隔离服务；不得绕过。现有localhost5173打开另一项目，最终地址需实时核对。
- 详细任务/决定/状态在 docs/UX改造-2026-11-05.md；未完成部分继续跟踪，不视为交付。

> 状态：M0–M4 已实施并通过当前工作站可执行的门禁。Docker CLI 未安装，容器部署文件完成静态检查，仍需在装有 Docker 的目标机执行一次 `docker compose build`。

## 固定方案与版本记录

- 工程按 `backend/`、`frontend/` 建立，保留 `docs/` 与 `prototype/`。
- 后端使用 Java 17、Spring Boot 3.5.16、MyBatis-Plus 3.5.17、Spring Security、Flyway、MySQL 8。
- 计划指定的 Spring Boot 3.5.17 在 2026-10-18 的 Maven Central 与阿里云镜像均不存在；采用同一 3.5 维护线中可取得的最新版本 3.5.16。MyBatis-Plus 保持 3.5.17。
- 前端使用 Vue 3、TypeScript、Vite、Vue Router、Pinia、Element Plus、Axios、npm 锁文件。
- 认证为 8 小时 HS256 JWT，仅包含用户 ID；过滤器每次请求重新读取账号、全局角色和启用状态。
- 业务日期统一通过 `Clock` 与 `Asia/Shanghai` 计算。Flyway 只包含正式 DDL；演示数据保留为显式导入脚本。

## 阶段状态

| 阶段 | 状态 | 已完成内容 |
|---|---|---|
| M0 | 完成 | 初始化 Git 和忽略规则；真实 MySQL 8.0.42 导入正式 DDL 与种子；验证外键、唯一 PM、日期检查及三组周报数字 |
| M1 | 完成 | 后端/前端基础、Flyway、统一响应与异常、OpenAPI、健康检查、管理员一次性初始化、登录、项目/成员/模块/节点/时间线 |
| M2 | 完成 | 任务、状态、改派、逐日工时、任务累计、跨项目负载、任务看板与负载页 |
| M3 | 完成 | 受阻、延期原因、审计、通知去重、周报实时预览/草稿/说明/发布/历史快照 |
| M4 | 完成 | 管理员账号、归档恢复、11 个页面、响应式样式、Nginx、Docker Compose、环境示例与运维文档 |

## 接口和实现结果

- Springdoc 真实运行结果为 50 个 `/api` 操作；生成类型已写入 `frontend/src/api/schema.d.ts`，脚本为 `npm run api:types`。
- 所有响应使用 `ApiResponse<T>`，分页使用 `PageResponse<T>`；分页默认 20、最大 100。
- 项目写权限集中在 `PermissionService`；归档项目只允许读取和恢复。
- 项目创建及 PM 成员、PM 转交、节点审计、通知、周报发布均在事务内完成；PM 转交和发布使用行锁。
- 延期、临近、项目进度、任务实际人天和未发布周报实时计算；已发布周报保存 JSON 快照。
- 前端使用 `sessionStorage` 保存会话，路由守卫限制未登录和 ADMIN 页面；时间线使用 CSS Grid，无甘特图依赖。

## 实际验证记录

### M0 数据库

在本机 MySQL 8.0.42 的独立临时测试库中从空库执行正式 DDL 与 `docs/demo_seed.sql`，验证后删除测试库：

```text
tables=10
users=7
week_2025_12_15_actual=4.5
week_2025_12_15_plan=17.0
unique_pm_constraint=PASS
foreign_key_constraint=PASS
date_constraint=PASS
```

### 后端与真实 API

执行命令：

```powershell
$env:JAVA_HOME='E:\environment\jdk_v\jdk 17'
mvn -gs .mvn/settings.xml -s .mvn/settings.xml -f backend/pom.xml test
mvn -gs .mvn/settings.xml -s .mvn/settings.xml -f backend/pom.xml package
```

结果：9 个单元测试通过。固定 `Clock` 覆盖到期当天、次日、未来三天边界及周一至周日归周。

在临时 MySQL 与打包后的 jar 上执行管理员、PM、成员、VIEWER 主路径：

```text
health=UP; tables=11; projectId=1; nodeId=1; taskId=1
actualDaysBeforePublish=1.5; correctedActualDays=2.0
publishedSnapshotStable=true
viewerWriteRejected=true
archivedWriteRejected=true
disabledTokenRejected=true
bootstrap_retry=REJECTED
bootstrap_command_exits=true
openapi_operations=47; schema=GENERATED
```

该流程覆盖空库 Flyway、首位管理员、登录、账号、项目、成员、模块、节点、默认任务负责人、工时、负载、通知、周报幂等与快照、归档恢复以及停用账号旧 JWT 失效。

### 前端

执行命令与结果：

```text
npm --prefix frontend run lint       PASS
npm --prefix frontend run typecheck  PASS
npm --prefix frontend run build      PASS
npm --prefix frontend run test:e2e -- --reporter=line --workers=1
6 passed
```

Playwright 覆盖匿名跳转、管理员账号页、PM、成员、VIEWER 项目页，以及 VIEWER 管理路由拒绝。

## 失败与修复

- Maven 默认本地仓库位于当前沙箱不可写目录，新增 `.mvn/settings.xml` 将仓库定向到项目 `.m2`。
- 首次 Maven 打包缺少插件且沙箱禁止联网，获准从 Maven Central 下载后打包通过。
- 延期原因首次写入时旧值可能为 `null`，将不可空的 `Map.of` 改为可空映射。
- 周报异常查询原先使用数据库 `CURRENT_DATE`，改为由注入的 `Clock` 生成 `today` 查询参数。
- Playwright 在受限沙箱内无法访问自身启动的本地 Vite 端口；在获准的本机执行环境中 6 个测试全部通过。

## 剩余风险与目标机门禁

- 当前工作站没有 Docker CLI，尚未实际运行 `docker compose build`；目标机部署前必须执行构建、健康检查及一次登录回归。
- Vite 报告主入口压缩前约 1.09 MB。v1 功能和构建不受影响；后续可按路由拆分 Element Plus 以缩小首屏包。
- 真实 MySQL API 验收以临时脚本执行，结果已记录，但尚未纳入 CI。接入 CI 时应配置明确命名的本机测试库，并保留生产式库名和远程地址清库保护。

## 变更记录：项目阶段性目标

- Flyway V2 先完成项目开始日期必填和兼容回填；V3 根据需求澄清移除模块阶段日期，新增直接属于项目的 `project_stage_targets`。
- 项目设置支持阶段性目标的创建、编辑和删除；时间线展示项目阶段目标。模块恢复为功能拆分，只保留名称、描述和负责人。
- 新增 3 个写接口，接口总数为 50。项目日期范围调整不得排除已有阶段性目标。
- 2026-10-19 验证：后端 9 个单元测试通过；前端 lint、typecheck、build 通过；现有 `proj_timeline` 成功升级至 v3。真实 API 验证目标日期边界、创建、编辑、时间线返回、删除以及模块无阶段日期均通过。
- 模块负责人工作入口：新增 `/projects/:projectId/modules/:moduleId` 模块工作页，模块卡片和时间线模块名称均可进入；负责人可填写节点名称、说明、计划起止日期和负责人。前端 lint、typecheck、build 通过，并完成右侧页面可见验证。
- 首次重打包时运行中的后端占用 jar，Spring Boot repackage 无法重命名产物；停止旧进程后重新打包成功，并完成服务重启与健康检查。

## 项目记忆与开发规则整理（2026-10-19）

- 新增 `PROJECT_MEMORY.md`，汇总用户确认的实体关系、日期与工时口径、当前实现位置、权限边界及已知验证限制。
- 新增根目录 `AGENTS.md`，规定改动前核对契约、Flyway 迁移追加、后端权限校验、OpenAPI 类型同步、最小有效验证和本地服务维护方式。
- `README.md` 增加这两个文件的入口。逐项核对文档引用和文件路径；本次只修改文档，未重新执行构建或更改运行中的服务。

## Git 仓库初始化与首次推送（2026-10-19）

- 仓库此前已 `git init` 但无提交；核对 `.gitignore` 已覆盖 `frontend/node_modules/`、`backend/target/`、`.env`、`.idea/`、`.m2/`、`frontend/dist/`、Playwright 产物与本地配置。
- 提交前检查 `.mvn/settings.xml`（仅 Maven 镜像，无凭据）、`.env.example`（仅占位符）、`deploy/` 与 `scripts/`，未发现需排除的敏感内容。
- 分支重命名为 `main`，创建首个提交：98 个文件、13,479 行；移除调研阶段遗留的测试文件 `research/sandbox-test.txt`。
- 关联远程 `https://github.com/txy1785/proj-timeline.git` 并推送成功；本地 `HEAD` 与 `origin/main` 均为 `6557ca6`，工作树干净。
- 推送认证使用 Git Credential Manager（`credential.helper=manager`）。本次未修改代码与配置，未重新执行构建或测试。

## 复用库与防重复编码（2026-10-19）

- 新增 `docs/复用方法与设计模式.md`：登记现有后端通用件（`ApiResponse`/`PageResponse`/`BusinessException`/`BusinessCalendar`/`RequestValues`/`GlobalExceptionHandler`/`PermissionService`/`CurrentUser`/`JwtService`/`JwtAuthenticationFilter`/`AppProperties`/`AdminBootstrapRunner`/`DataAccess`/`UserMapper`）、业务口径（实体层级、延期临近、进度聚合、负责人继承、通知触发、周报快照、权限矩阵）、前端通用件（`client.ts` 请求封装、`types.ts`、`schema.d.ts`、`auth` store、路由守卫、样式 token、视图模式）与测试约定，并附登记模板与维护清单。
- `AGENTS.md` 新增「复用库与防重复编码」规则：写码前先查；新建可复用项必须登记；修改同步更新；废弃标注替代方案；禁止复制粘贴平行实现。
- `README.md` 增加复用库入口。
- 本次只新增文档与规则，未修改代码；未重新执行构建或测试。

## Git 分支与提交流程（2026-10-19）

- 定义分支模型：`master` 版本上线；`develop` 开发主线；`feature/<描述>` 功能分支从 `develop` 拉出；`fix/` 用于紧急修复。文档/规范类变更可直接提交 `develop`，功能代码必须走 `feature/` 分支。
- 本地 `main` 更名为 `master`，新建 `develop` 并推送；远程因 `main` 仍为 GitHub 默认分支而拒绝删除，待默认分支切换为 `master` 后删除。
- 远程 `main` 清理完成：通过 GitHub API 将默认分支切换为 `master` 后删除 `main`；当前远程仅 `master`（`ce5233c`）与 `develop`（`0a5d11d`）。
- `AGENTS.md` 新增「Git 分支与提交流程」：PR 由管理者在 GitHub 创建（base `develop`）；提交者 AI 必须用独立会话/子代理（review 模式）审核，含 6 项审核清单，通过后合并 `develop`；发布从 `develop` 合并 `master` 并打 `vX.Y.Z` tag。
- `README.md` 增加分支协作说明；`PROJECT_MEMORY.md` 更新分支模型。
- 本次只做分支与规则文档变更，未改业务代码；未重新执行构建或测试。

## 分支命名统一为 main + develop（2026-10-19）

- proj-timeline 上线分支 `master` 更名为 `main`（本地与 GitHub 远程），GitHub 默认分支切换为 `main`，旧 `master` 已删除；远程现仅保留 `main` 与 `develop`。
- 文档同步：`AGENTS.md`、`README.md`、`PROJECT_MEMORY.md` 中的上线分支名改为 `main`；分支模型与审核流程不变。
- candid-eval 侧：`github` 远程由 SSH 改为 HTTPS（本机 SSH 链路不稳定）；`main` 已合并回 `develop`（合并提交 `94efa20`），Gitee/GitHub 双远程同步。
- 本次只改文档与分支，未改业务代码；未重新执行构建或测试。

## 项目与模块文档、附件（2026-10-19，feature/file-upload）

- 选型结论：先本地磁盘 + 存储抽象层。理由是本项目权限矩阵要求每次下载按所属项目实时校验，对象存储预签名 URL 会把授权转交给 URL；且当前 Compose 仅 db/backend/frontend 三服务，引入 MinIO 的容器、密钥、CORS 与内外网地址成本对 10 人自团队不划算。后期需要时新增 `MinioStorage` 实现并切换 `app.storage` 配置。
- 数据：Flyway `V4__attachments.sql` 新建 `attachments`，多态归属 `owner_type`（PROJECT/MODULE，预留 NODE/TASK）+ `owner_id`，`category` 走字典编码，`version` 同名文件自增，`deleted` 软删除保留痕迹。
- 分类字典集中在 `DocumentCatalog`：项目级 7 组 28 个分类（立项计划/需求/设计规范/测试质量/发布运维/验收收尾/管理过程），模块级 1 组 8 个分类（模块设计、流程图、接口说明、开发记录、评审、联调自测、交付物）。参考 GB/T 8567-2006 的文档主线并归并到 10 人团队可用粒度。
- 接口 5 个：分类字典、列表、上传（multipart）、流式下载、软删除；接口总数 50 → 55。
- 权限：项目级上传删除限 PM/ADMIN，模块级限模块负责人/PM/ADMIN；读统一 `requireProjectRead`，VIEWER 可下不可传，归档项目只读。
- 前端：新增 `ProjectDocsView`（`/projects/:id/docs`）与可复用 `AttachmentPanel`；模块工作页嵌入同一面板（关闭分类导航）。契约新增 `upload()`/`download()`：blob 下载携带 Authorization，避免 token 进 URL；上传单独放宽超时到 5 分钟。
- 部署：`deploy/nginx.conf` 增 `client_max_body_size 60m` 与 `proxy_request_buffering off`；Compose 新增 `file-data` 卷挂 `/app/data/files`；后端镜像预建该目录并 chown 给 `timeline` 用户；`.gitignore` 忽略本地 `data/`。
- 验证：后端 `mvn test` 9 个用例通过；前端 `lint`、`typecheck`、`build` 通过。未验证：真实 MySQL 上 V4 迁移与上传下载全链路（需可用的本机库），Docker 构建仍需目标机执行。

### 独立审核后的修复（同日）

- 审核结论：有条件通过；阻塞项是下载接口的同源存储型 XSS——`content_type` 直接取客户端 multipart 声明，且 `inline` 判定覆盖 `text/*` 与全部 `image/*`，低权限账号可上传声明为 `text/html` 的文件诱导管理员打开。
- 修复：新增 `MediaTypes` 由服务端按扩展名推导类型；仅 pdf/png/jpg/jpeg/gif/webp 内联，其余强制 `attachment` + `octet-stream`；下载响应补 `X-Content-Type-Options: nosniff`、`Cache-Control: private, no-store`；Nginx 全站补 nosniff 与 `X-Frame-Options`。
- 修复：上传失败清理只包住 `db.insert`，清理异常记录日志而不掩盖原始异常；`put` 按实际写入字节数校验，不符即删除并返回 4000。
- 修复：`V4` 补 `uk_attachment_version` 唯一键、`uploader_id` 外键与 `SET NAMES`，缓解并发同名上传的版本竞态。
- 修复：删除模块时同步软删除其模块级文档（原先留下不可见却可按 id 下载的孤儿附件）；删除权限与上传口径统一为「上传者本人或对应管理者」。
- 修复：`BusinessException.internal()` 工厂替代直接构造；前端删除按钮按行判断上传者、`download()` 延迟释放 blob URL、错误提示解析 blob 中的 JSON、上传前预检 50MB、只读场景不再拉分类字典。
- 新增单测 `LocalDiskStorageTest` / `MediaTypesTest` / `StoragePropertiesTest`，后端用例 9 → 17。
- 端到端复验：独立测试库 `proj_timeline_upload_test` 跑通 V1–V4 迁移、上传、版本递增、列表、下载内容一致、模块级上传、未知分类与非法 ownerType 拒绝、软删除清空列表，以及 VIEWER 可读不可写、非成员不可读、无 token 401，共 16 项用例全通过；验证后已删除测试库与临时文件，未触碰开发库。

### 第二轮复审后的修复（同日）

- 复审指出唯一键与版本算法口径冲突：`MAX(version)` 只统计 `deleted=0`，删除后重传同名标题会永久撞 `uk_attachment_version` 并返回 4090。修复为版本号对软删记录同样占位（去掉 `deleted=0`），删除后重传得到更高版本号。
- 上传失败清理范围扩到「算版本 → 落库」整段，避免 `db.count`/`permissions.current()` 抛错时磁盘文件永久残留；唯一键冲突转换为「同名文件正在上传，请稍后重试」。
- `LocalDiskStorage` 的 IOException 分支同时删除半写文件；`.gitignore` 补 `/backend/data/`；前端删除按钮按「未归档 &&（有管理权 || 本人上传）」判断。
- 复核确认 `V4` 从未在开发库执行（`flyway_schema_history` 仅 V1–V3），就地修订不存在 checksum 风险。
- 回归用例（临时脚本，未入库）：上传 v1 → 软删除 → 重传同名得 v2 → 列表只显示存量版本 → 下载一致 → 旧 id 返回 404，全部通过。删除后重传与并发同名仍缺自动化回归，列入后续待补。

## 节点级文件与全项目文件汇总（2026-10-19，feature/node-attachments）

- 需求确认：保留项目级「总文件」展示，同时模块下的**功能节点**可以挂自己的文件（节点设计说明、流程图、接口说明、自测记录、截图、交付物）。
- 归属扩展：`ownerType` 增加 `NODE`（`TASK` 仍预留）。`DocumentCatalog` 新增节点级分类组「节点产出」7 项。
- 权限：节点级上传/删除走 `requireNodeManager`（节点负责人、模块负责人、PM/ADMIN），与现有节点写权限口径一致；读取仍按所属项目校验。
- 新接口 `GET /projects/{id}/attachments`：汇总项目级 + 模块级 + 节点级文件，返回 `ownerType`、`ownerId`、`ownerName`（项目名/模块名/节点名），接口总数 55 → 56。
- 前端：`ProjectDocsView` 改为两个页签——「全部文件」（汇总表，带归属列与来源筛选，可下载）和「项目级文档」（原有分类上传）；`NodeDetailView` 增加文档面板，`canManage` 按 PM/模块负责人/节点负责人计算。
- 节点详情响应补充 `moduleOwnerId` 与 `projectStatus`，供前端判断节点文件管理权与归档只读（纯新增字段，不影响既有消费方）。
- 备注：系统目前不支持删除节点，因此节点级文件无需清理逻辑；删除模块时仍会软删模块级文件。

### 独立审核后的修复（同日）

- 审核发现阻塞级问题：`V4` 只改了注释，但**开发库已执行过 V4**（`flyway_schema_history` 有版本 4、checksum -2066996562，说明用户已用新 jar 重启），改注释会使下次启动 checksum 校验失败。因此把 `V4` 恢复为已发布版本原样，注释修正改由 **V5**（`ALTER TABLE ... MODIFY owner_type ... COMMENT`）完成。
- 提交了「切换页签刷新汇总列表」的修复（原先只在工作区，未随分支提交）。
- `NodeDetailView` 拆分 `loadNode()`/`loadMembers()`：状态、进度、受阻、建任务、录工时等操作只刷新节点，不再重复请求成员列表。
- 抽取 `frontend/src/utils/attachment.ts`（`formatBytes`、`downloadAttachment`）并在复用库登记，消除 `AttachmentPanel` 与 `ProjectDocsView` 的重复实现；后端把列表列清单抽成 `BASE_COLUMNS`，列表与汇总共用，避免加列时漂移。
- 汇总查询补 `, a.id DESC` 稳定排序；前端归属名补 `—` 兜底；「项目级文档」页签改为 `lazy`，默认页签不再多发请求。
- 文档：接口清单 #56 路径统一为 `{projectId}`、§3.6 补 `moduleOwnerId`/`projectStatus`、§5 补齐「项目文档」与节点详情接口映射、`PROJECT_MEMORY` 同步为 56 个接口与 Flyway V5。

## 任务：状态化、记录与附件（2026-10-20，feature/task-notes-attachments）

- 修复缺陷：节点详情「新增任务」弹窗未重置表单，第二次打开会残留上一次的任务名称；改为打开时重置、提交成功后清空，并补任务名称必填校验。
- 口径变更：任务不再要求录工时，直接用状态（待完成/进行中/已完成）标记进度。**逐日工时的表 `task_work_logs` 与 4 个工时接口保留、历史数据不动**，仅移除节点页的录工时入口；周报「本周实际人天」今后来自历史数据，不再新增。
- 新增 `task_notes`（Flyway V6）：追加式进展记录，带作者与创建时间，不可编辑、可删除（作者本人或管理者），最长 2000 字。接口 3 个：`GET /tasks/{id}/notes`、`POST /tasks/{id}/notes`、`DELETE /task-notes/{id}`，接口总数 56 → 59。
- 任务附件：`attachments.owner_type` 增加 `TASK`（V6 同时修正列注释），任务级上传/删除走 `requireTaskManager(id, true)`（执行人可用），项目文档页「全部文件」新增任务级归属名与筛选。
- 任务列表返回 `noteCount`；节点详情任务表改为显示状态标签、记录条数与「详情」入口，并提供任务详情弹窗（状态切换 + 记录 + 附件）。
- 实现取舍：任务记录不写 `node_logs`——该表 `action` 是 ENUM，新增值需再改一次已发布表结构，而记录行本身已带作者与时间，足够追溯。
- 验证：后端 17 个单测通过；前端 lint/typecheck/build 通过；测试库（V1–V6）7 组用例通过——新任务记录数为 0、追加与读回、列表 `noteCount`、状态三档切换、任务附件上传与汇总归属名、删除记录、VIEWER 可读不可写。

## 文件在线查看（2026-10-20，feature/file-preview）

- 需求确认：上传的文件要能在线查看，范围是 PDF、图片、TXT/Markdown/CSV，另加 Word(docx) 与 Excel(xlsx)；交互用页面内弹窗。
- 方案：预览全部在浏览器完成，**不新增服务端接口、不引入 LibreOffice 等转换服务**。前端用现有的下载接口取 Blob（带 Authorization），按扩展名渲染。好处是服务端对非 PDF/图片继续返回 `attachment`，不扩大上次审核收敛掉的内联渲染面。
- 实现：`utils/attachment.ts` 增加 `previewKind`（pdf/image/text/docx/xlsx/none）与 `fetchAttachmentBlob`（按扩展名补正确 MIME）；新增 `components/AttachmentPreview.vue`，docx 用 `docx-preview`、xlsx 用 `read-excel-file`，两者均 `await import()` 动态加载，主包体积不受影响（docx 单独 chunk 约 173KB）。
- 依赖取舍：最初装了 `xlsx`(SheetJS)，npm audit 报 2 条 high 且**无修复版本**（原型污染、ReDoS），改用 `read-excel-file`——API 为一次读全部工作表，返回 `[{sheet,data}]`，正好满足按 sheet 分页展示；最终 `npm audit` 为 0 漏洞。
- 入口：附件列表与项目文档「全部文件」都提供「预览」按钮，仅对可预览格式显示；弹窗底部保留「下载原文件」。
- 限制：最多展示前 200 行、前 5 个工作表；docx/xlsx 超过 20MB 只提示下载；不在白名单内的格式不显示预览按钮。
- 验证：lint/typecheck/build 通过；用 Playwright + Chromium 在临时实例上真实跑通——上传样例 docx/xlsx，打开项目文档页点「预览」，docx 渲染出正文文字、xlsx 渲染出表头与单元格（含数字 42），无 console 错误或页面异常。测试库与临时前后端实例验证后已删除。

### 独立审核后的修复（同日）

- 审核用 Playwright PoC 证明 `docx-preview` 默认 `renderAltChunks: true` 会把文档内嵌的 HTML 部件渲染成**无 sandbox 的同源 iframe**，上传者即可在应用源执行脚本（存储型 XSS）。修复：渲染参数改为 `renderAltChunks/renderChanges/renderComments: false`、`useBase64URL: true`（同时避免库内部 blob URL 泄漏），渲染后再清洗超链接（只保留 http(s)/mailto/锚点，外链加 `target=_blank rel=noopener noreferrer`）。
- 同族问题：docx 里的 `javascript:` 超链接会被原样写进 `href`，点击即执行；已由上面的链接清洗覆盖。
- SVG 重新内联的风险：blob: 文档继承应用源，右键「新标签页打开」即可执行 SVG 里的脚本读走 JWT。修复：预览白名单剔除 svg（与后端 `MediaTypes.INLINE_TYPES` 对齐），SVG 只下载。
- 快速切换文件的竞态：加 `loadToken` 序号丢弃过期响应、`onBeforeUnmount` 清理 blob URL、docx 渲染前后比对 token。
- 依赖锁精确版本（`docx-preview@0.4.1`、`read-excel-file@9.3.12`），避免小版本改默认安全选项。
- 预览状态抽成 `composables/useAttachmentPreview.ts`，两个调用方共用；文档同步：不支持 `log/json` 预览（不在上传白名单）、不可预览格式不显示按钮。
- 复验（Playwright + 构造攻击样本）：altChunk 文档渲染后 iframe 数 0、脚本未执行、内嵌内容不显示；`javascript:` 链接 href 被移除且点击不执行；SVG 行无预览按钮；正常 docx 仍正确渲染；全程无 console 错误。
- 补充复验：含图片的 docx 在 `useBase64URL: true` 下渲染为 `data:image/png;base64,...`，`img.naturalWidth = 1`，说明该项不会破坏图片显示（此前审核的样本本身有缺陷，未覆盖到）。
- PDF 预览用 `<iframe>` 直接加载 blob，**未加 `sandbox`**：PDF 由浏览器内置阅读器在独立扩展源中渲染，读不到应用 `sessionStorage`；加 sandbox 有较大概率让 Chrome 内置阅读器拒绝渲染，属于会直接打断主功能的改动，暂不启用。若后续要加固，需要先在目标浏览器上验证 `sandbox="allow-same-origin"` 是否仍能正常翻页。

## 任务列表快捷状态按钮（2026-10-20，feature/task-quick-status）

- 需求：任务表格「操作」列在「详情」之外增加一个随状态变化的按钮——待完成→「开始」、进行中→「完成」、已完成→「重新开始」。
- 权限：仅在 `canManageTaskRow` 为真时显示（执行人/节点负责人/模块负责人/PM，排除 VIEWER 与归档项目），与后端 `requireTaskManager(id, true)` 的允许集合一致；隐藏只是提示，服务端仍校验。
- 并发保护：点击时把列表快照里的状态作为 `expectedStatus` 一起提交，后端不一致返回 409「任务状态已变化，请刷新后重试」，避免多标签页下把已变更的任务静默改错（尤其 DONE→DOING 会清空 `done_at`）。
- 交互：busy 期间其余快捷按钮 disabled，当前行显示 loading；成功后提示动作并刷新列表，`loadNode` 会按 id 同步详情弹窗里的任务快照。
- 状态机口径下沉到 `utils/task.ts` 的 `TASK_NEXT_ACTION` 并登记复用库。
- 验证：lint/typecheck/build 通过、后端 17 个单测通过；Playwright 在测试库上实测四步——待完成（开始）→ 进行中（完成）→ 已完成（重新开始）→ 进行中，按钮文案与状态严格对应，无 console 错误。

## 节点进度改为任务完成率派生（2026-10-20，feature/node-progress-derived）

- 背景：用户反馈模块/节点进度「点一下就完成」。排查确认原口径是节点 `progress` 手填 + 模块/项目对节点百分比简单平均，任务状态完全不参与，节点少时点一次「完成节点」进度就跳到 100。
- 新口径：节点进度 = 已完成任务数 ÷ 任务总数（四舍五入，未全部完成时最高 99）；无任务的节点按状态估算（未开始 0、进行中 50、已完成 100）；DONE 固定 100；取消节点不进入聚合。模块/项目仍为未取消节点进度的算术平均（`ProgressRules.aggregate`，仍有节点未完成时同样封顶 99，不按人天加权）。
- 移除手动填写：删除 `PUT /nodes/{id}/progress` 的公开接口与节点详情滑块；旧路径保留为 `@Hidden` 的废弃路由，调用返回 4090 明确提示且不写数据，OpenAPI 与接口清单均不再出现（接口总数 59 → 58）。
- 一致性约束：完成节点前校验该节点没有未完成任务，否则 4090「还有 N 个任务未完成」；已完成/已取消节点不能新增任务，避免 DONE 与进度矛盾。
- 实现：新增 `common/ProgressRules.java`（含 6 个单测）并登记复用库；节点/时间线/模块/项目查询改用 `total_tasks`、`done_tasks` 子查询后实时派生，`nodes.progress` 列保留但不再读写；Flyway V7 只把该列注释标为弃用（不删列、不丢历史值）。
- 前端：节点详情去掉 slider，改为显示「已完成 x/y 个任务」；模块卡片、节点表格、时间线、项目卡片的百分比自动变为派生值。
- 文档：接口清单删除 #19 并把 #20-#58 重排，同步开发文档、需求文档、复用库、PROJECT_MEMORY、demo_seed（去掉手填 progress 与 PROGRESS_UPDATE 演示日志）。
- 验证：后端 `mvn test` 23 个单测通过；前端 lint/typecheck/build 通过；`schema.d.ts` 从运行中的 OpenAPI 重新生成（-44 行）；本地 58080 实测节点 103/106/107 为 0/50/25、模块 1/2/3 为 50/44/33、项目 43，完成节点分别返回「还有 2/3 个任务未完成」；Playwright 在 5175 真实浏览器验证同上且页面无 slider。

### 独立审核与复审后的修复（同时）

- 第一轮审核（M1）：节点 DONE/CANCELLED 后任务仍可「重新开始」→ `taskStatus` 先对节点行 `SELECT ... FOR UPDATE`，已关闭节点只允许同状态幂等提交；`createTask` 也先锁节点行；前端节点详情/看板隐藏任务状态入口。另修任务看板接口编号、需求文档旧口径、前端重复算 x/y、before 含弃用列、临时脚本导致 lint 失败。
- 第二轮审核（B1/M1 残余）：`updateNode` 收窄 before 时漏了 `project_id`，编辑节点会 NPE/500 → 补回 `project_id`（临时库实测 `PUT /nodes/106` 返回 200，`beforeValue` 为 `{name,ownerId,planEnd,planStart,projectId,sortOrder}`，不含 progress）；完成节点的未完成任务统计在 REPEATABLE READ 下仍读旧快照 → 改为 `SELECT id ... FOR UPDATE` 当前读；前端把记录/附件也一起禁掉 → 拆成 `canManageTaskContent` 与 `canChangeTaskStatus`；模块/项目平均可进位到 100 → 新增 `ProgressRules.aggregate` 同样封顶 99；补 m3/m4/m5 文档（需求文档 :56、PLAN 单测数、99% 封顶入接口/开发文档）。
- 第三轮审核（M-A）：CANCELLED 冻结任务后，其未完成任务仍计入人员负载与周报计划人天，且任务无法删除或收尾 → `ReportingService.workload` 四个任务子查询与周报 `plannedDays` 排除 `n.status='CANCELLED'`（已发生工时仍计入实际人天）；`taskStatus` 改为节点锁后再对任务行当前读、关闭节点同状态幂等早退；`updateTask`/工时三个写路径补 `lockNode` 统一 node→tasks 锁序；文档补「取消节点任务冻结且不计入负载」口径。
- 复核验证：临时库 pt_verify_m1 实测——任务完成后节点 104 进度 0→100、节点 DONE 后重开任务返回 4090「节点已完成或已取消，任务状态不能再变更」、新增任务返回 4090、`PUT /nodes/106` 编辑成功；临时库 pt_verify_wl 实测——王工取消节点 103 前后负载 activeNodeCount 2→1、openTaskCount 2→1、activeEstimateDays 4.0→2.0、weekDueEstimateDays 2.0→0.0，任务状态变更 4090；临时库均已删除、未触碰 `proj_timeline` 库。后端 23 个单测通过（`ProgressRulesTest` 6 个）、前端 lint/typecheck/build 通过、Playwright 复核节点 106 仍为 3/6、50%、无 slider。
- 审核结论：通过（无 Blocker/Major 遗留）。

## 任务情况/处理方式与任务、模块 CRUD（2026-10-20，feature/task-fields-module-crud）

- 需求：任务补充「任务情况」「处理方式」两个字段；任务和模块补齐修改/删除（例如改名称）；模块节点视图补返回上一级（模块视图）。
- 数据库：Flyway V8 给 `tasks` 增加 `situation`/`handling`，给 `node_logs.action` 增加 `TASK_UPDATE`/`TASK_DELETE`；同步 `database.sql` 与 `demo_seed.sql`（任务 1/10 的示例）。
- 后端：创建/编辑任务读写新字段；编辑任务写 `TASK_UPDATE`；新增 `DELETE /tasks/{id}`（物理删除任务，同一事务删除进展记录与工时、软删除任务附件、写 `TASK_DELETE`）；已完成/已取消节点拒绝编辑/删除任务；模块更新/删除沿用既有 `PUT/DELETE /modules/{id}`（含节点拒绝、模块附件软删除）。
- 前端：任务表格新增编辑/删除，任务弹窗改为新增/编辑共用（名称、描述、任务情况、处理方式、执行人、截止日、计划人天），详情展示描述/任务情况/处理方式；模块工作页新增「返回模块视图」及「编辑模块/删除模块」；项目设置模块列表补删除；抽出 `components/ModuleFormDialog.vue` 供两处复用并登记复用库；Element Plus 启用 `zh-cn` locale，确认框按钮改为中文。
- 接口：新增 #59 `DELETE /tasks/{id}`，OpenAPI 59 个操作；`schema.d.ts` 从运行中的 OpenAPI 重新生成。
- 验证：后端 23 个单测通过；前端 lint/typecheck/build 通过；临时库 pt_verify_crud 实测任务创建（含情况/处理方式）→编辑→删除、模块创建→编辑→删除、含节点模块删除 409、关闭节点编辑/删除任务 409、`TASK_UPDATE`/`TASK_DELETE` 日志；Playwright 5175 实测返回模块视图、模块编辑弹窗、任务弹窗字段、任务创建/编辑/删除，无 console 错误；演示库数据已复原。
- 独立审核（子代理）结论：修复后合并，1 个 Major、若干 Minor，无 Blocker。Major：`updateModule` 未传 `sortOrder` 时用 `orElse(0)` 会把模块顺序改到最前，命中「改名称」主路径；已改为保留原 `sort_order`。同时修复：编辑任务不再把 NULL 计划人天静默改成 1、`deleteTask` 锁任务行并校验影响行数、`TASK_DELETE` 日志带 `taskId`、记录增删与删任务按 node→tasks 串行、情况/处理方式限 2000 字、权限矩阵补「删除任务」行、§4.2/§3.6 口径补全、保存按钮防重复提交。
- 备注：V8 把新 ENUM 值插在 `WORK_LOG_*` 之前，MySQL 会重建 `node_logs` 表；当前数据量小、可接受，后续再动该枚举应改为末尾追加。
- 未做：删除任务不通知执行人——通知类型契约固定 5 类，扩类型需单独决策；后续如需要再补。
- 已知未处理：`AttachmentService.upload` 对 TASK 不锁节点（先写盘再插行），与删任务并发时可能留下 `owner_name` 为空的孤儿附件（attachments 无外键，概率低）；后续统一在任务附件上传前加节点锁。
- 审核结论：通过（无遗留 Blocker/Major）。

## 节点交付物清单（2026-10-22，feature/node-deliverables）

- 起因：用户问「我们现在的项目属于 OKR 项目吗」。结论是**不改造成 OKR**——团队按项目交付为主、项目结束进维护期，管理方式是排期抓进度，没有季度量化目标、评分与对齐流程，负责人也不熟悉 OKR。判断口径、重新评估的触发条件记在 `PROJECT_MEMORY.md` 第 7 条。
- 用户真实痛点（访谈得出）：`阶段性目标` 是带日期的里程碑，回答不了「节点要交什么、还缺什么、资料是哪个节点的」。因此做**节点交付物清单**，而不是把阶段目标升级成 O/KR。
- 设计取舍：清单**平铺**，不区分「需要/产出」方向——区分只有在上下游节点之间做依赖关联时才有意义，而 P0 明确不做跨节点依赖，否则「需要」就是把上游产出再手抄一遍。归属由 `node_id` 表达，已经回答了「哪个节点的资料」。
- 数据：Flyway V9 建 `node_deliverables`（名称、状态 `WANTED/PROVIDED`、负责人、备注、可选 `attachment_id`），并给 `node_logs.action` 追加 `DELIVERABLE_ADD/UPDATE/DELETE`；同步 `database.sql`、`demo_seed.sql`（节点 103/106/107 的 5 条示例）。
- 文件复用：不新建文件体系，清单项只关联**同一节点下未删除**的节点级附件（`attachments.owner_type='NODE'`）；预览、下载、版本、软删除、按项目校验权限全部继承。附件被删除后清单保留，读取返回 `attachmentDeleted=1`，前端标「已删除」。
- 后端：`WorkService` 内实现（与任务、日志、工时同属节点子资源，复用其 `log`/`json` 私有方法与锁顺序），新增 4 个接口 `GET/POST /nodes/{id}/deliverables`、`PUT/DELETE /deliverables/{id}`；写操作走 `requireNodeManager` 并先锁节点行；节点详情与时间线额外返回 `deliverableTotal/deliverableProvided`。
- 关闭节点口径：已完成/已取消节点**只能改状态**（补标已提供是常态），改名、改派、换文件、删除一律 409；用「字段是否真的变了」判断，避免前端整表回传时误拒。
- 不强制：清单不参与节点进度、不做完成节点前置条件，只在节点详情与时间线显示「已提供 x/y」。强制会卡住不适用项，等用一段时间再决定是否收紧。
- 前端：新增 `components/DeliverablePanel.vue`（登记复用库），接入 `NodeDetailView`；`TimelineView` 节点条显示「已提供 x/y」；`types.ts` 增加 `Deliverable` 与节点计数字段。
- 验证：后端 `mvn test` 通过（首轮 23 个单测，修复后增至 29 个）；前端 lint/typecheck/build 通过；V9 在**临时库**（`proj_timeline_v9_check`，由 `proj_timeline` 结构+数据 dump 而来）验证——建表、5 条外键、`node_logs.action` 枚举扩展均成功，并对清单 SQL 做了插入/关联查询/计数/日志写入的冒烟测试；验证后临时库已删除，未触碰 `proj_timeline` 库。
- 未做：不重新生成 `schema.d.ts`（需运行中的后端；该文件当前不被应用代码引用，见 `PROJECT_MEMORY.md`），否则需另起 58080 实例。

### 独立审核与修复（同日）

- 审核（全新子代理，只看 git diff）结论：无 Blocker，1 个 Major、7 个 Minor、6 个 Nit。
- Major 修复：`deliverableValues` 原来只要算出的负责人/关联文件非空就重新校验，导致「关联文件被软删除后，连只改状态都会被 400 拦住」，而关闭节点上文件下拉是禁用的，等于该项永远无法标「已提供」。改为**只在字段真的变了时**才校验（`before` 为空或新旧 id 不同）；停用的负责人同理，不再把纯状态更新变成 400。
- 授权顺序与并发：`updateDeliverable`/`deleteDeliverable` 改为「先按 id 取 node_id → `requireNodeManager` → 锁节点行 → 锁交付物行 → 读全量」，避免先读整行造成的 404/403 探测，也避免用锁前快照判断关闭节点规则（并发下可把旧名写回）。与 `deleteTask` 的既定范式一致。
- 幂等：完全无字段变化的更新直接返回当前行、不写 `DELIVERABLE_UPDATE`，与 `taskStatus` 在关闭节点上的幂等口径统一。
- 抽公共逻辑：新增 `common/DeliverableRules`（状态归一化、`onlyStatusChanged`、`unchanged`）并补 6 个单测、登记复用库；前端新增 `utils/member.ts` 的 `selectableMembers`，替换 `ModuleFormDialog`/`ModuleDetailView`/`NodeDetailView`/`DeliverablePanel` 四处重复 filter 并登记复用库。修掉 `DeliverableRules.status(null, null)` 因 `Set.of(...).contains(null)` 触发 NPE 的边界（改为非法值 4000）。
- 收敛：`createTask`/`updateTask`/`deleteTask` 三处内联的关闭节点判断回填 `requireNodeOpen`；`taskStatus` 因有幂等分支保留内联并注释原因。`node()` 内嵌清单改用不重复鉴权的 `listDeliverables`，省两次查询。
- 文档：接口文档 §3.8 补 `sortOrder` 与日志字段措辞、§5 页面映射补 #60-#63；需求文档补排序与「关闭节点不能换文件/改备注/改排序」；`docs/部署与运维.md` Flyway 版本改 V9 并补 V9 回退步骤；`demo_seed.sql` 固定 `created_at`；前端时间线文案改为「已提供 x/y」。
- 端到端验证（真实数据库 + 真实接口）：把 `proj_timeline` dump 到临时库 `proj_timeline_e2e`，用 `SPRING_DATASOURCE_URL` 指向它、58081 启动后端，Flyway 自动把 V8→V9；15 项断言全部通过——新增、非法状态 400、时间线计数、标已提供、无变更幂等且不写日志、跨节点附件 400、已完成节点新增/删除 409、已完成节点只改状态 200、改名 409、VIEWER 写 403 / 读 200、删除后计数回落。另单独回归 Major：关联文件软删除后仅更新状态返回 200 且列表返回 `attachmentDeleted=1`（修复前为 400）。验证后临时库、临时文件与 58081 实例均已清理，未触碰 `proj_timeline` 库。
- 复验：`mvn test` 29 个单测通过（含新增 `DeliverableRulesTest` 6 个）；前端 lint/typecheck/build 通过。
- 复审结论：通过（复审子代理原话：「通过（无遗留 Blocker/Major）」）；复审另指出 1 条显示回归——关闭节点编辑时因跳过 `loadFiles` 导致关联文件下拉显示裸 id，已改为只跳过新建场景，并复跑 lint/typecheck/build。

## 阶段性目标量化指标（2026-10-22，feature/stage-target-metric）

- 起因：P0 交付物上线后，访谈里勾选的痛点「季度目标达成了多少（要量化数字）」仍没有落点；但已确认不做 OKR。折中方案是给阶段性目标加**可选**量化指标，不引入 O/KR、周期、评分与对齐。
- 数据：Flyway V10 给 `project_stage_targets` 加四个可空列（`metric_name/metric_unit/metric_target/metric_current`）。四列全空 = 原来的日期型里程碑，老数据不需要任何处理，向后兼容。
- 口径：有指标时 `metric_name` 与 `metric_target` 必填、`metric_target > 0`、`metric_current` 缺省 0 且不得为负；`progress = 当前值 ÷ 目标值`，四舍五入后夹 0–100，超额按 100 显示。进度读取时派生、不落库，规则集中在 `ProgressRules.metricProgress`（已登记复用库，补 3 组单测）。
- 兼容：编辑目标时若请求体完全不出现四个指标字段，保留原指标（旧前端缓存只传名称/日期时不会静默清空）；显式把四个字段都传 `null` 才清空。
- 接口：没有新增接口，仍是 `#47`/`#48`；请求体扩展 4 个可选字段，响应在有指标时多一个 `progress`（无指标时因全局 `non_null` 策略省略该键），接口总数仍为 63。
- 前端：项目设置的阶段目标表新增「量化指标」「达成度」两列，对话框加可选指标区（勾选后才填）；时间线阶段目标标签显示「达成 x%」；不填指标时行为与之前完全一致。
- 边界：指标只做展示与复盘参考，不参与项目/模块/节点进度聚合、不进周报；也不做“目标挂节点自动派生”（留待确有需要再加）。
- 回滚：停服回退到 V9 应用版本后 `ALTER TABLE project_stage_targets DROP COLUMN metric_name, DROP COLUMN metric_unit, DROP COLUMN metric_target, DROP COLUMN metric_current`；会丢失已填的指标值，其余目标字段不受影响，无需清理磁盘文件。
- 验证：后端 `mvn test` 33 个单测通过（`ProgressRulesTest` 新增 3 组指标用例）；前端 lint/typecheck/build 通过；临时库端到端（`proj_timeline` dump 到 `proj_timeline_metric_check`，58082 起后端，Flyway 自动 V9→V10，`flyway_schema_history` 与 `project_stage_targets` 列均已确认）12 项断言全过——建带指标目标 `1/3→33%`、达成 `3/3→100%`、超额 `5/3→100%`、缺目标值/目标值 0/负当前值均 400、纯日期目标 `progress=null`、四字段传 null 可清回 `null`、VIEWER 写入 403、时间线带出 `progress`、删除清理。验证后临时库、临时文件与 58082 实例均已清理。
- 独立审核（全新子代理）：通过，无 Blocker/Major；提 5 条 Minor、10 条 Nit。已修：`metricProgress` 改为先比较再相除（超大比值曾因 `intValue()` 溢出算出 0%）；补 `DECIMAL(12,2)` 的数值上限与小数位校验（越界会变成 409、`0.001` 会被数据库取整成 0）；接口文档 #7 与 §3.7 补指标字段与「无指标时省略 progress」；`PROJECT_MEMORY` 单测数；边界用例。另把编辑语义收紧为「请求体完全不出现指标字段＝保留原值」，旧前端缓存只传名称/日期时不会静默清空指标——用临时库手工验证：只传 name/targetDate 的 PUT 保留 `metricTarget=3.00`、`progress=33`，显式四个 null 的 PUT 清空成功；临时库与 58083 实例已清理。

## 模块变更申请（2026-10-22，feature/module-change-request）

- 起因：用户最早描述的权限诉求——「项目成员只能进自己参与的项目，管理自己负责的模块，改别人的模块需要申请」。这是权限缺口，不是新概念，所以按最小闭环做。
- 范围（已确认）：只覆盖模块的**名称 / 描述 / 负责人**；只 PM 批；通过后**自动生效**；新增「待审批 / 审批结果」两类站内通知。
- 数据：Flyway V11 建 `module_change_requests`，用 `pending_module_id` 生成列 + 唯一键保证同一模块同时只有一个待审批申请；`notifications.type` 扩到 7 类（原 5 类末尾追加）。
- 后端：`ChangeRequestService` 负责提交、列表可见性、审批、撤回。提交要求项目成员且非 VIEWER，已有编辑权限（PM/管理员/模块负责人）返回 409；审批与改模块同一事务，审批前重新校验负责人仍可指派；驳回必须填原因；撤回仅申请人本人且仅待审批。
- 通知：抽 `NotificationService` 作为唯一写入口，`WorkService.notifyUser` 与 `ReportingService` 周报发布改为调用它，避免出现第三份 `INSERT INTO notifications`。
- 前端：新增 `ChangeRequestDialog`（模块页，无编辑权限的成员可见）；项目设置新增「模块变更申请」表——PM 可通过/驳回，申请人可撤回，状态与审批意见可见；`types.ts` 增加 `ChangeRequest`。
- 验证：后端 33 个单测、前端 lint/typecheck/build 通过；空库起后端 Flyway 一次跑完 V1–V11，导入 `demo_seed` 后在临时库跑 10 项断言全过——成员提交、同模块重复 409、模块负责人自提 409、列表可见性（PM 全部 / 成员仅自己）、通过即改模块、申请人收到 `CHANGE_REQUEST_DECIDED`、驳回不填原因 400、仅申请人可撤回（PM 撤回 403）、内容无变化 400、VIEWER 提交 403 查询 200。临时库与 58084 实例已清理，未触碰 `proj_timeline`。
- 未做：不支持批量审批；已通过的申请不能“撤回”（模块已改，只能再提一个新申请改回）；申请人提交时不通知被申请模块的负责人。
- 回滚：停服回退到 V10 应用版本后，先 DELETE FROM notifications WHERE type IN ('CHANGE_REQUEST_SUBMITTED','CHANGE_REQUEST_DECIDED')，再把 
otifications.type 的 ENUM 改回 V1 的 5 个值，最后 DROP TABLE module_change_requests（先删通知，否则缩枚举会失败或截断）。
### 独立审核与修复（同日）

- 审核（全新子代理，只读）结论：需修复后通过；1 个 Major + 11 Minor + 15 Nit。已实跑后端 33 单测与前端 lint/typecheck/build。
- Major（已修）：V11 的 `fk_request_module` 是 RESTRICT，而模块是物理删除——模块一旦有申请记录（含已驳回/撤回）就永远删不掉，返回 409「数据约束冲突」。`deleteModule` 改为：锁模块行 → 有待审批申请先返回明确 409 → 同事务删除该模块的申请记录 → 再软删模块文档、删模块；并给 `module_id` 补显式索引。
- 加锁顺序：审批改为「模块行 → 申请行」，与 `deleteModule` 同向，避免与删模块互等。
- 并发提示：唯一键兜底现在 catch `DuplicateKeyException` 转成「该模块已有待审批的变更申请」，不再暴露「数据约束冲突」。
- 通知复用：`NotificationService` 增加 `notifyProjectPm`，`WorkService.notifyPm` 与 `ChangeRequestService.create` 都改用它，查 PM 的 SQL 只剩一份。
- 审批参数：`approved` 只接受 JSON 布尔，`{"approved":1}`/`"yes"` 不再被 `Boolean.valueOf` 静默当成驳回。
- 前端：归档项目隐藏通过/驳回/撤回；提交成功后模块页显示「变更申请待审批」；设置页文案改为指向模块页入口；状态映射改成 `Record<ChangeRequestStatus, …>`；通知中心用 `notificationLabel` 显示中文类型，不再露出英文枚举。
- 文档：接口文档修「同日待审批」笔误、补归档语义与页面映射去重；需求文档补 7 类通知、ER 图与实体清单、权限矩阵「撤回」行；`PROJECT_MEMORY` 数字改 67 接口 / 16 表；演示数据补一条 `CHANGE_REQUEST_SUBMITTED` 通知；本段补回滚步骤。`schema.d.ts` 用运行中的 OpenAPI 重新生成（含 4 个 change-request 路径）。
- 复验：后端 33 单测、前端 lint/typecheck/build 全过；临时库与 58085 实例已清理。

## 工作项模型与缺陷路由（2026-10-20，feature/work-item-model）

- 背景：用户提出「模块按功能分，节点到底该叫什么、测试/维护/bug 修复放哪里」。讨论后确认：模块只做功能划分；节点概念升级为**工作项**；跨模块的测试、维护、缺陷修复、上线保障放到**项目级工作项**（`nodes.module_id` 为空），不再建“测试模块/维护模块”。
- 模型：项目 → 模块 → 工作项 → 任务，另加项目级工作项。工作项类型 `FEATURE/TEST/MAINTENANCE/BUGFIX/OTHER`；任务类型 `FEATURE/FIX/BUG/TEST/OTHER`，并可用 `related_node_id` 关联原工作项。UI 统一把“节点”叫“工作项”，数据库/API 继续用 `node`。
- 数据：Flyway V12 让 `nodes.module_id` 可空、增加 `nodes.type`；给 `tasks` 增加 `kind`、`related_node_id`（含索引与外键）。已在临时库按 V1→V12 顺序验证复合外键下 `module_id` 可空，并验证项目级工作项 + 关联任务的插入；主库重启后自动应用 V12。
- 后端：`PermissionService` 改用 `LEFT JOIN modules`，项目级工作项由 PM/ADMIN 或工作项负责人管理；`createNode` 的 `moduleId` 可空，空时要求 `requireProjectManager`；`updateNode` 支持改类型；时间线拆出 `projectWorkItems`（模块节点不再包含项目级工作项）；任务列表/详情返回 `kind`、`relatedNodeId`、`relatedNodeName`；新增 `POST /projects/{id}/bugs`（#68），按“原工作项进行中→原工作项；否则→当前进行中的项目级 BUGFIX 工作项”路由，任务类型固定 `BUG`，执行人=落点工作项负责人，并复用 `NotificationService` 发 `TASK_ASSIGN`。
- 前端：新增 `WorkItemFormDialog`（模块级/项目级新建与编辑共用）和 `BugReportDialog`；时间线增加“项目级工作项”泳道，模块视图增加项目级工作项区块；任务弹窗/表格/详情增加类型与关联工作项，任务区支持按类型筛选；节点/模块/看板/周报/负载/文档等文案统一改为“工作项”；新增 `utils/workItem.ts` 与任务类型常量并登记复用库。
- 接口：新增 #68 `POST /projects/{id}/bugs`，OpenAPI 68 个操作；`schema.d.ts` 从运行中的 OpenAPI 重新生成。
- 权限：模块工作项仍由模块负责人/PM 管理；项目级工作项由 PM/ADMIN 创建，负责人可为任意有效成员；成员提缺陷只允许项目成员（非 VIEWER），提交人不能指定执行人/状态/计划人天，任务建好后只有工作项负责人/模块负责人/PM/ADMIN 能编辑、改派、删除。
- 验证：后端 33 个单测通过；前端 lint/typecheck/build 通过；临时库 pt_verify_wi（已删除）18 项断言通过——进行中工作项提缺陷落到原工作项（kind BUG、负责人=工作项负责人、关联原工作项）、DONE 工作项且无 BUGFIX 工作项返回 409、创建项目级 BUGFIX（module 为空）、开启后 DONE 工作项的缺陷与无关联缺陷都落到该 BUGFIX、VIEWER 403、成员编辑/删除缺陷任务 403、模块 TEST 工作项可创建、时间线 `projectWorkItems` 只含项目级且模块节点不含项目级、任务 kind/related 创建与更新、`relatedNodeName` 回传。主库 V12 应用后 Playwright 5175 实测：项目级泳道/类型标签/面包屑、模块视图项目级区块、任务弹窗类型/关联字段、成员提缺陷成功提示“已提交到「订单接口开发」”、缺陷任务可见，无 console 错误；测试数据已清理，演示库恢复 6 条任务、无项目级工作项残留。
- 已知未做：项目级工作项暂无删除接口（工作项本身一直不支持删除）；提缺陷暂不支持提交人直接上传附件（任务附件权限仍归落点工作项负责人/管理者）；不做重复缺陷合并、严重程度、提交人通知；缺陷路由依赖数据库状态，暂无 Spring 集成测试（用临时库端到端覆盖）；`openBugfixWorkItem` 的 `FOR UPDATE` 没有覆盖索引（补索引走 V13）；NodeDetail 每次多拉一次 timeline 供关联工作项下拉。
- 独立审核（子代理）结论：修复后合并，无 Blocker；1 个 Major、若干 Minor/Nit。Major：
  1. ADMIN 非项目成员新建项目级工作项时默认负责人填成自己 → 前端改为从成员列表取项目 PM 作默认负责人；
  2. `WorkItemFormDialog` 的编辑分支不可达 → NodeDetail 增加「编辑工作项」入口，接入 `:work-item` 与 `PUT /nodes/{id}`。
- 同时修复：需求/开发文档“不做 Bug 管理”与 F4.1 冲突、需求权限矩阵项目级工作项负责人权限、名称统一 ≤200 校验、`ownerId/assigneeId` 的 0 归一为 null、删除未使用的 `requiredLong`、demo_seed 误替换文案、接口设计 4.3 负责人说明、时间线/模块视图 `active` 严格判断、编辑按钮等 `node` 加载后再显示。
- 复审结论：可以合并（无 Blocker/Major）；V12 保持未改写，主库 Flyway 校验通过。
- 回滚：停服回退到 V11 应用版本后，先删除 `related_node_id` 外键与索引、`tasks.kind`、`nodes.type`，再把 `nodes.module_id` 改回 `NOT NULL`；项目级工作项数据需先迁移到某个模块或删除，否则回退会失败。

## 用户体验走查（2026-10-26）

- 用户反馈整体繁琐、目的不清晰、操作流程不明确。本轮按用户工作目的诊断，未进行功能重构。
- 已先读项目记忆、复用库、需求与相关界面/权限源码；使用真实本地前后端，以演示 PM、执行成员、VIEWER 体验主要路径。在默认约 929px 和 1440px 宽度检查时间线、任务页面与表单。
- 浏览器覆盖项目总览、时间线、设置、模块列表/详情、工作项详情、任务详情/看板、周报、人员负载、通知与提缺陷表单。项目文档、创建项目后的跳转、风险与缺陷分流通过源码核对；未提交业务写操作。
- 明确发现：`App.vue` 用 `route.params.id` 作项目 ID，工作项页生成错误项目链接，模块详情则丢失项目侧栏；时间线固定同一高度导致条块遮挡且无日期轴；普通成员缺少“我的任务”，却能看到部分管理按钮；延期说明没有前端填写入口，受阻提交固定说明；任务表单一次展开 9 个字段，看板无法打开任务详情。
- 新增 [用户体验走查与简化建议](docs/用户体验走查与简化建议.md)，记录可复现问题、证据边界、角色路径和三批实施建议；项目记忆登记此次反馈，未把建议写成已确认产品决定。
- 环境：原先没有 5173/58080 服务监听，为体验启动现有 Vite 与后端 jar；健康 `UP`、前端 HTTP 200。本次关闭 Flyway 自动迁移，未导入种子、未改数据库。演示排期已过期，不把延期数量作为缺陷依据。
- 验证范围为浏览器阅读/导航/表单展开与源码核对；仅文档变更，未运行 Maven/lint/typecheck/build，未提交或推送。后续实现仍需按功能分支、独立审核与角色路径验证流程执行。

## 体验改善设计与静态原型（2026-10-27）

- 用户明确要求“先设计好改善文档和改善的原型图，先不写代码”。本轮范围为设计交付，没有修改前后端、接口生成类型或数据库迁移，也没有进入功能实现/发布流程。
- 新增 `docs/体验改善设计方案-v1.md`：产品目的、全局与项目导航、8 条使用流程、关键页面字段与交互、角色/生命周期矩阵、日期统计、错误/空状态、响应式与后续验收；新增 `prototype/ux-v1/` 图册与 PNG 静态原型，生成提示词一并保存。
- 原型统一用 2026-10-27 示例业务日期；商城示例 6 个工作项按既有口径得到 33%，订单工作项 3/6 个任务为 50%，个人任务列表跨项目 4 项。示例不导入现有数据库。
- 设计延续现有层级、项目级工作项、阶段目标归属、模块无阶段日期、自动进度、交付物非门槛、历史周报快照与 sessionStorage 约定。任务表单折叠补充项，个人执行与项目管理入口按权限分别呈现。
- 补充记录模块自身编辑的契约冲突：项目记忆/申请服务认为模块负责人可直接编辑，`ProjectService.updateModule`/接口表/当前 UI 则仅 PM；方案建议按已确认决定统一，单独作为实现前的契约对齐事项，未暗中修改权限。
- 视觉验证逐张检查中文、任务数/进度、日期与阶段目标位置；发现生成图字数限制、背景示例数据和日期刻度偏差后采用内置 image_gen 定向修订。P06 最终按统一日期数据从空白画布精确绘制，验证 28 日线性映射与 6 条计划条，避免直接采用生成图中不准确的条块比例。这里只验证设计资产及文档一致性，不将图片当成可运行页面或业务测试证据。
- 交付检查：22 个本地文档/图片引用无缺失，最终 8 张 PNG 均可解码，`git diff --check` 通过，前后端目录无本轮改动。图册包含最终选用资产、生成/修订提示词和设计校对记录；移动端目前只有适配规格，静态图不含可点击交互。


## 2026-10-27 · 按已批准体验方案实施

- 用户在完成文档/静态原型评审后明确要求“按照这个方案进行改动”。从最新 develop 建立 feature/experience-improvements；依照 docs/体验改善实施计划.md 冻结共享接口并分配隔离工作树，逐项集成。
- 完成我的工作/项目概览、工作项统一创建、任务抽屉和简表、固定项目导航、独立日期行时间线、周报与设置分签、缺陷预判/回执、通知与负载明细。保留 sessionStorage、业务 Clock、原实体和进度规则。
- 新增 5 个读取接口（OpenAPI 共 73 个）；模块负责人可直接编辑名称/描述/负责人；新工作台在 SQL 内过滤分页，USER 不泄露非成员项目/人员；新旧路由兼容。
- 验证：Maven package 55 项测试通过；前端 lint/typecheck/build 通过；Playwright 15 项角色/任务/草稿/分页/周报回归通过。从运行中的最终后端生成 schema.d.ts。
- 使用明确命名的本机隔离 MySQL 库运行真实 HTTP，包括权限/范围/状态冲突/完成门槛/缺陷/周报/归档/负载与附件归属。无头 Chromium 真实页面检查与 4 张截图完成，未发现运行异常。截图与详细证据见 docs/体验改善验收/README.md。
- 独立审核使用全新上下文，发现并复核修复 5 项 P2：本周计划展开漏 DONE、权限变化隐藏草稿、关闭项受阻计入当前风险、周报请求中切周串写、末页收缩后假空列表。当前无未修复 P1/P2。
- 无新迁移、无 DDL/种子修改、未改 V1—V12。测试数据只写隔离库。文档/复用登记及当前记忆已同步。
- 已知边界：现有 Element Plus 主包 >500kB 警告保留；只验证 Chromium，Firefox/Safari、真实团队长期可用性研究未覆盖。早期设计中的“暂不写代码”记录属于前一阶段，不覆盖本次明确实施授权。

- 交付运行检查：临时测试库和 58082/5175 测试服务已清理；新版后端 58080 健康 UP，前端 5173 HTTP 200，使用原本机数据库。

- 独立最终审核通过后，功能分支以合并提交 `31d38bc` 集成并推送 develop；main 未变。已删除远端/本地 feature/experience-improvements 及本轮三个工作分支，移除隔离工作树，工作区干净。


## 2026-10-27 · 修复新建模块不显示

- 用户反馈新建模块未显示。定位 WorkItemsView 的 groups 无条件按 nodes.length 隐藏空模块；刷新已成功，数据无需重建。
- 从最新 develop 的 9eeaa9d 建立 feature/show-empty-modules。默认列表及仅所属位置筛选保留真实空模块分组；按工作项内容/负责人/状态/风险/管理范围筛选仍只保留匹配分组。空模块可进入工作页，并按原职务/归档限制新建工作项；只有取消历史时使用准确空态，不显示虚假“项目还没有工作项”。
- 先用浏览器复现创建成功、关闭管理弹窗后主列表没有模块，再修复。新增4项回归覆盖创建→立即显示→新建工作项预填→刷新→模块工作页、筛选、VIEWER与归档；全套19项通过。
- 前端 lint/typecheck/build 通过；git diff --check 通过。后端、API、数据库及迁移均未变，不重跑后端测试。复用库、当前记忆、需求与设计规格已同步。
- 用户现有 Vite 5173 返回200，页面源码已热更新包含修复；无需重启后端。独立审核通过（无 P1/P2），已以 `33b70ba` 合并推送 develop，功能分支已清理。


## 2026-10-27 · 工作项作为最小功能交付单位

- 用户澄清工作项是模块下小功能，只需交图/文档并跟进后续Bug，随后明确授权更新。新契约覆盖旧默认子任务和任务完成率决定；见docs/功能交付模型实施计划.md。
- 从最新develop建立feature/feature-delivery，冻结类型/权限/接口后，三份隔离工作树分别实现后端、详情和工作台，逐项集成。功能页默认说明/资料/Bug/活动记录，旧任务与附件保留历史；我的工作与人员负载改为功能/Bug责任；其余项目视图显示已交付x/y。
- Bug复用原tasks.kind=BUG及记录/附件；已交付功能可继续报告、修复，来源跨项目不追溯，取消/归档/VIEWER受限。功能由负责人确认，资料/Bug/旧任务不推算进度或自动阻断。原API和已发布周报快照保留兼容，新增两个工作台读取，共75个API。
- 集成验证：Maven package71项全通过；前端lint/typecheck/build通过；Playwright29项全通过。最终运行后端生成schema。独立MySQL/真实HTTP验证交付与历史、Bug来源/权限/状态/快照；Chromium实际上传资料、交付后报告Bug并保存修复记录，4张截图已检查。
- 独立审核2项P2均修复：旧createTask Bug统一报告来源，普通历史任务不可转Bug；关闭项当前风险展示统一hasWorkItemRisk，底层受阻历史保留。后端及浏览器回归已增加。
- 无迁移/DDL/种子变更，测试数据仅写明确隔离库。用户原库新版58080健康UP，5173热更新。详细证据与边界见docs/功能交付验收/README.md；当前仍有既有主包500kB警告，Firefox/Safari、Docker与长期用户研究未覆盖。

- 最终提交独立复核通过（6800060功能代码，无剩余P1/P2）；修正记忆中一处旧接口数字。隔离库与58082/5175服务已删除，三个实现工作树及依赖链接安全回收，主目录依赖与用户库保留。

- 最终独立审核通过的 `3f4ce1e` 已通过合并提交 `e24af82` 集成develop；与验收代码一致，main未发布。测试库、测试服务和实现工作树已回收，用户新版服务保留运行。

## 2026-10-27 · 局域网访问（本地试用服务）

- 现象：其他机器用 `http://<本机IP>:5173` 访问被拒绝。排查发现试用中的 Vite 是以 `--host 127.0.0.1 --port 5173 --strictPort` 启动的，只监听回环地址；后端 58080 已监听全网卡、`/actuator/health` 正常，所以只需改前端监听地址。
- 改动：`frontend/vite.config.ts` 增加 `server.host: true` 与 `strictPort`（保留原有 `/api`、`/actuator` 代理到 58080），并把旧 `--host 127.0.0.1` 进程换成不带该参数的新进程；文档同步 `README.md`、`docs/部署与运维.md`（新增「局域网访问」小节，含防火墙排查与 `New-NetFirewallRule` 命令）、`PROJECT_MEMORY.md`。
- 验证：`npm --prefix frontend run lint` 与 `build` 通过（仅既有 500kB 分包警告）；重启后 5173 监听 `::`（等价 0.0.0.0），`http://192.168.0.18:5173/` 返回 200、`/actuator` 代理 200、`/api` 代理 401（未登录，符合预期）。本机网络配置文件为「专用」，防火墙已有 node.exe（v24.9.0）入站放行；未从真实第二台机器联调，若仍被拒按文档核对防火墙。
- 独立审核（新会话）确认无 P1，并独立复现：5173 监听 `::`，LAN 页面/模块/HMR（`ws://192.168.0.18:5173/?token=…`）/`/api`/`/actuator` 全通；Vite 7 `allowedHosts` 默认放行 IP 字面量、拦主机名（403）；`playwright.config.ts` 用 `--host 127.0.0.1 --port 41731` 覆盖，e2e 仍隔离在回环。按审核建议补齐文档：代理默认端口 58080 与后端默认 8080 的口径差异（需 `API_PROXY_TARGET`）、多网卡选 IP、主机名需登记 `allowedHosts`、`strictPort` 报错处理、防火墙按 `Get-NetConnectionProfile` 确认类别，并明确 dev server 仅限可信内网。
- 服务以独立进程方式启动（`Start-Process` 脱离会话，日志 `.tmp/vite-dev.log`，`.tmp` 已在 `.gitignore`），避免会话结束带走开发服务。

## 2026-10-28 · 恢复独立模块入口

- 用户发现“模块消失”。只读检查原数据库仍有 12 条模块记录；实际原因是此前 `/projects/:id/modules` 直接复用工作项页，顶部只显示“工作项”，模块管理藏在弹窗，项目概览也不列模块。
- 从最新 develop 建立 `feature/restore-modules-navigation`。恢复顶部“模块”标签和独立模块卡片页；项目概览直接展示模块、负责人及交付数；模块详情的面包屑和返回动作指向模块列表；工作项页保留按模块分组与空模块可见，并提供返回模块列表的入口。
- 新建模块复用原 `ModuleFormDialog`，默认负责人为 PM；未新增 API、数据表或迁移，现有项目/模块/工作项关系保持不变。
- 验证：前端 lint/typecheck/build 通过；完整 Playwright 31 项通过（含新建空模块、刷新、概览入口、模块导航、VIEWER/归档、工作项筛选与 320px 页面宽度）；`git diff --check` 通过。5173 前端页面与新版模块源码均返回 200，58080 健康接口返回 200。后端未改动，不重跑 Maven。
- 独立审核发现 320px 视口模块卡片最小宽度会导致横向溢出，已改为随可用宽度收缩并针对窄屏加回归。审核还指出需求文档遗留的旧任务完成率公式，与现行契约矛盾，已同步修正。
- 最终独立复核 `d410618` 相对 develop 无剩余可操作问题，可合并；审核环境缺少 Chromium 可执行文件，浏览器 31 项结果由主工作区执行，审核者核对了结果和源码。
- 已审核功能以 `859577a` 保留合并提交集成 develop；合并后的 frontend 与受审功能分支内容一致，main 不变。

## 2026-10-28 · 进展记录改为命名的 Markdown 文件

- 用户要求：修复区的编辑区兼容 Markdown；附件可直接粘贴到对应位置，图片内联预览、文件以超链接占位点击查看；粘贴的文件同时出现在附件区；编辑内容保存为可命名的 `.md` 文件并在“进展记录”展示，一个任务可有多份。
- 从最新 develop 建立 `feature/markdown-progress-records`。数据层扩展现有 `task_notes`（Flyway V13）：新增 `title`（默认「进展记录.md」，记录名即文件名），`content` 扩为 `MEDIUMTEXT` 保存 Markdown；不新建表、不改附件表，粘贴文件仍是普通 `TASK` 附件，新增分类 `TASK_RECORD`「进展记录附件」。
- 后端 `taskNotes/addTaskNote` 返回并保存 `title`：≤120 字，自动补 `.md`，拒绝 `\ / : * ? " < > |` 与控制字符；正文 ≤20000 字、不能为空，默认名「进展记录.md」。权限、归档、删除与草稿保护沿用原记录规则。
- 前端新增 `utils/markdown.ts`（`markdown-it`，`html:false`，`attachment:{id}` 占位渲染）、`MarkdownView.vue`（Blob 内联图片、`.md-file` 点击预览/下载）、`MarkdownEditor.vue`（工具条、编辑/预览、粘贴/拖入即上传并插入占位），`TaskDrawer.vue` 改为“记录名称 + Markdown 编辑区 + 保存记录”，记录列表按文件名展示并可下载 `.md`；粘贴后刷新附件页签，全局 `.markdown-body` 承载排版。
- 验证：Maven 72 项通过；前端 lint/typecheck/build 通过；Playwright 32 项通过，新增「保存为命名 .md + 粘贴截图进正文与附件区」；在隔离库 `proj_timeline_mdnote_verify` 执行 V1–V13 迁移并真实 HTTP 验证上传、保存/读取、默认文件名与长度/字符校验，之后删除测试库、停止临时服务。用户正在运行的 58080 后端（IntelliJ 启动）已停止，改用 `mvn spring-boot:run` 后台运行；V13 已应用到本机 `proj_timeline`（迁移前 0 条记录），健康 UP、OpenAPI 75 个操作，5173 页面 200、`/api` 代理 401。
- 兼容与回滚：V13 只加列/扩列，旧记录标题取默认值、正文原样保留；回滚需删除 `title` 列并把 `content` 收回 `VARCHAR(2000)`，仅在无超长 Markdown 记录时可执行（旧纯文本记录均 ≤2000 字）。MySQL 8 把 `VARCHAR(2000)` 扩为 `MEDIUMTEXT` 会 COPY 重建表并短暂写锁；本机表 0 行瞬时完成，生产大表执行前需备份并选择低峰或在线变更工具。
- 待办：无。独立审核（首轮 + 增量复审，均只读、新上下文）结论“可合并”，无 P1/P2；功能提交 `12b127c` 已以合并提交 `d02d578` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。审核遗留的 P3 已记录：粘贴即上传的孤儿附件、预览态粘贴/非文件拖放、外部图片追踪像素、记录全文无分页、历史快照文档措辞。用户库在重启时已由 Flyway 自动应用 V13（迁移前 0 条记录）。

## 2026-10-28 · 进展记录编辑体验补强

- 用户回复“继续”。从最新 develop 建立 `feature/markdown-record-polish`，处理上轮审核的 P3 中与编辑区直接相关的项：
  - 编辑区新增「本次上传」附件列表，保存前可逐个移除；移除调用 `DELETE /attachments/{id}` 软删除该任务附件，并从正文去掉全部 `attachment:{id}` 占位，父组件同步任务附件列表与「附件」页签。
  - 粘贴事件提升到编辑区容器：焦点在编辑区内时，预览态粘贴自动切回编辑再上传并插入占位；拖放仅在剪贴板含文件时 `preventDefault`，非文件拖放不再被拦截。
  - 外链图片增加 `referrerpolicy="no-referrer"`，减少向第三方泄露来源页面地址；未开放原始 HTML、未新增服务端接口。
- 新增两条 e2e：粘贴附件保存前移除（断言 `DELETE /attachments/{id}`、占位消失、保存正文为移除后剩余内容且不含占位；覆盖文件名含 `[ ]` 的转义与非图片链接）、预览态粘贴切回编辑并插入占位。
- 复审发现移除正则对含 `[`/`]` 的文件名失配（附件已删但占位残留），已改为转义感知正则并去掉全局换行折叠；同时补充保存中粘贴提示、移除按钮跟随 `canUpload` 灰化，并把预览态粘贴的文档口径限定为“焦点在编辑区内时”。
- 再编辑轮复审指出：上传在途时切换编辑/记录会因重建编辑器丢失“本次上传”占位，已让 `MarkdownEditor` 向上暴露在途上传数并计入抽屉 `pending`，期间禁止切换记录、保存和关闭；新增 e2e 覆盖。
- 验证：Maven 72 项通过；前端 lint/typecheck/build 通过；Playwright 34 项通过（31.6s）；`git diff --check` 通过。本轮无后端、接口、迁移或数据库变更，58080/5173 服务保持运行。
- 最终复审确认 P2 已消除、无剩余 P1/P2，可合并；按复审建议把“移除后保存”的断言改为不覆盖正文，直接断言保存内容为移除后的剩余文本。
- 已完成：功能提交 `ef30f2b`、`13d84b7`、`0d032ae` 以合并提交 `6b869cb` 集成 develop 并推送 `origin/develop`；功能分支已删除，工作树干净。

## 2026-10-28 · 进展记录支持再编辑

- 用户要求“保存的文档要有再编辑的功能”。从最新 develop 建立 `feature/editable-progress-records`；Flyway V14 给 `task_notes` 增加 `updated_by`/`updated_at`（最后编辑人/时间，FK users），未编辑过的旧记录保持 NULL。
- 后端新增 `PUT /task-notes/{id}`（OpenAPI 75 → 76）：作者本人或任务管理者可原地更新标题与正文，校验口径与新建一致；归档、VIEWER、非成员拒绝；更新不新增记录、不写 `node_logs`；与删任务同样先锁工作项串行。
- 前端记录列表增加「编辑」：把标题/正文带回编辑区，按钮变为「保存修改」并出现「取消编辑」，脏检查对比原值；保存后刷新记录并显示「编辑于 时间 · 人」；`MarkdownEditor` 增加 `attachments` 属性，编辑旧记录时预览能解析已有附件。
- 验证：Maven 73 项、前端 lint/typecheck/build、Playwright 37 项（新增再编辑、编辑中关闭草稿提示、上传在途暂停编辑）通过；隔离库执行 V1–V14 迁移并真实 HTTP 验证创建/编辑/读取、`updatedBy/updatedAt` 与长度/文件名校验，另验证 assignee 非作者编辑 403、工作项负责人成功、VIEWER 403；用户库已应用 V14，OpenAPI 76 并重新生成 `schema.d.ts`，58080 健康 UP、5173 页面 200。
- 已完成：独立审核两轮（首轮 `bb3b91d`、增量复审 `f3296e4`，均只读新上下文）均“可合并”、无 P1/P2；最终提交 `89fbd59` 以合并提交 `bfde145` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。58080 后端已重启到最终代码，V14 已应用（Flyway 报告 up to date），OpenAPI 76、5173 页面 200。
- 兼容与回滚：V14 只加两个可空列与一个外键，旧记录保持 NULL、不丢数据；回滚按 `ALTER TABLE task_notes DROP FOREIGN KEY fk_task_notes_updated_by;` 再 `DROP COLUMN updated_at, DROP COLUMN updated_by;`。MySQL DDL 自动提交，两条 ALTER 不具原子性；生产执行前先备份，若第二条加 FK 失败需按上述语句清理中间态后重试。

## 2026-10-28 · 编辑区实时预览

- 用户反馈：编辑区只显示 `![功能流程图.png](attachment:5)` 这样的源码，希望图片在编辑区直接预览；文件不需要一直预览，默认显示文件名，点击才查看全文。
- 从最新 develop 建立 `feature/live-markdown-preview`。`MarkdownEditor` 的「编辑」态改为左右分栏：左侧 Markdown 源码，右侧实时预览；预览中图片内联显示，文件只呈现文件名链接、点击查看/下载；640px 以下自动上下堆叠。输入做 200ms 防抖，避免逐键重渲染。
- `MarkdownView` 的图片 Blob URL 改为按附件 id 缓存到组件卸载，实时预览输入时不再重复请求和闪烁；图片超 20MB 或非图片附件仍降级为文件名链接。
- e2e 夹具改为 240×120 PNG（可见图形），新增断言：编辑区实时预览出现图片、PDF 只显示文件名链接、保存后记录图片 `naturalWidth=240`。
- 验证：前端 lint/typecheck/build、Playwright 37 项通过；本轮无后端、接口、迁移或数据库变更，58080/5173 服务保持运行。
- 审核通过；按复核建议补：同实例并发取图时复用已写入缓存并释放竞态 URL、首屏实时预览同步初始化、390px 下实时预览可见且无横向溢出、PDF 只显示文件名不内联。
- 已完成：独立审核“可合并”、无 P1/P2；提交 `e54564e`、`bb4b708`、`425e164` 以合并提交 `dbcc361` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。前端由 Vite 热更新，后端无改动、无需重启。

## 2026-10-28 · 放大编辑区

- 用户反馈编辑区域太小。从 develop 建立 `feature/editor-sizing`：任务抽屉宽度由 760 提升到 960（`min(960px,100vw)`，并用全局 `.el-drawer` 的 `max-width:100vw` 防止缩窗溢出）。
- `MarkdownEditor` 分栏比例改为源码 3 : 预览 2；编辑区最小高度 min(360px, 52vh)、最大 52vh，textarea 可手动纵向拖拽放大；实时预览同高。矮视口下最小高度自动收敛，避免 1366×768 等屏幕编辑区高于可视区。
- 用容器查询按**编辑区自身宽度**切换：<780px 上下堆叠（不依赖视口，侧栏/抽屉宽度变化或未来调宽都能正确响应）；≤640px 进一步压缩高度。精简提示文案，减少纵向占用。
- 验证：lint/typecheck/build、Playwright 37 项通过（390px 用例新增断言编辑区实际为单列）；无后端/接口/迁移变更，58080/5173 运行。
- 审核通过（无 P1/P2）；按复核建议把最小高度改为 `min(360px, 52vh)` 并补窄屏单列断言。
- 已完成：提交 `72fd4f8`、`e7600e1` 以合并提交 `b533c46` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。前端 Vite 热更新，后端无改动。

## 2026-10-28 · 单栏所见即所得编辑区

- 用户要求不再分编辑区和预览区，直接编辑就按 Markdown 效果展示。从 develop 建立 `feature/inline-markdown-editor`。
- `MarkdownEditor` 改为单栏 contenteditable：初始内容用 `renderMarkdown` 渲染（图片、标题、列表、代码、表格、文件名链接直接可见），输入时用 `turndown` + `turndown-plugin-gfm` 序列化回 Markdown 保存；仍保留「源码」开关供复杂语法直接编辑，默认不再有预览分栏。
- 工具栏支持二级标题、加粗、斜体、删除线、引用、无序/有序列表、行内代码、代码块、链接、表格、附件；选中文本加粗/斜体用 Range 包裹，跨块选择失败时退回原生命令，避免整段被替换。
- 新增 `turndown`、`turndown-plugin-gfm`、`dompurify` 依赖；粘贴 HTML 先经 DOMPurify 白名单清洗，初始渲染仍固定 `markdown-it` 的 `html:false`。附件图片按 id 缓存 Blob（切换源码/编辑不重复请求）；非图片或超 20MB 降级为文件名链接，点击走 `AttachmentPreview`；文件链接、上传中移除、源码态粘贴等沿用原逻辑。
- 编辑区高度 `min(360px, 52vh)`/最大 52vh；任务抽屉 960px；移动端 390px 无横向溢出。
- 验证：`lint`/`typecheck`/`build`、Playwright **44 项**通过（含单栏编辑、图片内联、PDF 文件名链接与点击预览、加粗/标题工具栏、源码模式、行首 `# ` 快捷标题、既有复杂 Markdown 结构在真实键入后仍保持、超 20MB 图片占位不被改写成 UI 文案、粘贴 HTML 剥离 `onerror`/`javascript:`/iframe、移除附件、上传暂停、移动端）；无后端/接口/迁移变更，58080/5173 运行。
- 已知：打开旧记录保存会由 turndown 规范化列表缩进、表格分隔符（**列对齐不保留**）、裸链接转 `[url](url)`、任务列表方括号转义等（语义保持）；要求逐字不变时切「源码」；不新增后端解析。
- 独立审核（fc6d8a3）无 P1、2 项 P2；已修：超 20MB/非图片图片语法保留 `![name](attachment:id)` 占位、保真 e2e 真实键入触发序列化；另修软键盘占位、粘贴图片 Referer、`turndown(host)` 减少一次解析，并补 HTML 消毒用例。
- 复核 `86eea9d`“可合并”，清理审核尾项（删除调试监听、删除线过滤兼容 `<strike>`、快捷输入忽略修饰键）后以 `0786df3` 收尾；合并提交 `162a09f` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。前端 Vite 热更新，后端无改动。

## 2026-10-28 · 任务详情页替换右侧抽屉

- 用户反馈 Bug 等最小单位在右侧抽屉里修改/操作不方便，要求点击直接进入对应空间。从 develop 建立 `feature/task-detail-page`。
- 新增路由 `/nodes/:nodeId/tasks/:taskId`（`meta.nodeParam` 让 App 外壳加载项目上下文）；原 `TaskDrawer.vue` 迁移为 `views/TaskDetailView.vue` 页面，保留说明、进展记录（单栏 Markdown）、附件、状态操作、编辑 Bug、权限与冲突逻辑，改为页面级面包屑、标题、「返回工作项」和 `surface` 布局。
- 工作项列表/看板、我的工作、人员负载的 `openTask` 全部改为 `router.push` 进入任务页；Bug 报告成功后的跳转同步改新路由；旧 `/nodes/:id?task=...` 在 NodeDetailView 加载后自动 `router.replace` 到新页面（无效任务也进入页面显示明确错误）。
- 草稿保护从抽屉 `before-close` 迁移到路由守卫 + 页面返回按钮：离开/返回时按权限提示保存或放弃，上传在途禁止返回；页面返回目标为关联工作项并带 `tab=bugs|history`。
- 验证：前端 `lint`/`typecheck`/`build`、Playwright **45 项**通过（任务页用例改为 `.task-detail-page` 并断言新 URL；新增直接打开 `/nodes/106/tasks/11` 及刷新用例，覆盖 App 项目上下文与深链）；无后端/接口/迁移变更，58080/5173 运行。
- 独立审核“可合并”、无 P1/P2；按 P3 清理 `requestClose` 死参数、路由守卫同时比较 node/task 参数、项目文档的附件跳转改用新路径；并补直接深链/刷新 e2e。
- 已完成：提交 `313c2f5`、`c23cae5` 以合并提交 `24b71aa` 集成 develop 并推送 `origin/develop`，功能分支已删除，工作树干净。前端 Vite 热更新，后端无改动。

## 2026-10-30 · 进度对照计划（体验收敛第一步）

- 用户反馈：找不到入口、操作步骤太多、进度不明确。评审后约定分三步收敛：① 进度看得清；② 入口收敛为 进度/工作项/设置；③ 列表内直接改状态、快速新建、隐藏低频功能（数据保留）。用户同意按推荐执行；本轮不引入进行中手填进度，沿用“进行中不估算”。
- 从 develop 建立 `feature/progress-clarity`，仅前端：新增 `utils/progress.ts`（`scheduleProgress/scheduleVerdict/deliveredPercent`）与 `components/ProgressSummary.vue`。项目概览与时间线顶部显示结论标签（落后 N 项/按计划进行/全部已交付/尚无有效工作项）、“已过计划完成日 N 项：已交付 M 项，延期 K 项”、交付进度与时间进度两条；模块卡片加进度条与延期数；时间线延期条红色并标“延期 N 天”，模块分组行显示已交付 x/y 与延期数，打开时自动滚到今天；项目列表卡片显示同一结论标签（用后端 `stats.overdue`）。
- 独立审核首轮“不可合并”（P1：应交付/已交付口径不一致导致数字对不上；夹具 107 未标延期掩盖问题）。修复为 due = dueDone + behind 分解、测试中补齐延期标记、全取消文案、业务日期未知不显示对照、进度条 aria-label、百分比与后端一致最多 99、新增纯函数边界测试；复审“可合并”，按 P3 把文案改为“已过计划完成日”。
- 验证：前端 lint/typecheck/build 通过；Playwright 全量 **53 项**通过（新增 `progress.spec.mjs` 3 项、`progress-rules.spec.mjs` 5 项）。Playwright 自带 webServer 在本机 30s 内探测超时，改为后台手动启动 41731 后用临时配置复用，测试后已关闭。无后端/接口/迁移变更。
- 提交 `66d5d30`、`d46b246`、`081d713` 以合并提交 `e935b0b` 集成本地 develop，功能分支已删除。

## 2026-10-30 · 工作项进展记录

- 用户反馈：只有 Bug 记录可以编辑，工作项也需要能产出文件的记录编辑功能。从 develop 建立 `feature/work-item-records`。
- 后端：Flyway V15 建 `node_notes`（与 task_notes 同形态）；新增 `work/NodeNoteService`、`NodeNoteController`（GET/POST `/nodes/{id}/notes`，PUT/DELETE `/node-notes/{id}`），写入 `requireNodeManager`，改删作者或工作项管理者，复用 `WorkService.noteTitle/noteContent`；`DocumentCatalog` 增加 NODE 分类 `NODE_RECORD`；`docs/database.sql`、`docs/接口设计.md`（#77–80）、复用库同步；新增 `WorkItemRecordTest` 3 项。
- 前端：从 TaskDetailView 抽出共享 `components/NoteRecords.vue`，任务页与工作项页共用；工作项详情增加「进展记录」页签；`schema.d.ts` 由新后端重新生成（80 个操作）。
- 独立审核首轮“不可合并”（P1：抽取后草稿在组件内，任务页重新加载失败时草稿与离开提示丢失；P2：工作项页每次重新加载卸载编辑器导致上传计数卡死、出错时草稿丢失）。修复：新增 `composables/useNoteDraft.ts` 由页面持有草稿与离开确认，出错页显示只读草稿；工作项页记录可写不依赖 loading，记录忙碌时禁用状态操作；补 onBeforeRouteUpdate、切页签刷新附件等。新增 2 条“重新加载失败仍保留草稿”e2e，并做变异验证确认能捕获回归。复审“可合并”，按 P3 让状态按钮在记录忙碌时置灰；项目上下文刷新失败导致的草稿丢失作为已知限制记录。
- 验证：Maven 76 项通过；前端 lint/typecheck/build 通过；Playwright 全量 **58 项**通过。在明确命名的本机隔离库 `proj_timeline_v15_check` 执行 V1–V15 迁移并跑真实 HTTP（负责人新建、PM 再编辑、普通成员 403、VIEWER 只读、非法名称 400、`NODE_RECORD` 附件上传、删除与 404），验证后删除测试库并停止临时服务。
- 提交 `5af2208`、`d3825c7`、`01a5746` 以合并提交 `86b568b` 集成本地 develop，功能分支已删除。用户本机库尚未升级到 V15，需重启 58080 后端执行迁移（待用户确认）。

## 2026-10-31 · 模块工作项卡片化 + 交付记录一条多文件

- 用户要求：模块里的工作项现在以标题形式展示，改成卡片；交付记录设置一次可以上传多个文件。范围经一次性确认：卡片化只改模块详情页；交付记录 = 一条记录可关联/上传多个文件（含数据库迁移）。
- 从 develop 建立 `feature/module-work-item-cards-deliverable-multi-files`，两路子代理并行（后端 / 前端）；接口契约由调度方先写死再分发：响应 `attachments[{id,title,originalName,contentType?,sizeBytes,version,deleted}]`，请求 `attachmentIds:number[]`（不传保留原有全部关联、`null`/`[]` 清空、去重后上限 20）。
- 后端：Flyway V16 建 `node_deliverable_attachments`（唯一键 `(deliverable_id,attachment_id)`、指向交付物与附件的双外键），把历史 `node_deliverables.attachment_id` 回填成关联行后按 V7 先例只标注弃用、不删列；`WorkService` 去掉单文件列与附件 JOIN，改为一次额外查询后在 Java 按 `(sort_order,id)` 装配（避免 JOIN 放大行数）；`DeliverableRules.onlyStatusChanged` 改为关联集合比较（顺序不敏感）；`docs/database.sql`（13a 节）、`docs/接口设计.md`（#60–#63、3.8）同步；新增 `DeliverableAttachmentTest` 6 项，`UxDatabaseFixture` 补关联表与 `node_deliverables.created_by` 列（此前无交付物集成用例，缺列一直未暴露）。
- 前端：`ModuleDetailView.vue` 的「模块工作项」`el-table` 换成 `.surface` 卡片网格（名称是真实 `RouterLink`、整卡可点击，展示类型/状态/负责人/计划区间/`x/y 已提供`，0 条走空态）；`DeliverablePanel.vue` 改为多选已关联文件 + 弹窗内一次选多个本地文件批量上传（`正在上传 n/m`，全部成功后才提交交付物，失败中止并保留已上传成功的 id 与待上传列表），列表列改成多文件标签（前 3 个 + `+N`，软删除标“已删除”），新增 `@files-changed` 让下方附件面板重建；`api/types.ts` 换成 `DeliverableFile[]`；`docs/复用方法与设计模式.md` 两行同步；e2e mock 改为新契约并加了一条关联文件断言。
- 验证：Maven 83 项通过；前端 `lint`/`typecheck`/`build` 通过；Playwright 单跑「交付资料」用例通过；本机隔离库 `proj_timeline_v16_verify` 重放 V1–V16，验证回填、唯一键、弃用注释与历史值保留后删库。
- 独立审核（全新上下文的 review 子代理、只读）：结论**可合并**，无 P1；提出 2 条 P2 —— ① `attachmentIdValue` 用 `Number.longValue()` 把 JSON `1.5` 静默截成 id=1（注释与接口文档却承诺 400）；② 交付物弹窗改成“先逐个上传再保存”后，上传中点遮罩/ESC/× 关掉弹窗，`submit()` 仍会 POST/PUT 写库。另有 7 条 P3（过期 Javadoc、UPDATE 审计日志缺 `deliverableId` 与 before 关联、`sort_order` 冻结、`optionLabel` 平行实现、卡片整卡 `@click` 无 role、`planEnd` 空值渲染、多文件交互缺自动化断言）。
- 修复：`attachmentIdValue` 改走 `BigDecimal#longValueExact`（1.5 一律 400，整数与纯整数字符串仍接受），顺带修 Javadoc 与 UPDATE 日志前后值；弹窗加 `:close-on-click-modal="false"`/`:close-on-press-escape="!saving"`/`:show-close="!saving"` 并在上传返回后复查 `dialog.value`，上传在途禁用文件选择、`uploadPending` 改为循环前快照队列，`optionLabel` 收敛，`planEnd` 空值显示“未定”；后端补 2 个用例（小数 id 被拒且关联不变、软删除后重提相同集合仍通过）与 e2e 多文件断言（3 个标签 + `+1` + 已删除标记）。
- 复审口径：修复后由调度方独立复跑 Maven **85 项**通过、前端 `lint`/`build` 通过、Playwright 单条通过。
- 已提交 `546bb95`（feat）与 `b5827dc`（docs），以合并提交 `91c6104` 集成本地 develop；`git push origin develop` 前两次因网络中断失败，第三次成功推送（`2058be8..7050b21 develop -> develop`）。
- 用户确认后由调度方重启本机后端：停掉 IntelliJ 启动的旧进程（PID 27404）→ `mvn -DskipTests package` → 后台 `java -jar` 启动。启动日志 `Successfully applied 1 migration to schema proj_timeline, now at version v16`（0.13s），`/actuator/health` = UP，5173 = 200，库内 `flyway_schema_history` 最新为 16、`node_deliverable_attachments` 已存在。
- 仍未验证：浏览器里登录后的多文件上传真实往返（需要你的账号会话）；卡片区整卡 `@click` 对键盘用户不可达（真实 `RouterLink` 可 Tab/回车进入详情，整卡点击为鼠标增强，本轮按可接受保留）；`sort_order` 冻结为首次创建顺序（无拖拽排序入口）。

## 2026-10-31 · 交付要求改为发布时约定（三档锁）

- 用户追问「交付要求不应该是发布任务时就规定好的吗」，核对现状确认：新建工作项表单里没有交付要求，`createNode` 只写 `nodes`，清单在交付前可随意增删改，甚至一条都不建也能确认交付 —— 要求能被改成刚好等于交上来的东西。用户选定口径 A：**发布时约定，工作项一开始就冻结**。
- 从 develop 建立 `feature/deliverable-requirements-at-creation`，两路子代理并行；本轮**零迁移、零表结构变更**（Flyway 仍在 V16）。
- 后端：`POST /projects/{id}/nodes` 新增可选 `requirements: string[]`（元素须字符串或数字、逐条 trim、空白项忽略、单条 ≤200 字、最多 20 条；校验先于写库，被拒创建不落任何行），与工作项同一事务逐条落库（status=WANTED、owner 取工作项负责人、sort 按提交顺序 0..n-1），CREATE 日志只记条数、不刷 `DELIVERABLE_ADD`；三档锁：未开始自由维护 / 进行中只允许 `status`+`remark`+`attachmentIds`（改名、改派、改排序、新增、删除一律 409）/ 已完成或已取消只允许改 `status`。`DeliverableRules` 里三档写成包含关系（`onlyStatusChanged = onlyProgressAllowed && 备注与文件集合未变`），并有守卫用例钉住方向。
- 后端顺带修：`createDeliverable` 未传 `sortOrder` 时取 `MAX(sort_order)+1`（此前恒为 0，新建的交付要求会插到列表中间，与「实际等于创建顺序」的文档承诺冲突）；requirements 超限文案改「交付要求名称不能超过 200 字」与表单术语一致；补 CANCELLED 档与项目级工作项（owner 默认 PM）用例。
- 前端：`WorkItemFormDialog` 在「说明」后新增「交付要求」多行输入（仅新建时出现、最多 20 行、空行不提交）；`DeliverablePanel` 的 prop 由 `nodeClosed:boolean` 改为 `nodeStatus:NodeStatus`，组件内派生 `started/closed/nameLocked/remarkLocked/fileLocked/canCreate/canDelete`（消除「两个布尔值互相矛盾」的隐患），进行中隐藏新增/删除、名称与负责人只读、备注与关联文件仍可改；空态与提示按四档给文案（归档 / 未开始 / 进行中 / 已结束）。
- 验证：Maven **96 项**通过（`DeliverableAttachmentTest` 17 项，含排序末尾、未开始放行侧、CANCELLED 档、项目级 requirements、非文本元素四条新用例）；前端 `lint`/`typecheck`/`build` 通过；Playwright `task-flow.spec.mjs` **27 项**通过（新增「建项时填的交付要求随发布落库并在开始后锁定」用例，含锁与放行两侧、空行过滤断言）。
- 独立审核（全新上下文、只读）：结论**可合并、无 P1**；提出 3 条 P2 + 7 条 P3，全部处置 —— P2-1 排序口径（已修 + 用例）、P2-2 `PROJECT_MEMORY` 旧口径（调度方改第 8/83 条）、P2-3 未开始放行侧零覆盖（已补）；P3 收口非文本元素 400、文案统一、空态三档、自指键守卫注释如实化、CANCELLED 与项目级用例、e2e 放行侧与空行断言、§3.8 写明「文件本体不随清单锁定」。审核另确认：状态机单向、无法退回未开始解锁；全仓只有 `WorkService` 一处写 `node_deliverables`，无旁路；夹具补 `AUTO_INCREMENT`/`status` 默认值是消除偏差而非掩盖。
- 已提交 `4a96cad`（feat）以合并提交 `81ca12d` 集成 develop 并推送（`31e83d4..81ca12d`）；功能分支保留未删。
- 已由调度方重启本机 58080 后端（`mvn -DskipTests package` + 后台 `java -jar`）：启动日志 `Schema proj_timeline is up to date. No migration necessary`，`/actuator/health` UP、5173 = 200。
- 仍未验证：登录后在浏览器里完整走一遍「新建工作项填交付要求 → 开始 → 只能改状态/备注/文件」（需要你的账号会话）；历史工作项里已存在的清单若有多个 `sort_order=0`，仍是老顺序（新增条目现在会排到末尾，不重排历史）。
