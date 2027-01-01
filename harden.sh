#!/bin/bash
# OpenNest Global: server security check and hardening for the Ubuntu VPS. Run as root from the console.
#   bash /opt/opennest/harden.sh check   -> only reads and reports. Changes nothing.
#   bash /opt/opennest/harden.sh apply   -> safe hardening that cannot lock anyone out of the Truehost console:
#        automatic security updates, fail2ban, tighter file permissions, app reachable only through Caddy,
#        HTTPS-only headers in Caddy, longer backup history (30 days) and a backup check.
#   bash /opt/opennest/harden.sh close-ssh -> ONLY with the owner's go-ahead: closes the SSH port (22) in the firewall.
#        The Truehost noVNC console keeps working (it does not use SSH). Undo: ufw allow OpenSSH
# Safe to run again.
MODE=${1:-check}
APP=/opt/opennest
ok(){ echo "  OK    $*"; } ; warn(){ echo "  FIX   $*"; } ; info(){ echo "  INFO  $*"; }

check() {
  echo "== OpenNest server check $(date '+%F %H:%M %Z')"
  . /etc/os-release 2>/dev/null; info "Ubuntu ${VERSION_ID:-?}, kernel $(uname -r), up $(uptime -p 2>/dev/null)"
  [ -f /var/run/reboot-required ] && warn "a restart is needed to finish updates" || ok "no restart pending"
  n=$(apt-get -s upgrade 2>/dev/null | grep -c '^Inst'); s=$(apt-get -s upgrade 2>/dev/null | grep '^Inst' | grep -ci security)
  [ "$n" = 0 ] && ok "all packages up to date" || warn "$n updates waiting ($s security)"
  if dpkg -s unattended-upgrades >/dev/null 2>&1 && grep -qs '"1"' /etc/apt/apt.conf.d/20auto-upgrades; then ok "automatic security updates on"; else warn "automatic security updates off"; fi
  if ufw status 2>/dev/null | grep -q 'Status: active'; then ok "firewall on: $(ufw status | awk '/ALLOW/ && !/v6/{print $1}' | sort -u | tr '\n' ' ')"; else warn "firewall (ufw) is OFF"; fi
  ss -ltnH 2>/dev/null | awk '{print $4}' | grep -q ':22$' && info "SSH port 22 is listening (Truehost console does not need it)" || ok "SSH not listening"
  sshd -T 2>/dev/null | grep -E '^(permitrootlogin|passwordauthentication) ' | sed 's/^/  INFO  ssh /'
  systemctl is-active --quiet fail2ban && ok "fail2ban running ($(fail2ban-client status 2>/dev/null | sed -n 's/.*Jail list:\s*//p'))" || warn "fail2ban not running"
  if ss -ltnH | awk '{print $4}' | grep -qE '^(0\.0\.0\.0|\*|\[::\]):3000$'; then warn "app port 3000 open on all addresses (should be 127.0.0.1 only)"; else ok "app port 3000 only on this machine"; fi
  info "listening: $(ss -ltnH | awk '{print $4}' | sort -u | tr '\n' ' ')"
  systemctl is-active --quiet opennest && ok "opennest running ($(node -v 2>/dev/null), app $(node -p "require('$APP/package.json').version" 2>/dev/null))" || warn "opennest NOT running"
  systemctl is-active --quiet caddy && ok "caddy running ($(caddy version 2>/dev/null | cut -d' ' -f1))" || warn "caddy NOT running"
  grep -qs 'Strict-Transport-Security' /etc/caddy/Caddyfile && ok "Caddy sends HSTS" || info "Caddy has no HSTS line (the app sends it from 1.11.0)"
  p=$(stat -c '%a %U' $APP/.env 2>/dev/null); [ "${p%% *}" = 600 ] && ok ".env private ($p)" || warn ".env permissions $p (want 600 hub)"
  p=$(stat -c '%a' $APP/data 2>/dev/null); [ "$p" = 700 ] && ok "data folder private" || warn "data folder permissions $p (want 700)"
  grep -qs '^COOKIE_SECURE=1' $APP/.env && ok "secure cookies on" || warn "COOKIE_SECURE=1 missing in .env"
  grep -qs '^MPESA_CALLBACK_SECRET=..........' $APP/.env && ok "M-Pesa callback secret set" || info "M-Pesa callback secret empty (fine while M-Pesa is off)"
  l=$(ls -1t /var/backups/opennest/hub-*.db.gz 2>/dev/null | head -1)
  if [ -n "$l" ] && [ $(( $(date +%s) - $(stat -c %Y "$l") )) -lt 172800 ]; then ok "latest backup $(basename $l) ($(du -h "$l" | cut -f1)), $(ls /var/backups/opennest/hub-*.db.gz | wc -l) kept"; else warn "no backup in the last 2 days"; fi
  [ -n "$l" ] && (gunzip -c "$l" > /tmp/bk-check.db && sqlite3 /tmp/bk-check.db 'PRAGMA integrity_check' | grep -qx ok && ok "latest backup opens and is intact" || warn "latest backup failed the integrity check"; rm -f /tmp/bk-check.db)
  info "disk: $(df -h / | awk 'NR==2{print $5" used of "$2}')"
  info "failed SSH logins (last 24h): $(journalctl -u ssh -u sshd --since '24 hours ago' 2>/dev/null | grep -ci 'failed\|invalid')"
  echo "== check finished"
}

