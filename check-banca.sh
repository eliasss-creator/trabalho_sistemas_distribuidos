#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"
source .env 2>/dev/null || true

echo "===================================================="
echo "  VERIFICAÇÃO PRÉ-BANCA • ESTUFA INTELIGENTE SD"
echo "===================================================="

echo -e "\n[1/9] Status dos Contêineres Docker:"
sudo docker compose -p banca_vps ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"

echo -e "\n[2/9] Microsserviço de Visão (YOLOv8 + Tesseract):"
sudo docker compose -p banca_vps exec -T vision-service python3 -c "import urllib.request; print('vision-service:', urllib.request.urlopen('http://localhost:8000/health').read().decode())"

echo -e "\n[3/9] Microsserviço de Fotos:"
sudo docker compose -p banca_vps exec -T photo-service node -e "fetch('http://localhost:3002/health').then(r => { console.log('photo-service: HTTP ' + r.status); if (!r.ok) process.exit(1); }).catch(e => { console.error(e); process.exit(1); })"

echo -e "\n[4/9] Microsserviço de Telemetria:"
sudo docker compose -p banca_vps exec -T telemetry-service node -e "fetch('http://localhost:3001/health').then(r => { console.log('telemetry-service: HTTP ' + r.status); if (!r.ok) process.exit(1); }).catch(e => { console.error(e); process.exit(1); })"

echo -e "\n[5/9] RabbitMQ:"
sudo docker compose -p banca_vps exec -T rabbitmq rabbitmq-diagnostics -q ping
sudo docker compose -p banca_vps exec -T rabbitmq rabbitmqctl list_queues name messages_ready

echo -e "\n[6/9] Worker de análise de fotos:"
sudo docker compose -p banca_vps ps photo-worker

echo -e "\n[7/9] Banco PostgreSQL (fotos):"
TOTAL_FOTOS=$(sudo docker compose -p banca_vps exec -T postgres psql -U postgres -d fotos -t -A -c "SELECT COUNT(*) FROM registros_fotos;")
echo "Registros armazenados na tabela registros_fotos: ${TOTAL_FOTOS}"

echo -e "\n[8/9] Proxy Reverso Nginx -> SeaweedFS (/fotos/):"
FID=$(sudo docker compose -p banca_vps exec -T postgres psql -U postgres -d fotos -t -A -c "SELECT seaweed_file_id FROM registros_fotos LIMIT 1;" | tr -d '\r')
if [ -n "$FID" ]; then
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost/fotos/${FID}")
  echo "Teste GET http://localhost/fotos/${FID} -> HTTP ${STATUS}"
else
  echo "Nenhuma foto cadastrada ainda para testar /fotos/<fid>."
fi

echo -e "\n[9/9] Conectividade com InfluxDB (${INFLUX_URL:-não definido}):"
if [ -n "$INFLUX_URL" ]; then
  INFLUX_STATUS=$(sudo docker compose -p banca_vps exec -T app node -e "fetch('${INFLUX_URL}/health').then(r => console.log('HTTP ' + r.status)).catch(e => console.log('FALHA: ' + e.message))")
  echo "InfluxDB (${INFLUX_URL}) -> ${INFLUX_STATUS}"
else
  echo "AVISO: INFLUX_URL não configurado no .env!"
fi

echo -e "\n===================================================="
echo "  Verificação concluída!"
echo "===================================================="

echo ""
echo "[Extra] Keycloak (SSO/OIDC) e Frontend via Nginx:"
curl -s -o /dev/null -w "Keycloak (http://localhost:8080): HTTP %{http_code}\n" http://localhost:8080/realms/master
curl -s -o /dev/null -w "Frontend Nginx (http://localhost): HTTP %{http_code}\n" http://localhost/
