package com.projtimeline.data;

/** 已授权的节点查询追加最新一条进展，外层节点别名为 n。周报先限定创建周再取最新。 */
public final class NodeProgressSql {
    private NodeProgressSql() {}

    public static final String COLUMNS = """
            LEFT(latest.content, 200) latest_note, latest.created_at latest_note_at, writer.name latest_note_by
            """;
    public static final String LATEST = joins(false);
    public static final String WEEK = joins(true);

    private static String joins(boolean weekly) {
        String period = weekly ? " AND nn.created_at>=:startTime AND nn.created_at<:endTime " : "";
        return """
                LEFT JOIN node_notes latest ON latest.id=(
                    SELECT nn.id FROM node_notes nn WHERE nn.node_id=n.id %s
                    ORDER BY nn.created_at DESC, nn.id DESC LIMIT 1)
                LEFT JOIN users writer ON writer.id=latest.author_id
                """.formatted(period);
    }
}
