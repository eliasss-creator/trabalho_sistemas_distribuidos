#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"
source .env 2>/dev/null || true

echo "===================================================="
echo "  VERIFICAÇÃO PRÉ-BANCA • ESTUFA INTELIGENTE SD"
echo "===================================================="

echo -e "\n[1/5] Status dos Contêineres Docker:"
sudo docker compose -p sd_teste ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"

echo -e "\n[2/5] Microsserviço de Visão (YOLOv8 + Tesseract):"
sudo docker compose -p sd_teste exec -T vision-service python3 -c "import urllib.request; print('vision-service:', urllib.request.urlopen('http://localhost:8000/health').read().decode())"

echo -e "\n[3/5] Banco PostgreSQL (fotos):"
TOTAL_FOTOS=$(sudo docker compose -p sd_teste exec -T postgres psql -U postgres -d fotos -t -A -c "SELECT COUNT(*) FROM registros_fotos;")
echo "Registros armazenados na tabela registros_fotos: ${TOTAL_FOTOS}"

echo -e "\n[4/5] Proxy Reverso Nginx -> SeaweedFS (/fotos/):"
FID=$(sudo docker compose -p sd_teste exec -T postgres psql -U postgres -d fotos -t -A -c "SELECT seaweed_file_id FROM registros_fotos LIMIT 1;" | tr -d '\r')
if [ -n "$FID" ]; then
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost/fotos/${FID}")
  echo "Teste GET http://localhost/fotos/${FID} -> HTTP ${STATUS}"
else
  echo "Nenhuma foto cadastrada ainda para testar /fotos/<fid>."
fi

echo -e "\n[5/5] Conectividade com InfluxDB (${INFLUX_URL:-não definido}):"
if [ -n "$INFLUX_URL" ]; then
  INFLUX_STATUS=$(sudo docker compose -p sd_teste exec -T app node -e "fetch('${INFLUX_URL}/health').then(r => console.log('HTTP ' + r.status)).catch(e => console.log('FALHA: ' + e.message))")
  echo "InfluxDB (${INFLUX_URL}) -> ${INFLUX_STATUS}"
else
  echo "AVISO: INFLUX_URL não configurado no .env!"
fi

echo -e "\n===================================================="
echo "  Verificação concluída!"
echo "===================================================="
