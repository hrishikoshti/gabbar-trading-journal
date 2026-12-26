# GABBAR v2.0 — PostgreSQL 18 Deployment & Operations Guide

## 1. Local Setup (WSL / Docker Desktop)
```bash
# 1. Unzip into your repository folder & remove any legacy SQLite files
# (Also move/delete ./gittoken outside the repo!)
cp .env.example .env
nano .env   # Replace CHANGE_ME passwords (tip: openssl rand -base64 24)

# 2. Generate updated package-lock.json & run unit tests
npm install
npm test

# 3. Boot PostgreSQL 18 + GABBAR v2 locally
docker compose up --build -d
curl -fsS http://127.0.0.1:3000/health
```

## 2. Production Deploy to AWS EC2 (`gabbar.hrishikoshti.com`)
1. **Create `.env` on EC2 first** (never commit `.env` to Git):
   ```bash
   ssh -i ~/.ssh/gabbar-key.pem ubuntu@YOUR_EC2_IP
   cd ~/gabbar-trading-journal
   cat << 'EOF' > .env
   NODE_ENV=production
   PORT=3000
   POSTGRES_DB=gabbar
   POSTGRES_USER=gabbar_admin
   POSTGRES_PASSWORD=GENERATE_STRONG_ADMIN_PASS
   APP_DB_USER=gabbar_app
   APP_DB_PASSWORD=GENERATE_STRONG_APP_PASS
   DEFAULT_CAPITAL=500000
   EOF
   chmod 600 .env
   ```
2. **Push from local WSL** — GitHub Actions runs `npm test`, builds Docker, smoke-tests against Postgres 18, and deploys to EC2 automatically:
   ```bash
   git add -A
   git commit -m "Upgrade GABBAR to v2.0 (PostgreSQL 18, Pyramiding, 4 Skins & SEPA Quest XP)"
   git push origin main
   ```

## 3. Free PostgreSQL GUI Tools (Zero Public Port Exposure)
* **DBeaver Community (Recommended on Windows laptop):**
  Connect via built-in **SSH Tunnel** (`Host: EC2_IP`, `User: ubuntu`, `Key: ~/.ssh/gabbar-key.pem`) → PostgreSQL `127.0.0.1:5432`, DB `gabbar`, user `gabbar_admin`. Zero RAM impact on `t3.micro`.
* **Built-in Adminer Web GUI (On-Demand):**
  ```bash
  # On EC2: start only when needed (~20 MB RAM)
  docker compose --profile tools up -d adminer
  # From local WSL: tunnel securely
  ssh -i ~/.ssh/gabbar-key.pem -L 8080:127.0.0.1:8080 ubuntu@YOUR_EC2_IP
  # Open http://localhost:8080 in Brave (System: PostgreSQL, Server: db)
  # When finished on EC2: docker compose --profile tools stop adminer
  ```

## 4. ACID Backups & Recovery
```bash
chmod +x scripts/backup.sh scripts/restore.sh
./scripts/backup.sh
# Optional daily 2 AM cron backup on EC2:
# (crontab -l 2>/dev/null; echo "0 2 * * * /home/ubuntu/gabbar-trading-journal/scripts/backup.sh >> /home/ubuntu/backup.log 2>&1") | crontab -
```
