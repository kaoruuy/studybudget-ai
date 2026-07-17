const { Client } = require("pg");

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  const result = await client.query(`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE table_schema IN ('public', 'drizzle')
    ORDER BY table_schema, table_name
  `);

  console.table(result.rows);
  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});