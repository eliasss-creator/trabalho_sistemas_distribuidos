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

O backend mantém as rotas públicas existentes como gateway, validando o JWT e encaminhando fotos e telemetria para serviços internos. Os serviços de fotos e sensores também validam o token e os papéis do Keycloak; suas portas não são publicadas no host.

```mermaid
flowchart LR
    User([Navegador / Bruno]) --> Nginx[Nginx Proxy Reverso :80]
    Nginx -->|/| Frontend[Dashboard Web SPA]
    Nginx -->|/api/| App[Backend Node.js/TS :3000]
    Nginx -->|/fotos/| SeaweedRead[SeaweedFS Volume :8080]

    App <-->|Validação JWT| Keycloak[Keycloak SSO :8080]
    App -->|Upload e consultas de fotos| Photos[Photo Service]
    App -->|Consultas autenticadas| Telemetry[Telemetry Service]
    Photos <-->|EXIF + Resultados| Postgres[(PostgreSQL :5432)]
    Photos -->|Upload Binário| SeaweedWrite[SeaweedFS Master :9333]
    Photos -->|Evento persistente| Rabbit[RabbitMQ]
    Rabbit --> Worker[Photo Analysis Worker]
    Worker -->|Baixa foto e solicita análise| Vision[Vision Service FastAPI :8000]
    Worker -->|Atualiza status e resultados| Postgres
    Telemetry -->|Flux Query Read-Only| Influx[(InfluxDB 2 OSS :8086)]
```

O upload retorna `202 Accepted` após armazenar a foto e publicar um trabalho durável. A análise roda separadamente; falhas do Vision Service vão para uma fila de retry com espera de 30 segundos, até três tentativas. Mensagens que excederem o limite vão para `photos.analysis.failed`.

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
- Portas `80`, `3000`, `8080` e `15672` livres no host

### 2. Configurar Variáveis de Ambiente
Copie `.env.example` para `.env`, configure o segredo do cliente Keycloak e o token de leitura do InfluxDB. Os serviços usam `keycloak` e `influxdb` como nomes internos na rede Docker:

```env
KEYCLOAK_ISSUER_URL=http://localhost:8080/realms/microservices
KEYCLOAK_INTERNAL_URL=http://keycloak:8080/realms/microservices
KEYCLOAK_JWKS_URL=http://keycloak:8080/realms/microservices/protocol/openid-connect/certs
KEYCLOAK_CLIENT_ID=auth-microservice
KEYCLOAK_CLIENT_SECRET=seu_segredo_local
KEYCLOAK_CALLBACK_URL=http://localhost:3000/auth/callback
RABBITMQ_USER=agrovision
RABBITMQ_PASSWORD=uma_senha_local
INFLUX_URL=http://influxdb:8086
INFLUX_ORG=estufa
INFLUX_BUCKET=horticultura
INFLUX_TOKEN=seu_token_de_leitura_aqui
```

> **Nota para Produção / Demonstração:** Para apontar para uma instância externa do InfluxDB, atualize as variáveis no `.env` e recrie o serviço de telemetria (`docker compose -p sd_teste up -d --force-recreate telemetry-service`), sem recompilar imagens.

### 3. Subir os Contêineres
```bash
sudo docker compose -p sd_teste up -d --build
```

Acesse a aplicação em **`http://localhost/`**.
A interface de administração do RabbitMQ fica em **`http://localhost:15672/`**. Use os valores `RABBITMQ_USER` e `RABBITMQ_PASSWORD` definidos no `.env`.

Na tela do Keycloak, qualquer pessoa pode criar uma conta; novos cadastros recebem automaticamente o papel `cliente`, que permite somente consultas. A conta `admin` importada no realm recebe `administrador`. Para cadastrar outros administradores, atribua esse papel manualmente pelo console administrativo do Keycloak, nunca pelo formulário público.

> **Realm já existente:** o `--import-realm` importa a configuração na inicialização, mas não atualiza automaticamente um realm que já existe no banco persistido. Para aplicar as roles e o grupo padrão em uma instalação existente, atualize as roles `administrador` e `cliente`, crie o grupo `clientes` com a role `cliente` e defina-o como grupo padrão no console do Keycloak. Não apague o volume do PostgreSQL para forçar a importação, pois isso também removeria dados persistidos.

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
3. `3-Upload-Foto-Admin-202.bru` — Envio de foto para análise assíncrona (`HTTP 202 Accepted`)
4. `4-Upload-Foto-Cliente-403.bru` — Bloqueio de escrita para cliente (`HTTP 403 Forbidden`)
5. `5-Consultar-Fotos.bru` & `6-Consultar-Sensores.bru` — Consultas autenticadas

### Demonstração de falha e retry
1. Pare o Vision Service: `docker compose -p sd_teste stop vision-service`.
2. Envie uma foto pela aplicação com uma conta administradora. Ela será salva e a análise ficará pendente.
3. No RabbitMQ (`http://localhost:15672/`), confira a mensagem na fila `photos.analysis.retry.30s`.
4. Inicie novamente o Vision Service antes do retry: `docker compose -p sd_teste start vision-service`.
5. Após 30 segundos, o worker reprocessa a mensagem e a interface atualiza o status para concluído. Há até três tentativas; depois disso, a foto fica com status de falha e a mensagem vai para `photos.analysis.failed`.

---

## 📂 Estrutura do Repositório

```text
├── bruno/Estufa-SD/       # Coleção de requisições HTTP/OAuth2 para o cliente Bruno
├── frontend/              # Interface Web (Dashboard, Chart.js, Lightbox BBox, CSV)
├── nginx/                 # Configuração do proxy reverso (/api/ e /fotos/)
├── src/                   # API Gateway e autenticação (Node.js, Express, TypeScript)
├── photo-service/         # Microsserviço de fotos (Node.js, Express, PostgreSQL, SeaweedFS)
├── photo-service/src/worker.ts # Consumidor da fila de análise com retry
├── telemetry-service/     # Microsserviço de telemetria (Node.js, Express, InfluxDB)
├── vision-service/        # Microsserviço Python (FastAPI, Ultralytics YOLOv8, Tesseract)
├── check-banca.sh         # Script automatizado de diagnóstico e healthcheck
└── docker-compose.yml     # Orquestração completa dos microsserviços
```