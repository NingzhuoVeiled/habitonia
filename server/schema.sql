-- Habitonia 好友服务端 schema（Cloudflare D1）
-- 用法：
--   npx wrangler d1 create habitonia-friends
--   npx wrangler d1 execute habitonia-friends --remote --file=server/schema.sql
--
-- 只存好友卡和关系，不存 habit / workout / dida 日志、心情、备注或 token。

CREATE TABLE IF NOT EXISTS users (
    code        TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    secret_hash TEXT NOT NULL,
    card        TEXT NOT NULL,
    updated_at  INTEGER NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friends (
    a          TEXT NOT NULL,
    b          TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (a, b)
);

CREATE INDEX IF NOT EXISTS friends_b ON friends (b);

CREATE TABLE IF NOT EXISTS requests (
    to_code    TEXT NOT NULL,
    from_code  TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (to_code, from_code)
);

CREATE INDEX IF NOT EXISTS requests_from ON requests (from_code);
