-- notes 模块表结构（ARCHITECTURE.md § 6.3 命名规范：[module]_[entity]）
-- id 由应用层生成（crypto.randomUUID），时间戳为 epoch 毫秒 INTEGER。

CREATE TABLE IF NOT EXISTS notes_data (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 索引说明：支撑笔记列表游标分页（WHERE created_at < ? OR (created_at = ? AND id < ?)
-- ORDER BY created_at DESC, id DESC），O(log n)，替代 OFFSET 分页的全表扫描。
CREATE INDEX IF NOT EXISTS idx_notes_data_created_at ON notes_data (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS notes_tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- 关联表：[module]_[entityA]_[entityB]
CREATE TABLE IF NOT EXISTS notes_data_tags (
  note_id TEXT NOT NULL REFERENCES notes_data(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES notes_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, tag_id)
);

-- 索引说明：支撑“按标签筛选笔记”的 EXISTS 半连接（WHERE tag_id = ?）。
CREATE INDEX IF NOT EXISTS idx_notes_data_tags_tag_id ON notes_data_tags (tag_id);

-- 索引说明：标签列表游标分页（ORDER BY created_at DESC, id DESC），避免全表排序。
CREATE INDEX IF NOT EXISTS idx_notes_tags_created_at ON notes_tags (created_at DESC, id DESC);
