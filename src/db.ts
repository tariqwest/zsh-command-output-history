import { join } from 'path';
import { homedir } from 'os';
import { mkdirSync, existsSync, statSync } from 'fs';
import { createRequire } from 'module';
import { CommandCapture } from './capture';

const req = createRequire(import.meta.url);

export interface CommandRecord {
  id: string;
  sessionId: string;
  cwd: string;
  prompt: string;
  command: string;
  output: string;
  exitCode: number | null;
  historyId: string | null;
  startTime: number;
  endTime: number;
  durationMs: number;
  outputTruncated: boolean;
  outputObservedBytes: number;
  createdAt: number;
}

export function getDefaultDbPath(): string {
  const dir = process.env.ZSH_TERMINAL_CONTEXT_DIR || process.env.ZSH_CMD_HISTORY_DIR || join(homedir(), '.local', 'share', 'zsh-terminal-context');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return join(dir, 'history.db');
}

// Universal SQLite abstraction supporting bun:sqlite in Bun and node:sqlite in Node.js
interface SqliteAdapter {
  exec(sql: string): void;
  run(sql: string, params: any[]): void;
  get<T = any>(sql: string, params?: any[]): T | null;
  all<T = any>(sql: string, params?: any[]): T[];
  close(): void;
  filePath: string;
}

function createSqliteAdapter(dbPath: string): SqliteAdapter {
  const isBun = typeof (globalThis as any).Bun !== 'undefined';

  if (isBun) {
    // Bun runtime using bun:sqlite
    const { Database } = req('bun:sqlite');
    const db = new Database(dbPath, { create: true });
    return {
      exec(sql: string) {
        db.run(sql);
      },
      run(sql: string, params: any[]) {
        db.prepare(sql).run(...params);
      },
      get<T = any>(sql: string, params: any[] = []): T | null {
        return (db.prepare(sql).get(...params) as T) ?? null;
      },
      all<T = any>(sql: string, params: any[] = []): T[] {
        return db.prepare(sql).all(...params) as T[];
      },
      close() {
        db.close();
      },
      filePath: dbPath,
    };
  } else {
    // Node.js runtime using native node:sqlite (Node 22.5+)
    const { DatabaseSync } = req('node:sqlite');
    const db = new DatabaseSync(dbPath);
    return {
      exec(sql: string) {
        db.exec(sql);
      },
      run(sql: string, params: any[]) {
        db.prepare(sql).run(...params);
      },
      get<T = any>(sql: string, params: any[] = []): T | null {
        return (db.prepare(sql).get(...params) as T) ?? null;
      },
      all<T = any>(sql: string, params: any[] = []): T[] {
        return db.prepare(sql).all(...params) as T[];
      },
      close() {
        db.close();
      },
      filePath: dbPath,
    };
  }
}

export class HistoryDatabase {
  private db: SqliteAdapter;

