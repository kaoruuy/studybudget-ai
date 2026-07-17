import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
  ssl: process.env.PGSSL === "disable" ? false : { rejectUnauthorized: false },
});
const prisma = new PrismaClient({ adapter });

const categoryNames = [
  "Food",
  "Grocery",
  "Transportation",
  "Shopping",
  "Housing",
  "Study",
  "Travel",
  "Entertainment",
  "Other",
];

await Promise.all(
  categoryNames.map((name) =>
    prisma.category.upsert({ where: { name }, update: {}, create: { name } }),
  ),
);

await prisma.$disconnect();
