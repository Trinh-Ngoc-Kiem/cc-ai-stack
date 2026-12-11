#!/usr/bin/env bash
set -euo pipefail
mkdir -p .claude-stack scripts
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: shop
ai: { agents: [claude-code], lang: vi }
FIXTURE
cat > .claude-stack/managed.json <<'FIXTURE'
{ "schemaVersion": 1, "files": { "scripts/deploy.sh": "0" }, "generator": { "version": "0.9.0" } }
FIXTURE
printf '#!/usr/bin/env bash\necho deploy\n' > scripts/deploy.sh
git init -q -b main && git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm initial
git switch -qc chore/cc-ai-stack-update-0.10.0
cat > scripts/deploy.sh <<'FIXTURE'
#!/usr/bin/env bash
<<<<<<< yours
echo my deploy
=======
echo new deploy
>>>>>>> cc-ai-stack 0.10.0
FIXTURE
sed -i 's/0.9.0/0.10.0/' .claude-stack/managed.json
