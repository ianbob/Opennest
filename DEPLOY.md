# Put OpenNest Global online at opennestglobal.co.ke

A step-by-step guide for a Truehost Ubuntu VPS. You do not need to be technical: copy each grey box exactly, paste it into the server window, and press Enter. Allow about 1 to 2 hours the first time.

**Keep passwords private.** Never paste your root password, Truehost login or M-Pesa keys into a chat, an email or a shared document. Only type them into the Truehost client area or the server window.

## What you need before you start

1. **The Truehost VPS welcome email.** It gives the server's **IP address** (four numbers with dots, like 102.x.x.x), the user name **root** and the **root password**. You can also find the IP in the Truehost client area under **Services > My Services**, then click your VPS.
2. **The operating system is Ubuntu 24.04** (22.04 also works). If you were given something else, ask Truehost support to "reinstall the VPS with Ubuntu 24.04 64-bit".
3. **Your Truehost client area login**, where opennestglobal.co.ke is registered.
4. **The app file `opennest-global.zip`** downloaded to your computer.

Write the IP address down. Below, wherever you see `YOUR.VPS.IP`, type your own IP instead.

## Step 1. Point opennestglobal.co.ke to the VPS

Do this first, because the change takes from a few minutes to a few hours to spread across the internet.

1. Log in to the Truehost client area.
2. Go to **Domains > My Domains**, find **opennestglobal.co.ke**, and click **Manage** (or the spanner icon).
3. Open **DNS Management** (it may be called **Manage DNS** or **DNS Zone**).
4. Delete any existing **A** records for `@` (the bare domain) and `www` that point to parking or default hosting. Do not touch **MX** records if you use email on this domain.
5. Add two records:

   | Host / Name | Type | Points to / Value | TTL |
   |---|---|---|---|
   | `@` (or leave blank) | A | `YOUR.VPS.IP` | 300 or Automatic |
   | `www` | A | `YOUR.VPS.IP` | 300 or Automatic |

6. Save.

**If you cannot see DNS Management:** the domain may be using the nameservers of a Truehost shared hosting (cPanel) account. Then either add the same two A records in that cPanel under **Zone Editor**, or open a ticket with Truehost support saying: "Please point opennestglobal.co.ke and www.opennestglobal.co.ke to my VPS IP YOUR.VPS.IP with A records."

**Check it:** open https://dnschecker.org, type `opennestglobal.co.ke`, choose **A**, and search. When most ticks show your VPS IP, it is ready. Carry on with Steps 2 to 7 while you wait.

## Step 2. Open a window to the server

- **Windows 10 or 11:** click Start, type **PowerShell**, open it, then type:

      ssh root@YOUR.VPS.IP

- **Mac:** open **Terminal** (search with Cmd+Space), then type the same line.

The first time it asks "Are you sure you want to continue connecting?": type `yes` and press Enter. Then type the root password from the email. **Nothing shows on screen while you type the password; that is normal.** Press Enter.

You are in when the line ends with `root@...:~#`. Every grey box below is typed into this window.

**Tip:** to paste in PowerShell, right-click. In Mac Terminal, press Cmd+V.

## Step 3. Update the server and switch on the firewall

Paste these one box at a time. The first can take a few minutes. If a pink or purple screen asks about restarting services or keeping a file, press Enter to accept the default.

    apt update && apt upgrade -y

    timedatectl set-timezone Africa/Nairobi
    apt install -y unzip sqlite3 ufw curl

Now the firewall. It lets in only the secure connection you are using and web traffic:

    ufw allow OpenSSH
    ufw allow 80
    ufw allow 443
    ufw --force enable

**Change the root password** to one only you know (it was sent by email). Type the new one twice; again nothing shows on screen:

    passwd

Store it in a password manager or a safe place.

## Step 4. Install Node 22

    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt install -y nodejs
    node -v

The last line must print **v22.13** or higher (for example `v22.21.1`). If it prints something lower or an error, stop and ask for help.

## Step 5. Upload the app

