export type GlobalRole = 'ADMIN' | 'USER' | 'VIEWER'
export type ProjectRole = 'PM' | 'MEMBER'
export type ProjectStatus = 'ACTIVE' | 'ARCHIVED'
export type NodeStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type TaskStatus = 'TODO' | 'DOING' | 'DONE'
export type WorkItemType = 'FEATURE' | 'TEST' | 'MAINTENANCE' | 'BUGFIX' | 'OTHER'
export type TaskKind = 'FEATURE' | 'FIX' | 'BUG' | 'TEST' | 'OTHER'
export type DeliverableStatus = 'WANTED' | 'PROVIDED'
export type ChangeRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
export type ReportStatus = 'DRAFT' | 'PUBLISHED'
export type AttachmentOwnerType = 'PROJECT' | 'MODULE' | 'NODE' | 'TASK'

export interface ApiResponse<T> { code: number; msg: string; data: T }
export interface PageResponse<T> { list: T[]; total: number; page: number; size: number }
export interface User { id: number; username: string; name: string; email?: string; globalRole: GlobalRole; active: boolean; projectRole?: ProjectRole }
export type PlanningStatus = 'UNSCHEDULED' | 'SCHEDULED'
export interface ProjectStats { total: number; done: number; inProgress: number; overdue: number; blocked: number; near: number; unscheduled?: number; unassigned?: number; emptyModules?: number }
export interface Project { id: number; name: string; code: string; description?: string; planStart: string; planEnd?: string; status: ProjectStatus; progress: number; stats: ProjectStats; pmId?: number; pmName?: string }
export interface NodeFlags { overdue: boolean; near: boolean; blocked: boolean }
export interface NodeItem { latestNote?: string; latestNoteBy?: string; latestNoteAt?: string; id: number; projectId: number; projectName?: string; moduleId?: number | null; moduleName?: string; moduleOwnerId?: number; type: WorkItemType; projectStatus?: ProjectStatus; name: string; description?: string; planStart?: string | null; planEnd?: string | null; postponedFrom?: string; actualStart?: string; actualEnd?: string; status: NodeStatus; progress: number; totalTasks?: number; doneTasks?: number; deliverableTotal?: number; deliverableProvided?: number; ownerId?: number | null; ownerName?: string | null; historical?: boolean; planningStatus?: PlanningStatus; flags: NodeFlags; blockedReason?: string; overdueReason?: string; tasks?: Task[]; bugs?: Task[]; bugCount?: number; openBugCount?: number; legacyTaskCount?: number; deliverables?: Deliverable[]; logs?: NodeLog[] }
export interface ModuleItem { id: number; projectId: number; name: string; description?: string; ownerId: number; ownerName: string; progress?: number; nodeCount?: number; totalWorkItems?: number; doneWorkItems?: number; overdueCount?: number; nodes?: NodeItem[] }
export interface StageTarget { id: number; projectId: number; name: string; description?: string; targetDate: string; sortOrder?: number; metricName?: string; metricUnit?: string; metricTarget?: number; metricCurrent?: number; progress?: number | null }
/** 模块变更申请：没有模块编辑权限的成员提交，PM 审批通过后自动改模块。 */
export interface ChangeRequest { id: number; projectId: number; projectName?: string; moduleId: number; moduleName?: string; moduleOwnerId?: number; requestedBy: number; requesterName?: string; name: string; description?: string; ownerId: number; ownerName?: string; reason?: string; status: ChangeRequestStatus; decidedBy?: number; deciderName?: string; decidedAt?: string; decisionRemark?: string; createdAt: string }
export interface Timeline extends Project { modules: ModuleItem[]; projectWorkItems: NodeItem[]; stageTargets: StageTarget[] }
export interface Task { id: number; nodeId: number; name: string; description?: string; kind?: TaskKind; relatedNodeId?: number | null; relatedNodeName?: string; situation?: string; handling?: string; assigneeId: number; assigneeName: string; status: TaskStatus; dueDate?: string; estimateDays?: number; actualDays?: number; noteCount?: number; originNodeId?: number; originNodeName?: string; originNodeStatus?: NodeStatus; originOwnerId?: number; originModuleOwnerId?: number | null }
/** 进展记录：每份是命名的 Markdown 文件，正文里的 attachment:{id} 指向本任务附件；updatedBy/updatedAt 为最后编辑。 */
export interface NoteRecord { id: number; title: string; authorId: number; authorName: string; content: string; createdAt: string; updatedBy?: number; updatedByName?: string; updatedAt?: string }
export interface TaskNote extends NoteRecord { taskId: number }
export interface NodeNote extends NoteRecord { nodeId: number }
/** 交付记录关联的工作项文件快照；`deleted` 为 1 表示文件已软删除，保留标题供回看。 */
export interface DeliverableFile { id: number; title: string; originalName: string; contentType?: string; sizeBytes: number; version: number; deleted: number }
/** 工作项交付物清单项：一条记录可关联同一工作项的多个文件，提交时传 `attachmentIds`。 */
export interface Deliverable { id: number; nodeId: number; projectId: number; name: string; status: DeliverableStatus; ownerId?: number; ownerName?: string; remark?: string; attachments: DeliverableFile[]; sortOrder?: number; createdAt?: string; updatedAt?: string }
export interface WorkLog { id: number; taskId: number; userId: number; userName: string; workDate: string; days: number; note?: string }
export interface Notification { id: number; type: string; title: string; content?: string; link?: string; readAt?: string; createdAt: string }
export interface Report { id?: number; projectId: number; weekStart: string; weekEnd: string; note?: string; status: ReportStatus; content: Record<string, unknown> & { actualDays?: number; plannedDays?: number; progressNotes?: { id: number; name: string; latestNote: string; latestNoteBy: string; latestNoteAt: string }[]; completedNodes?: Record<string, unknown>[]; exceptionNodes?: Record<string, unknown>[]; nextWeekDueNodes?: Record<string, unknown>[] } }
export interface AttachmentCategory { ownerType: AttachmentOwnerType; group: string; code: string; name: string }
export interface Attachment { id: number; projectId: number; nodeId?: number; ownerType: AttachmentOwnerType; ownerId: number; ownerName?: string; category: string; categoryName?: string; title: string; originalName: string; contentType?: string; sizeBytes: number; sha256?: string; version: number; remark?: string; uploaderId: number; uploaderName?: string; createdAt: string }

