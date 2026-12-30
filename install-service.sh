#!/bin/sh
# Run on an Ubuntu server, from this folder, after you put .env next to package.json.
set -e
if [ ! -f .env ]; then
  echo "Missing .env. Copy the bot token into .env in this folder, then run this again."
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo npm install --omit=dev
sudo useradd --system --home /opt/guildora-bot --shell /usr/sbin/nologin guildora 2>/dev/null || true
sudo mkdir -p /opt/guildora-bot
sudo cp -a package.json package-lock.json src guildora-bot.service /opt/guildora-bot/
sudo cp .env /opt/guildora-bot/.env
sudo chown -R guildora:guildora /opt/guildora-bot
sudo chmod 600 /opt/guildora-bot/.env
cd /opt/guildora-bot && sudo -u guildora npm install --omit=dev
sudo cp /opt/guildora-bot/guildora-bot.service /etc/systemd/system/guildora-bot.service
sudo systemctl daemon-reload
sudo systemctl enable --now guildora-bot
sudo systemctl --no-pager status guildora-bot
