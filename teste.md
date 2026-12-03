# Roteiro de Testes - AgroVision

Este roteiro valida o login e as roles do Keycloak, as rotas do gateway, os microsservicos de fotos e sensores, a persistencia das fotos e a fila RabbitMQ com retry de 30 segundos.

## 1. Preparar o ambiente

1. Inicie o Docker Desktop e confirme que o Docker Compose esta disponivel.
2. Na raiz do projeto, crie o arquivo local de configuracao:

   ```powershell
   Copy-Item .env.example .env
   ```

   Se ja existir um `.env`, nao o sobrescreva. Confira se ele contem as configuracoes do Keycloak e InfluxDB e os valores `RABBITMQ_USER` e `RABBITMQ_PASSWORD`.
3. As credenciais do RabbitMQ sao definidas no `.env`. O exemplo usa o usuario `agrovision` e uma senha de demonstracao. Os servicos usam essas credenciais automaticamente na rede Docker; o painel web do RabbitMQ usa os mesmos dados.
4. Suba os servicos:

   ```powershell
   docker compose -p sd_teste up -d --build
   docker compose -p sd_teste ps
   ```

5. Aguarde os containers iniciarem. O `photo-service` e o `photo-worker` precisam estar ativos.

> Se o realm `microservices` ja existia em um volume PostgreSQL anterior, confirme no console do Keycloak que as roles `administrador` e `cliente` estao criadas, que `admin` tem a role `administrador` e que o grupo padrao `clientes` concede a role `cliente`. A importacao do realm nao atualiza automaticamente um realm ja persistido.

## 2. Endpoints e paineis

Todos os endpoints da API abaixo passam pelo Nginx em `http://localhost`.

| Componente | Endpoint ou painel | Resultado esperado |
|---|---|---|
| Aplicacao web | `http://localhost/` | Dashboard abre |
| Login Keycloak | `GET http://localhost/api/auth/login` | Redireciona para o Keycloak |
| OpenID do realm | `http://localhost:8080/realms/microservices/.well-known/openid-configuration` | HTTP 200 |
| Health do Vision Service | `http://localhost:8000/health` | HTTP 200 e `{"status":"ok"}` |
| Painel RabbitMQ | `http://localhost:15672/` | Abre usando `RABBITMQ_USER` e `RABBITMQ_PASSWORD` do `.env` |
| Listar fotos | `GET http://localhost/api/estufa/fotos` | Fotos e seus status de analise |
| Consultar foto/status | `GET http://localhost/api/estufa/fotos/{id}` | Registro da foto |
| Consultar sensores | `GET http://localhost/api/estufa/sensores?range=-24h` | Leituras do InfluxDB |
| Enviar foto | `POST http://localhost/api/estufa/fotos/upload` | HTTP 202 para administrador |

O campo multipart do upload deve se chamar `foto`. Use uma imagem JPEG com no maximo 20 MB. As portas dos servicos de fotos e telemetria nao sao publicadas no host; teste esses servicos atraves dos endpoints da API.

## T01 - Login e role de administrador

1. Abra `http://localhost/api/auth/login` no navegador.
2. Entre com a conta de demonstracao configurada para administrador.
3. Confirme que o navegador retorna ao dashboard e que a interface mostra o perfil Administrador.
4. No console do navegador, execute `localStorage.getItem("jwt_token")` para obter o token usado nos testes HTTP. Mantenha esse token privado e nao o inclua em capturas ou relatorios compartilhados.

**Esperado:** login concluido e token com a role `administrador`.

> O cliente Keycloak esta configurado para Authorization Code. Os requests de token da colecao Bruno usam o fluxo de senha, que esta desabilitado. Para este roteiro, obtenha os tokens pelo login no navegador.

## T02 - Autenticacao obrigatoria

Envie uma consulta sem token:

```powershell
curl.exe -i "http://localhost/api/estufa/fotos"
```

**Esperado:** HTTP 401 Unauthorized.

Repita com um token invalido:

```powershell
curl.exe -i -H "Authorization: Bearer token-invalido" "http://localhost/api/estufa/fotos"
```

**Esperado:** HTTP 401 Unauthorized.

## T03 - Cadastro e permissoes de cliente

1. Na tela de login do Keycloak, use a opcao de cadastro e crie uma conta de teste escolhendo uma senha.
2. Entre na aplicacao com essa conta.
3. Confirme que o perfil mostrado e Cliente.
4. No console do navegador, obtenha o token com `localStorage.getItem("jwt_token")`.
5. No PowerShell, salve-o em uma variavel:

   ```powershell
   $tokenCliente = Read-Host "Cole o token da conta cliente"
   ```

6. Consulte fotos:

   ```powershell
   curl.exe -i -H "Authorization: Bearer $tokenCliente" "http://localhost/api/estufa/fotos"
   ```

7. Consulte sensores:

   ```powershell
   curl.exe -i -H "Authorization: Bearer $tokenCliente" "http://localhost/api/estufa/sensores?range=-24h"
   ```