  constructor(dbPath: string = getDefaultDbPath()) {
    if (dbPath !== ':memory:') {
      const parentDir = join(dbPath, '..');
      if (!existsSync(parentDir)) {
        mkdirSync(parentDir, { recursive: true });
      }
    }

    this.db = createSqliteAdapter(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS command_history (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        cwd TEXT NOT NULL,
        prompt TEXT NOT NULL,
        command TEXT NOT NULL,
        output TEXT NOT NULL,
        exit_code INTEGER,
        history_id TEXT,
        start_time INTEGER NOT NULL,
        end_time INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        output_truncated INTEGER DEFAULT 0,
        output_observed_bytes INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_session_time ON command_history(session_id, start_time DESC);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_start_time ON command_history(start_time DESC);
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_exit_code ON command_history(exit_code);
    `);
  }

  public saveCommand(capture: CommandCapture): void {
    const sql = `
      INSERT INTO command_history (
        id, session_id, cwd, prompt, command, output, exit_code, history_id,
        start_time, end_time, duration_ms, output_truncated, output_observed_bytes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    this.db.run(sql, [
      capture.id,
      capture.sessionId,
      capture.cwd,
      capture.prompt,
      capture.command,
      capture.output,
      capture.exitCode,
      capture.historyId ?? null,
      capture.startTime,
      capture.endTime,
      capture.durationMs,
      capture.outputTruncated ? 1 : 0,
      capture.outputObservedBytes,
      Date.now(),
    ]);
  }

  public getRecentCommands(options?: {
    limit?: number;
    sessionId?: string;
    cwd?: string;
    onlyFailed?: boolean;
  }): CommandRecord[] {
    const limit = options?.limit ?? 10;
    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.sessionId) {
      conditions.push('session_id = ?');
      params.push(options.sessionId);
    }

    if (options?.cwd) {
      conditions.push('cwd = ?');
      params.push(options.cwd);
    }

    if (options?.onlyFailed) {
      conditions.push('exit_code IS NOT NULL AND exit_code != 0');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT * FROM command_history
      ${whereClause}
      ORDER BY start_time DESC
      LIMIT ?
    `;

    params.push(limit);
    const rows = this.db.all(sql, params);
    return rows.map(this.mapRowToRecord);
  }

  public getCommandById(id: string): CommandRecord | null {
    const row = this.db.get('SELECT * FROM command_history WHERE id = ?', [id]);
    return row ? this.mapRowToRecord(row) : null;
  }

  public getCommandByIndex(index: number, sessionId?: string): CommandRecord | null {
    if (index === 0) return null;

    const condition = sessionId ? 'WHERE session_id = ?' : '';
    const params = sessionId ? [sessionId] : [];

    let sql: string;
    if (index < 0) {
      const offset = Math.abs(index) - 1;
      sql = `SELECT * FROM command_history ${condition} ORDER BY start_time DESC LIMIT 1 OFFSET ?`;
      params.push(offset);
    } else {
      const offset = index - 1;
      sql = `SELECT * FROM command_history ${condition} ORDER BY start_time ASC LIMIT 1 OFFSET ?`;
      params.push(offset);
    }

    const row = this.db.get(sql, params);
    return row ? this.mapRowToRecord(row) : null;
  }

  public searchCommands(query: string, limit: number = 10): CommandRecord[] {
    const sql = `
      SELECT * FROM command_history
      WHERE command LIKE ? OR output LIKE ?
      ORDER BY start_time DESC
      LIMIT ?
    `;
    const pattern = `%${query}%`;
    const rows = this.db.all(sql, [pattern, pattern, limit]);
    return rows.map(this.mapRowToRecord);
  }

  public getLastFailedCommand(sessionId?: string): CommandRecord | null {
    const condition = sessionId
      ? 'WHERE session_id = ? AND exit_code IS NOT NULL AND exit_code != 0'
      : 'WHERE exit_code IS NOT NULL AND exit_code != 0';
    const params = sessionId ? [sessionId] : [];

    const sql = `
      SELECT * FROM command_history
      ${condition}
      ORDER BY start_time DESC
      LIMIT 1
    `;

    const row = this.db.get(sql, params);
    return row ? this.mapRowToRecord(row) : null;
  }

  public getStats(): { totalCommands: number; totalSessions: number; dbSizeBytes: number } {
    const totalRow = this.db.get('SELECT COUNT(*) as count FROM command_history') as any;
    const sessionRow = this.db.get('SELECT COUNT(DISTINCT session_id) as count FROM command_history') as any;

    let dbSizeBytes = 0;
    try {
      const filename = this.db.filePath;
      if (filename && filename !== ':memory:' && existsSync(filename)) {
        dbSizeBytes = statSync(filename).size;
      }
    } catch (_) {}

    return {
      totalCommands: totalRow?.count ?? 0,
      totalSessions: sessionRow?.count ?? 0,
      dbSizeBytes,
    };
  }

  public close(): void {
    this.db.close();
  }

  private mapRowToRecord(row: any): CommandRecord {
    return {
      id: row.id,
      sessionId: row.session_id,
      cwd: row.cwd,
      prompt: row.prompt,
      command: row.command,
      output: row.output,
      exitCode: row.exit_code,
      historyId: row.history_id,
      startTime: row.start_time,
      endTime: row.end_time,
      durationMs: row.duration_ms,
      outputTruncated: Boolean(row.output_truncated),
      outputObservedBytes: row.output_observed_bytes,
      createdAt: row.created_at,
    };
  }
}
