import pg from "pg";

// Dates stay as YYYY-MM-DD strings, and bigint/numeric become numbers. Every
// bigint here is an id or a count, far below 2^53.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export type Pool = pg.Pool;
export type Db = pg.Pool | pg.PoolClient;

export function createPool(connectionString: string, max = 10): Pool {
  return new pg.Pool({ connectionString, max });
}

/**
 * A pool whose connections run as the restricted worker role (see
 * migrations/002_worker.sql).
 */
export function createWorkerPool(connectionString: string, max = 5): Pool {
  return new pg.Pool({
    connectionString,
    max,
    options: "-c role=barbarillion_worker",
  });
}

export async function withTx<T>(pool: Pool, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
