#!/usr/bin/env bash
set -euo pipefail

PROJECT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$PROJECT"

echo "===== DETECTING IP ADDRESSES ====="

WSL_IP="$(hostname -I | awk '{print $1}')"

WIN_IP="$(powershell.exe -NoProfile -Command 'Get-NetIPAddress -InterfaceAlias "Wi-Fi" -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "169.254*" } | Select-Object -First 1 -ExpandProperty IPAddress' | tr -d '\r')"

if [[ -z "$WSL_IP" || -z "$WIN_IP" ]]; then
    echo "ERROR: Unable to detect Windows or WSL IP."
    exit 1
fi

echo "Windows IP: $WIN_IP"
echo "WSL IP:    $WSL_IP"

BACKUP="$(date +%Y%m%d-%H%M%S)"

cp backend/main.py "backend/main.py.backup-recovery-$BACKUP"
cp backend/.env "backend/.env.backup-recovery-$BACKUP"
cp frontend/.env.local "frontend/.env.local.backup-recovery-$BACKUP"

echo "===== UPDATING PROJECT CONFIGURATION ====="

./venv/bin/python - "$WIN_IP" <<'PY'
import sys
import re
from pathlib import Path

win_ip = sys.argv[1]

# Frontend API URL
frontend_env = Path("frontend/.env.local")
frontend_env.write_text(f"VITE_API_URL=http://{win_ip}:8000\n")

# QR public URL
backend_env = Path("backend/.env")
env_text = backend_env.read_text()

pattern = r"(?m)^QR_PUBLIC_BASE_URL=.*$"
replacement = f"QR_PUBLIC_BASE_URL=http://{win_ip}:5173/verify"

if re.search(pattern, env_text):
    env_text = re.sub(pattern, replacement, env_text)
else:
    env_text += "\n" + replacement + "\n"

backend_env.write_text(env_text)

# Update CORS LAN origin while preserving localhost entries.
main_file = Path("backend/main.py")
main_text = main_file.read_text()

cors_origin = f'        "http://{win_ip}:5173",'

# Remove existing 192.168.x.x LAN origins from the CORS list.
main_text = re.sub(
    r'(?m)^\s*"http://192\.168\.\d+\.\d+:5173",\s*\n',
    "",
    main_text
)

# Insert current origin after localhost origins.
anchor = '        "http://127.0.0.1:5173",'

if anchor not in main_text:
    raise SystemExit("Could not locate expected CORS anchor. No CORS change made.")

main_text = main_text.replace(anchor, anchor + "\n" + cors_origin, 1)
main_file.write_text(main_text)

print("Frontend URL updated.")
print("QR URL updated.")
print("CORS LAN origin updated.")
PY

echo "===== RESTARTING SERVICES ====="

sudo systemctl restart credentialnet-backend
sudo systemctl restart credentialnet-frontend

echo "===== SERVICE STATUS ====="

sudo systemctl is-active credentialnet-backend
sudo systemctl is-active credentialnet-frontend

echo "===== HEALTH CHECK ====="

curl --max-time 10 -s http://127.0.0.1:8000/api/health

echo
echo "===== RECOVERY CONFIGURATION COMPLETE ====="
echo "Windows IP: $WIN_IP"
echo "WSL IP:    $WSL_IP"
echo
echo "Next, run the Windows portproxy recovery script as Administrator."
