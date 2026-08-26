# =============================================================================
# vanilla-js-template 任务入口（唯一权威来源，CI 与本地共用同一套 recipe）
#
# 命名说明：just 的 recipe 名不支持冒号字符（实测 just 1.x 解析报错），
# 因此统一采用连字符命名，与 ARCHITECTURE.md § 8.2 规范示例一致。
# README/AGENTS 正文中出现的 `just test:unit` / `just db:migrate` 等写法
# 分别对应本文件的 `just test-unit` / `just db-migrate`。
# =============================================================================
set dotenv-load := true

port          := env_var_or_default("PORT", "3199")
dev_web_port  := env_var_or_default("DEV_WEB_PORT", "5174")

# 内部守卫：引用尚未落地的脚本时给出明确提示而不是晦涩的模块错误
_require script:
    @[ -f "{{script}}" ] || { echo "[just] 脚本尚未实现：{{script}}"; exit 127; }

default:
    @just --list

# -----------------------------------------------------------------------------
# 开发
# -----------------------------------------------------------------------------

# 本地并行启动：后端 API(:{{port}}) + 前端同源开发服务(:{{dev_web_port}})
dev: (_require "scripts/dev-server.mjs")
    node apps/server/src/entry.node.js &
    node scripts/dev-server.mjs &
    wait

# -----------------------------------------------------------------------------
# 测试（ARCHITECTURE.md § 7）
# -----------------------------------------------------------------------------

test: test-unit test-integration

test-unit:
    node --test 'apps/server/tests/unit/*.test.js' 'apps/web/tests/unit/*.test.js'

test-integration:
    node --test 'apps/server/tests/integration/*.test.js'

test-e2e: (_require "scripts/run-e2e.mjs")
    node scripts/run-e2e.mjs

# -----------------------------------------------------------------------------
# 静态检查与格式化（自研脚本替代 ESLint/Prettier，见 scripts/）
# -----------------------------------------------------------------------------

lint:
    node scripts/check-module-boundaries.mjs
    node scripts/check-style-literals.mjs
    node scripts/check-i18n-keys.mjs

fmt: (_require "scripts/fmt.mjs")
    node scripts/fmt.mjs

# -----------------------------------------------------------------------------
# 数据库（AGENTS.md § 8）
# -----------------------------------------------------------------------------

db-migrate: (_require "scripts/migrate.mjs")
    node scripts/migrate.mjs

db-new-migration name: (_require "scripts/generate-migration.mjs")
    node scripts/generate-migration.mjs "{{name}}"

db-seed: (_require "scripts/seed.mjs")
    node scripts/seed.mjs

# -----------------------------------------------------------------------------
# 鉴权辅助
# -----------------------------------------------------------------------------

auth-set-password: (_require "scripts/hash-password.mjs")
    node scripts/hash-password.mjs

# -----------------------------------------------------------------------------
# 构建
# -----------------------------------------------------------------------------

build:
    node scripts/build-web.mjs
    node scripts/build-server.mjs

# -----------------------------------------------------------------------------
# 部署（各平台手册见 docs/deploy/<platform>.md；CLI 以独立可执行文件调用，
# 属 Tier 2 开发态工具，不得 import 进 apps/*/src —— ADR-0001）
# -----------------------------------------------------------------------------

deploy-cloudflare: build (_require "wrangler.toml")
    wrangler deploy

deploy-vercel: build
    vercel deploy --prod

deploy-deno: build
    deployctl deploy --project=vanilla-js-template apps/server/src/entry.deno.js

deploy-docker: build
    docker build -t vanilla-js-template .
