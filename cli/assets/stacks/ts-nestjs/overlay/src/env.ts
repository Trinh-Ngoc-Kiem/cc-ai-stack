// Loads the repository's .env for local runs. Real environment variables take precedence.
for (const file of ['.env', '../../.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Missing file: containers and CI provide the variables directly.
  }
}
