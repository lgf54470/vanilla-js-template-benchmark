/**
 * notes 模块 repository —— 唯一可调用 core/adapters/db 的文件。
 *
 * 约束（AGENTS.md § 8）：SQL 一律参数化，禁止字符串拼接变量；
 * 循环体内禁止发起 DB 调用（N+1 反模式）；分页一律游标分页。
 */

const NOTE_COLUMNS = 'id, title, content, created_at, updated_at';

/** 批量 IN 查询的固定块大小：SQL 形状恒定，命中 prepared statement 缓存。 */
const IN_CHUNK = 50;

export function createNotesRepository(db) {
  /** 生成 `?, ?, ...` 占位串（仅用于 IN 子句）。 */
  function placeholders(n) {
    return new Array(n).fill('?').join(', ');
  }

  /**
   * 按固定块大小拆分 ids 并执行批量 IN 查询：
   * - 块内用空串填充到固定占位数，保证每块 SQL 字符串完全一致（语句缓存命中）；
   * - 空串不匹配任何 UUID，语义与短 IN 等价；
   * - 每次请求的 SQL 形状有界（≤ ceil(n/50) 种），避免动态 IN 撑爆语句缓存。
   */
  async function queryInChunks(sqlPrefix, selectSql, ids) {
    const rows = [];
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const part = ids.slice(i, i + IN_CHUNK);
      const padded = [...part];
      while (padded.length < IN_CHUNK) padded.push('');
      const chunkRows = await db.query(selectSql + ' WHERE ' + sqlPrefix + ' IN (' + placeholders(IN_CHUNK) + ')', padded);
      rows.push(...chunkRows);
    }
    return rows;
  }

  /**
   * 事务：把事务适配器（tx）包装成同接口 repository 传给回调。
   * SQLite 下 tx 与主连接同一 DatabaseSync，BEGIN 已生效；
   * D1/Turso 下 tx 为缓冲适配器，回调内所有写经其入队、提交时单批原子执行。
   * @template T
   * @param {(tx: ReturnType<typeof createNotesRepository>) => Promise<T>} fn
   */
  async function transaction(fn) {
    return db.transaction((txDb) => fn(createNotesRepository(txDb)));
  }

  return {
    transaction,

    // ---------- 笔记 ----------

    /**
     * 游标分页查询笔记。cursor 为 [createdAt, id] 复合键（路由层已解码）。
     * 多取一条判断是否有下一页。
     */
    async listNotes({ cursor, limit, tagId }) {
      const where = [];
      const params = [];
      if (tagId) {
        where.push('EXISTS (SELECT 1 FROM notes_data_tags ndt WHERE ndt.note_id = n.id AND ndt.tag_id = ?)');
        params.push(tagId);
      }
      if (cursor) {
        where.push('(n.created_at < ? OR (n.created_at = ? AND n.id < ?))');
        params.push(cursor[0], cursor[0], cursor[1]);
      }
      let sql = 'SELECT ' + NOTE_COLUMNS + ' FROM notes_data n';
      if (where.length > 0) sql += ' WHERE ' + where.join(' AND ');
      sql += ' ORDER BY n.created_at DESC, n.id DESC LIMIT ?';
      params.push(limit + 1);
      const rows = await db.query(sql, params);
      return rows.map((r) => ({ ...r, created_at: Number(r.created_at), updated_at: Number(r.updated_at) }));
    },

    /** 按 id 读取笔记；不存在返回 null。 */
    async getNote(id) {
      const rows = await db.query('SELECT ' + NOTE_COLUMNS + ' FROM notes_data WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async createNote({ id, title, content, createdAt, updatedAt }) {
      await db.run(
        'INSERT INTO notes_data (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [id, title, content, createdAt, updatedAt],
      );
      return { id, title, content, created_at: createdAt, updated_at: updatedAt };
    },

    async updateNote(id, { title, content, updatedAt }) {
      await db.run(
        'UPDATE notes_data SET title = ?, content = ?, updated_at = ? WHERE id = ?',
        [title, content, updatedAt, id],
      );
    },

    /** 返回是否删除了行（供 service 判断 404，免先读后写）。 */
    async deleteNote(id) {
      // 关联行经 ON DELETE CASCADE 清除
      const result = await db.run('DELETE FROM notes_data WHERE id = ?', [id]);
      return result.changes > 0;
    },

    // ---------- 标签 ----------

    async listTags({ cursor, limit }) {
      const where = [];
      const params = [];
      if (cursor) {
        where.push('(t.created_at < ? OR (t.created_at = ? AND t.id < ?))');
        params.push(cursor[0], cursor[0], cursor[1]);
      }
      let sql =
        'SELECT t.id, t.name, t.created_at, COUNT(ndt.tag_id) AS note_count FROM notes_tags t ' +
        'LEFT JOIN notes_data_tags ndt ON ndt.tag_id = t.id';
      if (where.length > 0) sql += ' WHERE ' + where.join(' AND ');
      sql += ' GROUP BY t.id ORDER BY t.created_at DESC, t.id DESC LIMIT ?';
      params.push(limit + 1);
      const rows = await db.query(sql, params);
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        created_at: Number(r.created_at),
        note_count: Number(r.note_count),
      }));
    },

    async getTag(id) {
      const rows = await db.query('SELECT id, name, created_at FROM notes_tags WHERE id = ?', [id]);
      return rows[0] ?? null;
    },

    async getTagByName(name) {
      const rows = await db.query('SELECT id, name, created_at FROM notes_tags WHERE name = ?', [name]);
      return rows[0] ?? null;
    },

    /** 按 id 批量读取标签（固定块 IN，避免逐条查询 + 语句缓存可命中）。 */
    async getTagsByIds(ids) {
      if (ids.length === 0) return [];
      return queryInChunks('id', 'SELECT id, name, created_at FROM notes_tags', ids);
    },

    async createTag({ id, name, createdAt }) {
      await db.run('INSERT INTO notes_tags (id, name, created_at) VALUES (?, ?, ?)', [id, name, createdAt]);
      return { id, name, created_at: createdAt };
    },

    async updateTag(id, { name }) {
      await db.run('UPDATE notes_tags SET name = ? WHERE id = ?', [name, id]);
    },

    /** 返回是否删除了行（供 service 判断 404，免先读后写）。 */
    async deleteTag(id) {
      // 关联行经 ON DELETE CASCADE 清除
      const result = await db.run('DELETE FROM notes_tags WHERE id = ?', [id]);
      return result.changes > 0;
    },

    // ---------- 关联 ----------

    /**
     * 批量写入笔记-标签关联（忽略已存在的）。
     * 单条多值 INSERT（而非循环内逐条 db.run），避免 N+1 写放大
     * （ARCHITECTURE.md § 6.5“循环体内禁止 DB 调用”）；
     * 调用方已处于事务内，D1/Turso 下整条语句经 batch 原子提交。
     */
    async linkTags(noteId, tagIds) {
      if (tagIds.length === 0) return;
      const values = tagIds.map(() => '(?, ?)').join(', ');
      const params = [];
      for (const tagId of tagIds) {
        params.push(noteId, tagId);
      }
      await db.run('INSERT OR IGNORE INTO notes_data_tags (note_id, tag_id) VALUES ' + values, params);
    },

    async unlinkAllTags(noteId) {
      await db.run('DELETE FROM notes_data_tags WHERE note_id = ?', [noteId]);
    },

    /** 批量读取多条笔记的标签（固定块 IN 查询，避免 N+1 + 语句缓存可命中）。 */
    async getTagsByNoteIds(noteIds) {
      if (noteIds.length === 0) return new Map();
      const rows = await queryInChunks(
        'ndt.note_id',
        'SELECT ndt.note_id AS note_id, t.id, t.name, t.created_at FROM notes_data_tags ndt ' +
          'JOIN notes_tags t ON t.id = ndt.tag_id',
        noteIds,
      );
      const map = new Map();
      for (const row of rows) {
        if (!map.has(row.note_id)) map.set(row.note_id, []);
        map.get(row.note_id).push({ id: row.id, name: row.name, created_at: Number(row.created_at) });
      }
      return map;
    },

    // ---------- 统计（public-api 用） ----------

    async countNotes() {
      const rows = await db.query('SELECT COUNT(*) AS n FROM notes_data');
      return Number(rows[0]?.n ?? 0);
    },

    async countTags() {
      const rows = await db.query('SELECT COUNT(*) AS n FROM notes_tags');
      return Number(rows[0]?.n ?? 0);
    },

    async recentNotes(limit) {
      const rows = await db.query(
        'SELECT ' + NOTE_COLUMNS + ' FROM notes_data ORDER BY created_at DESC, id DESC LIMIT ?',
        [limit],
      );
      return rows.map((r) => ({ id: r.id, title: r.title, created_at: Number(r.created_at) }));
    },
  };
}
