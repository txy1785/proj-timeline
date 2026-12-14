package com.projtimeline.work;

import com.projtimeline.common.BusinessException;
import com.projtimeline.support.UxDatabaseFixture;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static org.assertj.core.api.Assertions.*;

class ProjectFollowupTest {
    private final UxDatabaseFixture f = new UxDatabaseFixture();
    private final Map<String, Object> blocked = Map.of("content","缺测试账号","block",true,"expectedStatus","IN_PROGRESS");
    private final Map<String, Object> done = Map.of("reason","补登记","actualEnd","2026-10-25","expectedStatus","NOT_STARTED");

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void noteMayAlsoReportARiskWithoutReplacingAnExistingReason() {
        f.login(3,"USER");
        f.nodeNotes.add(101, Map.of("content","第一条"));
        assertThat(f.work.node(101)).containsEntry("blocked",false);
        f.nodeNotes.add(101,blocked);
        assertThat(f.work.node(101)).containsEntry("blockedReason","缺测试账号");
        var row = f.workspace.deliveries("OPEN",null,null,null,null,null,false,1,20).list().get(0);
        assertThat(row).containsEntry("latestNote","缺测试账号").containsEntry("latestNoteBy","模块负责人");
        assertThatThrownBy(()->f.nodeNotes.add(101,blocked)).isInstanceOf(BusinessException.class);
        assertThat(f.nodeNotes.list(101)).hasSize(2);
        assertThatThrownBy(()->f.nodeNotes.add(103,Map.of("content","已交付","block",true,"expectedStatus","DONE"))).isInstanceOf(BusinessException.class);
        assertThat(f.nodeNotes.list(103)).isEmpty();
        f.nodeNotes.add(103,Map.of("content","复盘"));
        f.login(5,"VIEWER");
        assertThatThrownBy(()->f.nodeNotes.add(101,blocked)).isInstanceOf(BusinessException.class);
        f.login(3,"USER");
        assertThatThrownBy(()->f.nodeNotes.add(301,blocked)).isInstanceOf(BusinessException.class);
    }

    private final Map<String,Object> delayAndBlock = Map.of("content","等待环境恢复", "expectedStatus","IN_PROGRESS",
            "block",true, "asOverdueReason",true, "expectedPlanEnd","2026-10-26");

    @Test void oneNoteCanExplainDelayAndBlockWithoutMovingDates() {
        f.login(3,"USER");
        f.nodeNotes.add(101,delayAndBlock);
        assertThat(f.work.node(101)).containsEntry("overdueReason","等待环境恢复")
                .containsEntry("blockedReason","等待环境恢复").containsEntry("planEnd",LocalDate.of(2026,10,26));
        assertThat(f.nodeNotes.list(101)).hasSize(1);
        assertThat(f.work.logs(101)).hasSize(2);
    }

    @Test void delayedNoteRejectsStalePlanAndNonOverdueDates() {
        f.login(3,"USER");
        f.jdbc.update("UPDATE nodes SET plan_end=DATE '2026-10-25' WHERE id=101");
        assertThatThrownBy(()->f.nodeNotes.add(101,delayAndBlock)).isInstanceOf(BusinessException.class);
        f.jdbc.update("UPDATE nodes SET plan_end=DATE '2026-10-27' WHERE id=101");
        assertThatThrownBy(()->f.nodeNotes.add(101,Map.of("content","还未延期","asOverdueReason",true,
                "expectedStatus","IN_PROGRESS","expectedPlanEnd","2026-10-27"))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->f.nodeNotes.add(101,Map.of("content","错误类型","asOverdueReason","true")))
                .isInstanceOf(BusinessException.class);
        assertThat(f.nodeNotes.list(101)).isEmpty();
        assertThat(f.work.logs(101)).isEmpty();
    }

