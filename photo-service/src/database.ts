import pg from "pg";
const { Pool } = pg;

const connectionString = process.env.DATABASE_FOTOS_URL;
if (!connectionString) {
  throw new Error("Missing required environment variable: DATABASE_FOTOS_URL");
}

export const pool = new Pool({ connectionString });

export async function ensureSchema() {
  await pool.query(`
    ALTER TABLE registros_fotos
      ADD COLUMN IF NOT EXISTS mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      ADD COLUMN IF NOT EXISTS status_processamento VARCHAR(32) NOT NULL DEFAULT 'concluido',
      ADD COLUMN IF NOT EXISTS tentativas_processamento INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS erro_processamento TEXT;
  `);
}