export interface NodeLog { id: number; nodeId: number; action: string; detail?: string; summary?: string; description?: string; userName?: string; createdAt: string; beforeValue?: unknown; afterValue?: unknown }
export interface BusinessContext { businessDate: string; timeZone: string; unreadCount: number }
export interface WorkspaceTask extends Task { projectId: number; projectName: string; nodeName: string; projectStatus: ProjectStatus; nodeStatus: NodeStatus; overdue: boolean }
export interface WorkspaceTaskPage extends PageResponse<WorkspaceTask> { businessDate: string; timeZone: string; counts: { open: number; doing: number; overdue: number; done: number } }
export interface WorkspaceManagement { nodes: NodeItem[]; requests: ChangeRequest[]; nodeTotal: number; requestTotal: number }
export interface BugRouting { canSubmit: boolean; nodeId?: number; nodeName?: string; ownerId?: number; ownerName?: string; message: string }

export interface WorkspaceDeliveryPage extends PageResponse<NodeItem> { businessDate: string; timeZone: string; counts: { open: number; doing: number; overdue: number; done: number } }
export interface DeliveryWorkloadPerson { id: number; name: string; deliveryOpenCount: number; deliveryDoneCount?: number; deliveryDoingCount: number; deliveryOverdueCount: number; deliveryWeekDueCount: number; openBugCount: number; overdueBugCount: number }
