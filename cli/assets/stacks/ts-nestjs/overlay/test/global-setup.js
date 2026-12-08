const { execSync } = require('node:child_process');

module.exports = () => {
  require('./use-test-database');
  execSync('pnpm exec prisma migrate deploy', { stdio: 'inherit', env: process.env });
};