apply() {
  set -e; export DEBIAN_FRONTEND=noninteractive
  echo "== 1/6 Security updates now, then automatically every day"
  apt-get update -y >/dev/null
  apt-get install -y unattended-upgrades fail2ban sqlite3 >/dev/null
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\nAPT::Periodic::AutocleanInterval "7";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  unattended-upgrade -v >/dev/null 2>&1 || true
  echo "== 2/6 fail2ban (blocks addresses that keep guessing SSH passwords)"
  printf '[DEFAULT]\nbantime = 1h\nfindtime = 10m\nmaxretry = 5\nbackend = systemd\n\n[sshd]\nenabled = true\n' > /etc/fail2ban/jail.d/opennest.local
  systemctl enable fail2ban >/dev/null 2>&1; systemctl restart fail2ban
  echo "== 3/6 File permissions"
  chown -R hub:hub $APP; chmod 600 $APP/.env; chmod 700 $APP/data; chmod 600 $APP/data/* 2>/dev/null || true
  mkdir -p /var/backups/opennest; chmod 700 /var/backups/opennest; chmod 600 /var/backups/opennest/* 2>/dev/null || true
  grep -q '^COOKIE_SECURE=' $APP/.env && sed -i 's/^COOKIE_SECURE=.*/COOKIE_SECURE=1/' $APP/.env || echo 'COOKIE_SECURE=1' >> $APP/.env
  echo "== 4/6 Caddy: app only through HTTPS, security headers"
  cp /etc/caddy/Caddyfile /root/Caddyfile.before-harden 2>/dev/null || true
  cp $APP/Caddyfile.example /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { echo "Caddyfile check failed: putting the old one back"; cp /root/Caddyfile.before-harden /etc/caddy/Caddyfile; }
  systemctl reload caddy || systemctl restart caddy
  echo "== 5/6 Backups: keep 30 days, private files"
  sed -i 's/-mtime +14/-mtime +30/' /usr/local/bin/opennest-backup
  grep -q 'chmod 600' /usr/local/bin/opennest-backup || sed -i 's#^gzip -f "\$F"#gzip -f "$F"; chmod 600 "$F.gz"#' /usr/local/bin/opennest-backup
  /usr/local/bin/opennest-backup
  echo "== 6/6 Firewall: make sure it is on (SSH rule left as it is)"
  ufw status | grep -q 'Status: active' || { ufw allow OpenSSH; ufw allow 80; ufw allow 443; ufw --force enable; }
  ufw deny 3000/tcp >/dev/null 2>&1 || true
  systemctl restart opennest; sleep 2
  set +e; check
  curl -s -o /dev/null -w "  INFO  site through Caddy: HTTP %{http_code}\n" https://opennestglobal.co.ke/
  echo "HARDEN FINISHED"
}

case "$MODE" in
  check) check ;;
  apply) apply ;;
  close-ssh) ufw delete allow OpenSSH; ufw delete allow 22/tcp 2>/dev/null; ufw status; echo "SSH port closed in the firewall. Undo: ufw allow OpenSSH" ;;
  *) echo "Use: bash $APP/harden.sh check | apply | close-ssh" ;;
esac
