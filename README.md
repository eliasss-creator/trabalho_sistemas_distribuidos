<div align="center">

# 🌱 AgroVision • Monitoramento Inteligente de Estufa

**Sistema distribuído em microsserviços para telemetria ambiental agrícola e inspeção fotográfica automatizada com Visão Computacional (YOLOv8 + Tesseract OCR).**

![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-Reverse_Proxy-009639?style=for-the-badge&logo=nginx&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express_TS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-FastAPI_YOLOv8-3776AB?style=for-the-badge&logo=python&logoColor=white)
![Keycloak](https://img.shields.io/badge/Keycloak-OAuth2_JWT-4D4D4D?style=for-the-badge&logo=keycloak&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![InfluxDB](https://img.shields.io/badge/InfluxDB-2_OSS-22ADF6?style=for-the-badge&logo=influxdb&logoColor=white)

</div>

---

## 📋 Visão Geral

O **AgroVision** integra sensores ambientais IoT de uma estufa agrícola com registros fotográficos georreferenciados e analisados por inteligência artificial:

- **Telemetria Ambiental (InfluxDB 2 OSS):** Consulta séries temporais reais (`temperature`, `humidity`, `pressure`, `rssi`) do bucket `horticultura` (`measurement: measurements`).
- **Armazenamento Distribuído de Objetos (SeaweedFS):** Persistência de imagens JPEG originais preservando metadados EXIF (`DateTimeOriginal`, câmera e GPS), com rotas separadas de escrita (backend) e leitura pública controlada via Nginx (`/fotos/<fid>`).
- **Pipeline de Visão Computacional (YOLOv8 + Tesseract):** Detecção automática de recipientes e cultivos (`cup`, `vase`, `potted plant`) seguida de reconhecimento óptico de caracteres (`lang='por'`) aplicado exclusivamente sobre os objetos detectados.
- **Segurança & RBAC (Keycloak + JWT):** Autenticação centralizada separando permissões de **Administrador** (upload e inspeção) e **Cliente** (consulta por período, gráficos e exportação CSV).

---

## 🏗️ Arquitetura de Microsserviços

```mermaid
flowchart LR
    User([Navegador / Bruno]) --> Nginx[Nginx Proxy Reverso :80]
    Nginx -->|/| Frontend[Dashboard Web SPA]
    Nginx -->|/api/| App[Backend Node.js/TS :3000]
    Nginx -->|/fotos/| SeaweedRead[SeaweedFS Volume :8080]

    App <-->|Validação JWT| Keycloak[Keycloak SSO :8080]
    App -->|Upload Binário| SeaweedWrite[SeaweedFS Master :9333]
    App <-->|EXIF + Resultados| Postgres[(PostgreSQL :5432)]
    App <-->|YOLOv8 + OCR| Vision[Vision Service FastAPI :8000]
    App -->|Flux Query Read-Only| Influx[(InfluxDB 2 OSS :8086)]
```

---

## 🔐 Perfis de Acesso (RBAC)

| Perfil | Permissão | Recursos Disponíveis |
| :--- | :--- | :--- |
| **Administrador** | Leitura + Escrita | Upload de imagens JPEG, extração EXIF, disparo de inferência YOLOv8/OCR, consulta por período, gráficos e exportação CSV. |
| **Cliente** | Somente Leitura | Consulta sincronizada por intervalo de data/hora, visualização de fotos com *bounding boxes*, leituras telemétricas e download CSV. |

---

## 🚀 Como Executar (Quickstart)

### 1. Pré-requisitos
- **Docker** e **Docker Compose** (v2+) instalados
- Portas `80`, `3000` e `8080` livres no host

### 2. Configurar Variáveis de Ambiente
Certifique-se de que o arquivo `.env` na raiz contém os parâmetros de conexão com o **InfluxDB 2 OSS** (local ou servidor remoto):

```env
INFLUX_URL=http://influxdb:8086
INFLUX_ORG=estufa
INFLUX_BUCKET=horticultura
INFLUX_TOKEN=seu_token_de_leitura_aqui
```

> **Nota para Produção / Demonstração:** Para apontar para uma instância externa do InfluxDB, basta atualizar as variáveis acima no `.env` e reiniciar apenas a API (`docker compose -p sd_teste up -d app`), sem necessidade de recompilar imagens.

### 3. Subir os Contêineres
```bash
sudo docker compose -p sd_teste up -d --build
```

Acesse a aplicação em **`http://localhost/`**.

Acesse como teste senha sóeuconheço   para acessar como admin. Obs: Isso é para teste e deve ser mudado

Acesse como cliente1 senha sóeuconheço  para acessar como cliente. Obs: Isso é para teste e deve ser mudado

---

## ✅ Validação e Testes

### Healthcheck Automatizado
Execute o script de verificação para validar todos os microsserviços, bancos de dados e rotas de proxy em um único comando:

```bash
chmod +x check-banca.sh
./check-banca.sh
```

### Testes de API via Bruno
A coleção pronta está disponível em `bruno/Estufa-SD/` contendo o fluxo completo de validação:
1. `1-Token-Administrador.bru` — Autenticação OAuth2 como `administrador`
2. `2-Token-Cliente.bru` — Autenticação OAuth2 como `cliente`
3. `3-Upload-Foto-Admin-201.bru` — Envio de foto e inferência (`HTTP 201 Created`)
4. `4-Upload-Foto-Cliente-403.bru` — Bloqueio de escrita para cliente (`HTTP 403 Forbidden`)
5. `5-Consultar-Fotos.bru` & `6-Consultar-Sensores.bru` — Consultas autenticadas

---

## 📂 Estrutura do Repositório

```text
├── bruno/Estufa-SD/       # Coleção de requisições HTTP/OAuth2 para o cliente Bruno
├── frontend/              # Interface Web (Dashboard, Chart.js, Lightbox BBox, CSV)
├── nginx/                 # Configuração do proxy reverso (/api/ e /fotos/)
├── src/                   # API Gateway & Orquestrador (Node.js, Express, TypeScript)
├── vision-service/        # Microsserviço Python (FastAPI, Ultralytics YOLOv8, Tesseract)
├── check-banca.sh         # Script automatizado de diagnóstico e healthcheck
└── docker-compose.yml     # Orquestração completa dos microsserviços
```