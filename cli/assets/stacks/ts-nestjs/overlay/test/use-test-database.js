// e2e tests delete data, so they only ever run against a database whose name ends with "_test".
for (const file of ['.env', '../../.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Optional file.
  }
}
const url = process.env.DATABASE_URL_TEST;
if (!url || !new URL(url).pathname.endsWith('_test')) {
  throw new Error('DATABASE_URL_TEST must point to a database whose name ends with "_test"');
}
process.env.DATABASE_URL = url;
