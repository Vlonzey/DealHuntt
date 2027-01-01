// Runs before every test file. Refuse to run against anything except the
// dedicated test database so tests can never mutate prisma/dev.db.
if (process.env.DATABASE_URL !== "file:./test.db") {
  throw new Error(
    `Refusing to run tests against DATABASE_URL=${String(process.env.DATABASE_URL)}. Tests require file:./test.db.`
  );
}