**Esperado:** as duas consultas retornam HTTP 200. Se nao houver dados no periodo, as listas podem estar vazias.

## T04 - Cliente nao pode enviar fotos

Com `$tokenCliente` definido, envie uma foto:

```powershell
$foto = "C:\caminho\para\foto.jpg"
curl.exe -i -H "Authorization: Bearer $tokenCliente" -F "foto=@$foto;type=image/jpeg" "http://localhost/api/estufa/fotos/upload"
```

**Esperado:** HTTP 403 Forbidden. O cliente pode consultar, mas nao pode fazer upload.

## T05 - Administrador envia uma foto

1. Entre na aplicacao como administrador e copie o token pelo console do navegador.
2. No PowerShell, salve-o e indique o caminho da imagem:

   ```powershell
   $tokenAdmin = Read-Host "Cole o token da conta administradora"
   $foto = "C:\caminho\para\foto.jpg"
   ```

3. Envie a imagem:

   ```powershell
   curl.exe -i -H "Authorization: Bearer $tokenAdmin" -F "foto=@$foto;type=image/jpeg" "http://localhost/api/estufa/fotos/upload"
   ```

**Esperado:** HTTP 202 Accepted. A resposta inclui `registro.id` e o status inicial da analise. O 202 significa que a foto foi salva e a analise foi enviada para processamento; nao significa que o Vision Service ja terminou.

## T06 - Acompanhar a analise

Use o ID retornado no T05:

```powershell
$idFoto = Read-Host "ID da foto"
curl.exe -i -H "Authorization: Bearer $tokenAdmin" "http://localhost/api/estufa/fotos/$idFoto"
```

Consulte novamente ate `status_processamento` ficar `concluido`. Tambem e possivel listar as fotos em `GET http://localhost/api/estufa/fotos`.

**Esperado:** o registro passa a `concluido` e contem os resultados em `yolo_deteccoes` e `ocr_texto`. A foto aparece no dashboard.

## T07 - Falha do Vision Service e retry apos 30 segundos

1. Pare o Vision Service:

   ```powershell
   docker compose -p sd_teste stop vision-service
   ```

2. Envie outra foto como administrador, seguindo o T05.
3. Consulte `GET http://localhost/api/estufa/fotos/{id}` ate o status ficar `aguardando_retentativa`.
4. Abra `http://localhost:15672/` e procure a fila `photos.analysis.retry.30s`. Ela deve conter a mensagem aguardando o retry.
5. Inicie novamente o Vision Service antes de completar os 30 segundos:

   ```powershell
   docker compose -p sd_teste start vision-service
   ```

6. Aguarde aproximadamente 30 segundos e consulte novamente `GET http://localhost/api/estufa/fotos/{id}`.

**Esperado:** o worker tenta processar novamente a mensagem e o status da foto passa a `concluido`. O log do worker tambem deve indicar que a analise foi concluida na segunda tentativa:

```powershell
docker compose -p sd_teste logs photo-worker
```

## T08 - Limite de tentativas e fila de falhas (opcional)

1. Pare o Vision Service.
2. Envie uma foto como administrador.
3. Deixe o Vision Service parado por aproximadamente 65 a 75 segundos para permitir tres tentativas.
4. Consulte `GET http://localhost/api/estufa/fotos/{id}` e confira a fila `photos.analysis.failed` no painel RabbitMQ.

**Esperado:** o status fica `falhou`, o registro mostra tres tentativas e a mensagem fica na fila `photos.analysis.failed`. Inicie o Vision Service novamente depois do teste.

## T09 - Confirmar persistencia no PostgreSQL

Execute:

```powershell
docker compose -p sd_teste exec postgres psql -U postgres -d fotos -c "SELECT id, nome_arquivo_original, status_processamento, tentativas_processamento FROM registros_fotos ORDER BY id DESC LIMIT 10;"
```

**Esperado:** as fotos enviadas aparecem na tabela. Durante o retry, o status deve refletir que a analise esta pendente ou aguardando nova tentativa.

## Filas RabbitMQ

- `photos.analysis.process`: fila principal dos trabalhos de analise.
- `photos.analysis.retry.30s`: mensagens aguardando 30 segundos antes de nova tentativa.
- `photos.analysis.failed`: mensagens que excederam o limite de tentativas.

A mensagem RabbitMQ contem o ID da foto. O arquivo binario fica no SeaweedFS; ele nao e copiado para dentro da fila.

## Criterios de aprovacao

- Login de administrador e cliente funciona e as roles estao corretas.
- Sem token, a API retorna 401.
- Cliente consegue consultar fotos e sensores, mas recebe 403 ao enviar foto.
- Administrador envia foto e recebe 202; a imagem e os metadados ficam salvos.
- A analise normal termina com status `concluido`.
- Com o Vision Service indisponivel, a mensagem chega a fila de retry.
- Quando o Vision Service volta, o retry ocorre apos cerca de 30 segundos e conclui a analise.
- Apos tres falhas, a foto fica `falhou` e a mensagem vai para a fila de falhas.
