const { Client } = require("pg");

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  try {
    await client.query(`
      DROP TABLE IF EXISTS
        budgets,
        transactions,
        chat_messages,
        simulations,
        categories,
        users
      CASCADE;

      DROP SCHEMA IF EXISTS drizzle CASCADE;
    `);

    console.log("Database reset successfully.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});