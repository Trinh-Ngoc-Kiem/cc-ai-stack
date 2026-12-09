#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: jest
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: vi }
FIXTURE
mkdir -p "$(dirname docs/prd.md)"
cat > docs/prd.md <<'FIXTURE'
# Yêu cầu sản phẩm: task-app

- **Trạng thái:** Đã duyệt
- **Cập nhật:** 2026-12-01

## Mục tiêu
Một người theo dõi công việc hằng ngày và thấy việc nào quá hạn.

## Người dùng
Một chủ sở hữu đăng nhập từ trình duyệt.

## Use case
- UC-01 (bắt buộc): đăng nhập bằng email và mật khẩu.
- UC-02 (bắt buộc): thêm, sửa, hoàn thành và xoá việc có hạn.
- UC-03 (bắt buộc): xem danh sách việc quá hạn và việc hôm nay.

## Yêu cầu phi chức năng
Chạy tốt trên trình duyệt di động. Sao lưu dữ liệu hằng ngày.

## Ngoài phạm vi
Nhóm, chia sẻ, ứng dụng native.

## Câu hỏi mở
Không có.
FIXTURE
mkdir -p "$(dirname docs/architecture.md)"
cat > docs/architecture.md <<'FIXTURE'
# Kiến trúc: task-app

- **Trạng thái:** Đã duyệt
- **Cập nhật:** 2026-12-02

## Overview
NestJS API with Prisma on PostgreSQL, Next.js web app, JWT sessions, Docker Compose on one VPS.

## Containers
Web (Next.js), API (NestJS), Database (PostgreSQL).

## Infrastructure
Dev and prod environments on a VPS, deployed with GitHub Actions.
FIXTURE