**On Windows (easiest): use WinSCP.**
1. Download and install WinSCP from https://winscp.net.
2. Open it. File protocol **SFTP**, Host name `YOUR.VPS.IP`, Port `22`, User name `root`, Password your root password. Click **Login** and accept the key.
3. On the right side (the server), go to the `/root` folder.
4. Drag `opennest-global.zip` from your computer (left side) into it.

**On Mac:** in a **new** Terminal window (not the server one), type this, replacing the path if your file is somewhere else:

    scp ~/Downloads/opennest-global.zip root@YOUR.VPS.IP:/root/

Back in the server window, unpack the app and create the user it runs as:

    unzip -o /root/opennest-global.zip -d /opt
    useradd --system --no-create-home --shell /usr/sbin/nologin hub
    mkdir -p /opt/opennest/data
    cp -n /opt/opennest/.env.example /opt/opennest/.env
    chown -R hub:hub /opt/opennest
    chmod 600 /opt/opennest/.env
    ls /opt/opennest

The last line should list files such as `server.js`, `public` and `DEPLOY.md`.

## Step 6. Settings

The settings file is already filled in for opennestglobal.co.ke. Look at it:

    cat /opt/opennest/.env

Check that it says `COOKIE_SECURE=1` and `PUBLIC_URL=https://opennestglobal.co.ke`. M-Pesa and UN Comtrade lines can stay blank for now. To change anything later, type `nano /opt/opennest/.env`, edit with the arrow keys, then press **Ctrl+O**, **Enter**, **Ctrl+X** to save and leave.

## Step 7. Keep the app running (process manager)

systemd, which comes with Ubuntu, starts the app, restarts it if it ever stops, and starts it again after a reboot.

    cp /opt/opennest/opennest.service.example /etc/systemd/system/opennest.service
    systemctl daemon-reload
    systemctl enable --now opennest
    systemctl status opennest --no-pager

You should see **active (running)** in green and a line saying `OpenNest Global on http://127.0.0.1:3000`. A yellow "SQLite is an experimental feature" warning is normal.

## Step 8. HTTPS with a free Let's Encrypt certificate

We use **Caddy**. It fetches the free Let's Encrypt certificate by itself and renews it before it expires, so there is nothing to remember. **Step 1 must be finished first** (dnschecker shows your IP), or the certificate request fails.

Install Caddy:

    apt install -y debian-keyring debian-archive-keyring apt-transport-https
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
    chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
    apt update && apt install -y caddy

Give it the OpenNest settings and restart it:

    cp /opt/opennest/Caddyfile.example /etc/caddy/Caddyfile
    systemctl restart caddy
    systemctl status caddy --no-pager

Wait one minute, then open **https://opennestglobal.co.ke** in your browser. You should see the padlock and the OpenNest Global sign-in page.

## Step 9. Create the first administrator

The first person to open the site is asked to create the administrator account. **Do this straight away**, before you share the address with anyone. Use your own email and a strong password that you keep private. Then add staff, exporters, buyers and logistics providers from inside the app.

On a phone, open the address and choose **Add to Home screen** to install it like an app.

## Step 10. Daily database backups

Everything the app stores is in one database file. This sets up a copy every night at 2:00 AM Nairobi time and keeps the last 14 days on the server.

Create the backup script (paste the whole box at once):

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

Run it once now to test:

    /usr/local/bin/opennest-backup && ls -lh /var/backups/opennest

You should see a file like `hub-2026-12-08.db.gz`.

**Keep a copy off the server too.** A backup on the same server is lost if the server is lost. Once a week, open WinSCP (Step 5), go to `/var/backups/opennest`, and drag the newest file to your computer or Google Drive. An administrator can also download a full export from **Setup** inside the app. If Truehost offers VPS snapshots or backups in the client area, switch them on as an extra layer.

**To restore a backup** (only if something went wrong), replacing the date with the one you want:

    systemctl stop opennest
    gunzip -k /var/backups/opennest/hub-2026-12-08.db.gz
    rm -f /opt/opennest/data/hub.db-wal /opt/opennest/data/hub.db-shm
    cp /var/backups/opennest/hub-2026-12-08.db /opt/opennest/data/hub.db
    chown hub:hub /opt/opennest/data/hub.db
    systemctl start opennest

## Email: send login details to new users