    @Test void directDeliveryUsesBusinessDayAndRetainsUnknownStart() {
        f.login(3,"USER");
        f.node(505,10,100L,3,"NOT_STARTED","2026-11-01",false,"直接交付");
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE")).isInstanceOf(BusinessException.class);
        assertThat(f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).containsEntry("status","DONE")
                .containsEntry("actualStart",null).containsEntry("actualEnd",LocalDate.of(2026,10,27));
        assertThat(f.work.logs(505)).singleElement().satisfies(row->{
            assertThat(row).containsEntry("action","COMPLETE");
            assertThat(String.valueOf(row.get("afterValue"))).contains("requirements");
        });
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).isInstanceOf(BusinessException.class);
    }

    @Test void directDeliveryRequiresAuthorityOwnerAndNoBlocker() {
        f.node(505,10,100L,3,"NOT_STARTED","2026-11-01",false,"直接交付");
        f.login(5,"VIEWER");
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).isInstanceOf(BusinessException.class);
        f.login(2,"USER");
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).isInstanceOf(BusinessException.class);
        f.login(3,"USER");
        f.jdbc.update("UPDATE nodes SET blocked=TRUE WHERE id=505");
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).isInstanceOf(BusinessException.class);
        f.jdbc.update("UPDATE nodes SET blocked=FALSE,owner_id=NULL WHERE id=505");
        assertThatThrownBy(()->f.work.changeNodeStatus(505,"DONE","NOT_STARTED")).isInstanceOf(BusinessException.class);
        assertThat(f.work.logs(505)).isEmpty();
    }

    @Test void failedInsertRollsBackRiskAndAuditInSameTransaction() {
        f.login(3,"USER");
        f.jdbc.execute("ALTER TABLE node_notes ADD CONSTRAINT fail_note CHECK(node_id<>101)");
        var tx = new TransactionTemplate(new DataSourceTransactionManager(Objects.requireNonNull(f.jdbc.getDataSource())));
        assertThatThrownBy(()->tx.execute(s->f.nodeNotes.add(101,delayAndBlock))).isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThat(f.work.node(101)).containsEntry("blocked",false);
        assertThat(f.work.node(101).get("overdueReason")).isNull();
        assertThat(f.work.logs(101)).isEmpty();
    }

    @Test void backfillPreservesIdAndPlansAndDoesNotInventStart() {
        f.node(501,10,100L,3,"NOT_STARTED","2026-11-01",false,"历史验收");
        f.login(3,"USER");
        assertThatThrownBy(()->f.work.recordDelivery(501,done)).isInstanceOf(BusinessException.class);
        f.login(1,"USER");
        assertThatThrownBy(()->f.work.recordDelivery(501,Map.of("reason","补","expectedStatus","NOT_STARTED","actualEnd","2026-10-28"))).isInstanceOf(BusinessException.class);
        assertThat(f.work.recordDelivery(501,done)).containsEntry("id",501L).containsEntry("status","DONE")
                .containsEntry("actualEnd",LocalDate.of(2026,10,25)).containsEntry("actualStart",null)
                .containsEntry("planEnd",LocalDate.of(2026,11,1));
        assertThatThrownBy(()->f.work.recordDelivery(501,done)).isInstanceOf(BusinessException.class);
        assertThat(f.work.logs(501)).hasSize(1);
        assertThatThrownBy(()->f.work.updateNode(501,Map.of("expectedStatus","NOT_STARTED","planEnd","2026-10-26"))).isInstanceOf(BusinessException.class);
    }

    @Test @SuppressWarnings("unchecked") void weeklyDraftTakesLastNoteWithinWeekAndProjectOnly() {
        f.login(1,"USER");
        f.jdbc.execute("CREATE TABLE weekly_reports(id BIGINT,project_id BIGINT,week_start DATE,status VARCHAR(20),content VARCHAR(1000))");
        f.jdbc.execute("ALTER TABLE task_work_logs ADD COLUMN work_date DATE");
        f.jdbc.execute("INSERT INTO node_notes(node_id,author_id,content,created_at) VALUES(101,3,'本周','2026-10-26 00:00:00'),(101,3,'下周','2026-11-02 00:00:00'),(102,1,'上周','2026-10-25 23:59:59'),(201,4,'别的项目','2026-10-27 12:00:00')");
        var draft=(Map<String,Object>)f.reporting.report(10,null).get("content");
        assertThat((List<Map<String,Object>>)draft.get("progressNotes")).singleElement().satisfies(row->assertThat(row).containsEntry("latestNote","本周"));
        f.jdbc.execute("INSERT INTO weekly_reports VALUES(1,10,DATE '2026-10-26','PUBLISHED','{}')");
        assertThat((Map<?,?>)f.reporting.report(10,null).get("content")).isEmpty();
    }
}
