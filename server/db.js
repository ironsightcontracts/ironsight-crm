import pg from "pg";

export function createClient() {
  const connectionString =
    process.env.SUPABASE_CONNECTION_POOLER ||
    process.env.SUPABASE_CONNECTION_STRING;
  if (!connectionString) {
    throw new Error(
      "Set SUPABASE_CONNECTION_POOLER or SUPABASE_CONNECTION_STRING in .env"
    );
  }
  return new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });
}

export async function withDb(fn) {
  const client = createClient();
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export async function requireUser(req) {
  const authorization = req.headers.authorization;
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!token || !supabaseUrl || !anonKey) {
    const err = new Error("Authentication is required");
    err.statusCode = 401;
    throw err;
  }

  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const err = new Error("Your session has expired. Please sign in again.");
    err.statusCode = 401;
    throw err;
  }
  return response.json();
}

export async function getOrganizationId(db, userId) {
  const { rows } = await db.query(
    `select organization_id from organization_members where user_id = $1`,
    [userId]
  );
  return rows[0]?.organization_id || null;
}
