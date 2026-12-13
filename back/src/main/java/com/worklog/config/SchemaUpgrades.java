package com.worklog.config;

import java.time.Instant;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * schema.sql(CREATE IF NOT EXISTS)로는 이미 있는 표에 컬럼을 못 붙인다. 나중에 생긴 컬럼은 여기서 없을 때만 추가한다.
 * JdbcClient 를 쓰는 빈이라 schema.sql 이 끝난 뒤에 돈다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SchemaUpgrades {

    private final JdbcClient jdbc;

    @PostConstruct
    void upgrade() {
        addColumn("work_item", "memo", "TEXT");
        addColumn("work_item", "start_at", "TEXT");
        addColumn("work_item", "end_at", "TEXT");
        addColumn("category", "color", "TEXT");
        // 카테고리 안의 세부 분류(JSON 배열, 예: ["기능개발","오류"]) · 할 일의 세부 분류
        addColumn("category", "subtypes", "TEXT");
        // 개선 제안 단계(must 필수 · recommend 권장 · optional 선택)·단계 이유·예상 효과 한 줄
        addColumn("agent_insight", "tier", "TEXT");
        addColumn("agent_insight", "tier_reason", "TEXT");
        addColumn("agent_insight", "effect", "TEXT");
        // 이 제안의 근거가 된 세션들(JSON [{title, taskKey, repo}])
        addColumn("agent_insight", "sessions", "TEXT");
        addColumn("agent_insight", "signals", "TEXT");
        // 커밋 시각(committer date) — amend·rebase 해도 «그 명령을 친 시각»이라 세션 도구 호출과 맞춘다. 예전 행은 at(author date)로 대신
        addColumn("git_commit", "committed_at", "TEXT");
        // 1 = 카테고리 통째로 숨김(보드·세션·리포트·AI 사용에서 빠짐, 기록은 남음)
        addColumn("category", "hidden", "INTEGER NOT NULL DEFAULT 0");
        addColumn("work_item", "subtype", "TEXT");
        // claude | codex — 비어 있으면 claude(예전 기록)
        addColumn("session", "source", "TEXT");
        // 작업 폴더의 저장소 루트(worktree 면 원래 저장소) — 폴더 규칙을 원래 위치로 맞춘다
        addColumn("session", "repo_root", "TEXT");
        // 고정 연결은 건 날부터만 적용(과거 작업 소급 방지). 컬럼 생기기 전 고정은 모두 2026-10-26 에 만든 것
        if (addColumn("session_pin", "pinned_from", "TEXT")) {
            jdbc.sql("UPDATE session_pin SET pinned_from = '2026-10-26' WHERE pinned_from IS NULL").update();
        }
        // Windows 의 PowerShell 도구 호출은 명령(target)을 비워 모았다 — 남아 있는 세션 원본을 한 번 처음부터 다시 읽어 채운다
        once("upgrade.powershell-target", () -> jdbc.sql("""
                UPDATE ingest_agent_file SET read_offset = 0 WHERE EXISTS (SELECT 1 FROM agent_tool_call c
                WHERE c.tool = 'PowerShell' AND c.target IS NULL AND ingest_agent_file.path LIKE '%' || c.session_id || '%')
                """).update());
    }

    /** 한 번만 돌 정리 — setting 표에 이름을 남겨 다음 시작부터 건너뛴다 */
    private void once(String key, Runnable task) {
        Integer done = jdbc.sql("SELECT COUNT(*) FROM setting WHERE key = ?").param(key).query(Integer.class).single();
        if (done == 0) {
            task.run();
            jdbc.sql("INSERT INTO setting (key, value, updated_at) VALUES (?, 'done', ?)").params(key, Instant.now().toString()).update();
            log.info("한 번 정리: {}", key);
        }
    }

    /** @return 새로 추가했으면 true */
    private boolean addColumn(String table, String column, String type) {
        Integer n = jdbc.sql("SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?")
                .params(table, column).query(Integer.class).single();
        if (n == 0) {
            jdbc.sql("ALTER TABLE " + table + " ADD COLUMN " + column + " " + type).update();
            log.info("컬럼 추가: {}.{}", table, column);
            return true;
        }
        return false;
    }
}
