#!/usr/bin/env bash
# BE-9.4: prepares a fresh Ubuntu 24.04 VPS for the portal (docs/ops/deployment.md, "Server day").
#
#   sudo bash harden-server.sh setup --user deploy   # once, on a new server, as root
#   sudo bash harden-server.sh check                 # any time: prints what is and is not in place
#
# setup (idempotent, safe to run again):
#   - security updates now, and unattended-upgrades for security updates from then on
#   - a non-root deploy user in the docker group, with root's SSH keys
#   - SSH: keys only (no passwords), root by key only
#   - ufw: deny incoming except 22, 80 and 443
#   - Docker Engine and the compose plugin from Docker's own apt repository
#   - a 2 GB swap file when the server has none (the containers' limits add up to ~3.5 GB of 4 GB)
#
# It refuses to switch off SSH passwords unless the deploy user has a key, so you cannot lock
# yourself out. Keep your current SSH session open until you have logged in again as the user.
set -euo pipefail

mode=${1:-}
shift || true
user=deploy
while (($# > 0)); do
  case $1 in
    --user) user=$2; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

log() { printf '%s  %s\n' "$(date +%H:%M:%S)" "$*"; }
need_root() { [[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }; }

check() {
  local failed=0
  ok() { printf 'OK    %s\n' "$*"; }
  no() { printf 'FAIL  %s\n' "$*"; failed=1; }

  # shellcheck source=/dev/null
  . /etc/os-release
  if [[ ${VERSION_ID:-} == 24.04 ]]; then ok "Ubuntu 24.04"; else no "Ubuntu ${VERSION_ID:-?} (24.04 expected)"; fi

  local sshd
  sshd=$(sshd -T 2>/dev/null || true)
  if grep -qx 'passwordauthentication no' <<<"$sshd"; then ok "SSH: passwords off"
  else no "SSH: password login is allowed"; fi
  if grep -qx 'kbdinteractiveauthentication no' <<<"$sshd"; then ok "SSH: keyboard-interactive off"
  else no "SSH: keyboard-interactive login is allowed"; fi
  if grep -Eqx 'permitrootlogin (no|prohibit-password|without-password)' <<<"$sshd"; then
    ok "SSH: root by key only (or not at all)"
  else no "SSH: root can log in with a password"; fi

  local ufw open
  ufw=$(ufw status verbose 2>/dev/null || true)
  open=$(grep -Eo '^[0-9]+(/tcp)?' <<<"$ufw" | sed 's|/tcp||' | sort -un | tr '\n' ' ' || true)
  if [[ $ufw == *"Status: active"* && $ufw == *"deny (incoming)"* ]]; then
    ok "ufw active, incoming denied by default"
  else no "ufw is not active with incoming denied"; fi
  if [[ $open == "22 80 443 " ]]; then ok "ufw allows only 22, 80, 443"
  else no "ufw allows: ${open:-nothing}(expected 22 80 443)"; fi

  local periodic
  periodic=$(apt-config dump APT::Periodic::Unattended-Upgrade 2>/dev/null || true)
  if [[ $periodic == *'"1"'* ]] && systemctl is-enabled --quiet unattended-upgrades 2>/dev/null; then
    ok "unattended-upgrades on"
  else no "unattended-upgrades not enabled"; fi

  local groups
  groups=$(id -nG "$user" 2>/dev/null || true)
  if [[ " $groups " == *" docker "* ]]; then ok "user $user in the docker group"
  else no "user $user missing or not in the docker group"; fi
  if [[ -s /home/$user/.ssh/authorized_keys ]]; then ok "user $user has an SSH key"
  else no "user $user has no SSH key"; fi

  if docker compose version >/dev/null 2>&1; then ok "Docker with the compose plugin"
  else no "Docker or the compose plugin is missing"; fi
  if [[ -n $(swapon --show --noheadings 2>/dev/null || true) ]]; then ok "swap on"; else no "no swap"; fi

  return "$failed"
}

setup() {
  need_root
  export DEBIAN_FRONTEND=noninteractive

  log "Security updates"
  apt-get update -q
  apt-get upgrade -y -q
  apt-get install -y -q ufw unattended-upgrades ca-certificates curl
  cat >/etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
  systemctl enable --now unattended-upgrades

  log "Docker Engine and compose plugin (Docker's apt repository)"
  if ! command -v docker >/dev/null; then
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    # shellcheck source=/dev/null
    . /etc/os-release
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME} stable" \
      >/etc/apt/sources.list.d/docker.list
    apt-get update -q
    apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  systemctl enable --now docker

  log "Deploy user: $user"
  id "$user" >/dev/null 2>&1 || adduser --disabled-password --gecos '' "$user"
  usermod -aG docker "$user"
  install -d -m 700 -o "$user" -g "$user" "/home/$user/.ssh"
  if [[ -s /root/.ssh/authorized_keys ]]; then
    touch "/home/$user/.ssh/authorized_keys"
    while read -r key; do
      [[ -z $key ]] || grep -qxF "$key" "/home/$user/.ssh/authorized_keys" ||
        echo "$key" >>"/home/$user/.ssh/authorized_keys"
    done </root/.ssh/authorized_keys
  fi
  [[ -f /home/$user/.ssh/authorized_keys ]] &&
    chown "$user:$user" "/home/$user/.ssh/authorized_keys" && chmod 600 "/home/$user/.ssh/authorized_keys"

  log "SSH: keys only"
  if [[ -s /home/$user/.ssh/authorized_keys ]]; then
    cat >/etc/ssh/sshd_config.d/10-asafa.conf <<'CONF'
# harden-server.sh (BE-9.4): keys only.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
CONF
    sshd -t
    systemctl reload ssh
  else
    log "SKIPPED: $user has no SSH key yet. Add one to /home/$user/.ssh/authorized_keys and run setup again."
  fi

  log "Firewall: 22, 80, 443"
  # Docker publishes ports past ufw's rules; only Nginx publishes any (80, 443), which are open
  # anyway, and infra/scripts/check-compose.sh fails if another service ever does.
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow 22/tcp
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable

  log "Swap"
  if [[ -z $(swapon --show --noheadings) ]]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  fi

  log "Done. Check from a second terminal: ssh $user@<server> before closing this session."
  check || true
}

case $mode in
  setup) setup ;;
  check) check ;;
  *)
    echo "Usage: $0 setup [--user deploy] | check [--user deploy]" >&2
    exit 2
    ;;
esac