The hub can email each new user their sign-in details, and email a new password when you press Reset password. Until email is set up, the hub shows the password on screen with buttons to copy it, or to send it by WhatsApp or SMS from your own phone.

1. Get a mailbox for the domain, for example info@opennestglobal.co.ke. Truehost sells Business Email; Google Workspace and Microsoft 365 also work. (Zoho's free plan does not allow sending from other apps.)
2. Your email provider will give you DNS records (MX, an SPF line such as `v=spf1 include:... ~all`, and a DKIM record). Add them in Truehost: Domains > Manage DNS for opennestglobal.co.ke. These stop your emails landing in spam.
3. From the provider, note the outgoing (SMTP) server name and port. Port 465 means "SSL", port 587 means "STARTTLS".
4. Sign in to the hub as administrator. Go to Setup > Email sending and fill in the server, port, security, the mailbox address as user name, the mailbox password, and the sender address. Press Save, then Send test email. The password is stored only on your server and is never shown again.

If the test says it cannot connect, your VPS provider may block outgoing mail ports. Ask Truehost support to open port 465 or 587 for the VPS.

## Updating the app later

When you get a new `opennest-global.zip`, upload it to `/root` as in Step 5, then:

    /usr/local/bin/opennest-backup
    systemctl stop opennest
    unzip -o /root/opennest-global.zip -d /opt
    chown -R hub:hub /opt/opennest
    systemctl start opennest

Your data and your `.env` settings are kept: the zip contains neither.

## If something does not work

| What you see | What to type or do |
|---|---|
| The site does not open at all | `systemctl status opennest caddy --no-pager` Both should say active (running). |
| App not running | `journalctl -u opennest -n 50 --no-pager` and send the last lines (they contain no passwords) to whoever is helping you. |
| Browser warns "not secure" | DNS was not ready when Caddy started. Check dnschecker.org, then `systemctl restart caddy` and wait a minute. Details: `journalctl -u caddy -n 50 --no-pager` |
| `ssh` says connection refused or timed out | Check the IP. In the Truehost client area, make sure the VPS is running (Start or Reboot it there). |
| Locked out of the server | Use the **VNC / Console** button for your VPS in the Truehost client area, or open a Truehost support ticket. |

Truehost support: open a ticket from the client area, or use the live chat on truehost.co.ke.

## Sample data (for demos)

The `sample` folder holds the same made-up records as the online demo: exporters, buyers, lots, prices, traceability, logistics bids and sustainability records. Every sample record is marked as sample, and every sample login ends in `@sample.opennestglobal.co.ke`.

Load it (your own records are never overwritten):

    /usr/local/bin/opennest-backup
    systemctl stop opennest
    node /opt/opennest/sample/load-sample.js
    chown -R hub:hub /opt/opennest/data
    systemctl start opennest

Sample logins have no password. To use one, an administrator opens **Setup**, finds the login and chooses **Reset password**, which shows a one-time password.

**Remove all sample data before real use:**

    /usr/local/bin/opennest-backup
    systemctl stop opennest
    node /opt/opennest/sample/remove-sample.js
    systemctl start opennest

## Self-onboarding and verifier emails

- Buyers and exporters apply at `https://opennestglobal.co.ke/apply.html` (also linked from the sign-in page). No login is needed.
- Each application appears under **Applications** for staff, with these statuses: Submitted, Under review, Approved, Verification requested, Verified, Rejected. The applicant checks the same status on the apply page with their reference and private code.
- Approving creates the buyer or exporter record and sends the verification request to the body the applicant chose. The letter is written when the application arrives but held until staff approve, so the public form cannot be used to send mail to embassies.
- The Verifiers list is preloaded once with official emails (Kenyan missions abroad and foreign missions in Nairobi from the Ministry of Foreign Affairs Diplomatic Directory, May 2025; KNCCI, KEPROBA, AFA, KEPHIS, DVS from their own sites). Staff can edit or remove them; a removed one is not added back.
- Every email goes through the **Email outbox** on the Applications page. If the mail server cannot be reached, emails wait there and are retried every 10 minutes.

## Forgot password

- The sign-in page has **Forgot password?**. The user types their email and gets a link that works once, for one hour. The page gives the same answer whether or not the email has a login, and requests are rate-limited.
- The reset email goes through the Email outbox. Staff can see that it exists but not the link inside it.
- Until email works, an admin sees "Asked to reset password" on the Users list (Setup). Press **Reset password** there and send the one-time password by WhatsApp or SMS.

## Payments

- **Payments** page for every role: invoices, paying, confirming, and "How I get paid" (each trader's own M-Pesa Paybill/Till/phone, Airtel Money, bank for EFT/RTGS/SWIFT, card payment link from Pesapal/Flutterwave/Paystack/DPO, PayPal, letter of credit bank).
- Money between traders goes straight to the receiver's own account. The hub records it, the receiver (or Ecovive staff) confirms. The hub never holds third-party money: doing that (escrow) needs Central Bank of Kenya authorisation under the National Payment System Act.
- Ecovive commission: when an invoice between traders is paid in full, the hub invoices the commission automatically (default 1.5%, split half and half: 0.75% from the trader who pays and 0.75% from the trader who receives; change under Payments > Settings). Logistics jobs use the logistics rate if one is set under Logistics, otherwise the same rate.
- A paid subscription invoice (KES, with a month) is added to the exporter's billing ledger automatically.
- Letters of credit and documentary collections are recorded as payments with stages (opened, advised, shipped, documents presented, accepted, paid).
- Online payment to Ecovive, switched on by keys in /opt/opennest/.env, then `systemctl restart opennest`:
  - M-Pesa prompt (Safaricom Daraja): MPESA_ENV=live, MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY, MPESA_CALLBACK_SECRET (any long random text), PUBLIC_URL.
  - Pesapal (cards, M-Pesa, Airtel Money): PESAPAL_CONSUMER_KEY, PESAPAL_CONSUMER_SECRET, PESAPAL_ENV=live (leave it out for sandbox testing). The hub registers its own notification address (/api/pay/pesapal/ipn).

## Public showcase (/demo)

`https://<your domain>/demo/` is a view-only showcase to share with anyone. It is the demo page on made-up sample data that lives only in the visitor's browser. Admin and staff roles are removed; visitors can look around as a buyer, an exporter or a logistics provider. The page is served with a security policy that blocks all network calls, so it can never reach the real hub or its data. To update it, replace `public/demo/index.html`.

## Trade management update (version 1.2)

No new settings or software. Update with the usual command under "Updating the app later". On first start the app adds its new tables and columns, and loads the institutions directory (all "Listed only") and the government portal list. Existing invoices keep their amounts; VAT applies only to new platform-fee invoices, using the settings under Commission and VAT (default: VAT registered, 16% standard rate). Check those settings with your tax adviser before the first commission invoice.

## Global Trade Marketplace update (version 1.4)

No new settings or software. Update with the usual command under "Updating the app later". On first start the app loads the 26 product categories (only if there are none yet). Listings made before 1.4 keep showing; they get an HS code and category the next time their business edits them. Check Trade Gateway > My Trade Store for controlled products waiting for review.

## Security (from 1.11.0)

- The app listens only on `127.0.0.1:3000`; visitors reach it only through Caddy (HTTPS). In a container set `HOST=0.0.0.0`.
- Behind Caddy the app reads the visitor's address from `X-Forwarded-For` (only when the connection comes from this machine). Set `TRUST_PROXY=0` if the app is ever exposed directly.
- Sign-in limits: 10 wrong tries per address and email, 30 per email, 50 per address, each per 15 minutes. Easy passwords are refused.
- Sessions are stored only as SHA-256 fingerprints. Staff and administrators are signed out after 12 hours without activity. Changing a password signs out the login's other devices.
- Two-step login (authenticator app codes, with 10 one-time recovery codes) can be turned on by any user under My account. An administrator can remove it for a user who lost their phone (Users, Edit, Remove two-step login).
- Server check: `bash /opt/opennest/harden.sh check` (read-only). Hardening: `bash /opt/opennest/harden.sh apply` (automatic security updates, fail2ban, file permissions, Caddy headers, 30-day backups). Closing SSH port 22: `bash /opt/opennest/harden.sh close-ssh` (the Truehost console still works; undo with `ufw allow OpenSSH`).
