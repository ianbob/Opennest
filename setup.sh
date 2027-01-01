#!/bin/bash
# OpenNest Global: one-time server setup for Ubuntu (run as root from /opt/opennest).
# Does DEPLOY.md steps 3, 4, 5 (after unzip), 6, 7, 8 and 10. Safe to run again.
set -e
export DEBIAN_FRONTEND=noninteractive
APP=/opt/opennest
echo "== 1/7 Updating Ubuntu"
apt-get update -y
apt-get -o Dpkg::Options::=--force-confold upgrade -y
apt-get install -y unzip sqlite3 ufw curl gnupg debian-keyring debian-archive-keyring apt-transport-https ca-certificates
timedatectl set-timezone Africa/Nairobi || true
echo "== 2/7 Firewall"
ufw allow OpenSSH; ufw allow 80; ufw allow 443; ufw --force enable
echo "== 3/7 Node 22"
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v
echo "== 4/7 App user, folders and settings"
id hub >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin hub
mkdir -p $APP/data
[ -f $APP/.env ] || cp $APP/.env.example $APP/.env
chown -R hub:hub $APP; chmod 600 $APP/.env
echo "== 5/7 Process manager (systemd)"
cp $APP/opennest.service.example /etc/systemd/system/opennest.service
systemctl daemon-reload
systemctl enable opennest
systemctl restart opennest
echo "== 6/7 HTTPS with Caddy and Let's Encrypt"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi
cp $APP/Caddyfile.example /etc/caddy/Caddyfile
systemctl enable caddy; systemctl restart caddy
echo "== 7/7 Nightly backups at 02:00"
cat > /usr/local/bin/opennest-backup <<'SCRIPT'
#!/bin/sh
set -e
mkdir -p /var/backups/opennest
F=/var/backups/opennest/hub-$(date +%F).db
sqlite3 /opt/opennest/data/hub.db ".backup '$F'"
gzip -f "$F"
find /var/backups/opennest -name 'hub-*.db.gz' -mtime +14 -delete
SCRIPT
chmod 700 /usr/local/bin/opennest-backup
echo '0 2 * * * root /usr/local/bin/opennest-backup' > /etc/cron.d/opennest-backup
sleep 3
/usr/local/bin/opennest-backup && ls -lh /var/backups/opennest
echo
systemctl is-active opennest caddy
curl -s -o /dev/null -w "local app answers: HTTP %{http_code}\n" http://localhost:3000/
echo "SETUP FINISHED"
