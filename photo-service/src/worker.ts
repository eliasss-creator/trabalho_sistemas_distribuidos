import axios from "axios";
import FormData from "form-data";
import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { ensureSchema, pool } from "./database.js";
import {
  ANALYSIS_QUEUE,
  FAILED_QUEUE,
  MAX_ATTEMPTS,
  connectToBroker,
  type PhotoAnalysisMessage
} from "./queue.js";

const visionServiceUrl =
  process.env.VISION_SERVICE_URL || "http://vision-service:8000";
const seaweedReadUrl =
  process.env.SEAWEED_READ_URL || "http://seaweedfs:8080";

function getAttemptCount(message: ConsumeMessage) {
  const deaths = message.properties.headers?.["x-death"];
  if (!Array.isArray(deaths)) {
    return 0;
  }
  const mainQueueDeath = deaths.find(
    (death: { queue?: string }) => death.queue === ANALYSIS_QUEUE
  ) as { count?: number } | undefined;
  return typeof mainQueueDeath?.count === "number" ? mainQueueDeath.count : 0;
}

async function moveToFailedQueue(
  channel: ConfirmChannel,
  message: ConsumeMessage,
  reason: string
) {
  channel.sendToQueue(FAILED_QUEUE, message.content, {
    persistent: true,
    contentType: message.properties.contentType,
    messageId: message.properties.messageId,
    headers: {
      ...message.properties.headers,
      "failure-reason": reason
    }
  });
  await channel.waitForConfirms();
  channel.ack(message);
}

async function processMessage(channel: ConfirmChannel, message: ConsumeMessage) {
  let event: PhotoAnalysisMessage;
  try {
    event = JSON.parse(message.content.toString()) as PhotoAnalysisMessage;
    if (!Number.isInteger(event.photoId) || event.photoId < 1) {
      throw new Error("Invalid photo analysis message");
    }
  } catch (error) {
    console.error("Discarding invalid photo analysis message:", error);
    await moveToFailedQueue(channel, message, "Mensagem inválida.");
    return;
  }

  const { rows } = await pool.query(
    "SELECT * FROM registros_fotos WHERE id = $1",
    [event.photoId]
  );
  const photo = rows[0];
  if (!photo) {
    await moveToFailedQueue(channel, message, "Registro da foto não encontrado.");
    return;
  }
  if (photo.status_processamento === "concluido" ||
      photo.status_processamento === "falhou") {
    channel.ack(message);
    return;
  }

  const attempt = getAttemptCount(message) + 1;
  await pool.query(
    `UPDATE registros_fotos
     SET status_processamento = 'processando',
         tentativas_processamento = $2,
         erro_processamento = NULL
     WHERE id = $1`,
    [event.photoId, attempt]
  );

  try {
    const imageResponse = await axios.get<ArrayBuffer>(
      `${seaweedReadUrl}/${photo.seaweed_file_id}`,
      { responseType: "arraybuffer", timeout: 15_000 }
    );
    const form = new FormData();
    form.append("file", Buffer.from(imageResponse.data), {
      filename: photo.nome_arquivo_original,
      contentType: photo.mime_type || "image/jpeg"
    });

    const visionResponse = await axios.post(
      `${visionServiceUrl}/analyze`,
      form,
      {
        headers: form.getHeaders(),
        timeout: 60_000
      }
    );

    await pool.query(
      `UPDATE registros_fotos
       SET yolo_deteccoes = $2,
           ocr_texto = $3,
           status_processamento = 'concluido',
           erro_processamento = NULL
       WHERE id = $1`,
      [
        event.photoId,
        JSON.stringify(visionResponse.data.deteccoes || []),
        visionResponse.data.ocr_texto || ""
      ]
    );
    channel.ack(message);
    console.log(`Photo ${event.photoId} analysis completed on attempt ${attempt}.`);
  } catch (error) {
    console.error(`Photo ${event.photoId} analysis failed on attempt ${attempt}:`, error);
    if (attempt >= MAX_ATTEMPTS) {
      await pool.query(
        `UPDATE registros_fotos
         SET status_processamento = 'falhou',
             erro_processamento = 'Análise falhou após o limite de tentativas.'
         WHERE id = $1`,
        [event.photoId]
      );
      await moveToFailedQueue(channel, message, "Limite de tentativas excedido.");
      return;
    }

    await pool.query(
      `UPDATE registros_fotos
       SET status_processamento = 'aguardando_retentativa',
           erro_processamento = 'Vision Service indisponível; nova tentativa em 30 segundos.'
       WHERE id = $1`,
      [event.photoId]
    );
    channel.nack(message, false, false);
  }
}

async function startWorker() {
  await ensureSchema();
  const { connection, channel } = await connectToBroker("photo-worker");
  await channel.prefetch(1);
  await channel.consume(ANALYSIS_QUEUE, (message) => {
    if (!message) {
      return;
    }
    void processMessage(channel, message).catch(async (error) => {
      console.error("Unexpected photo-worker error:", error);
      channel.nack(message, false, true);
    });
  });
  console.log("Photo worker listening for analysis jobs.");

  process.on("SIGTERM", async () => {
    await channel.close();
    await connection.close();
    await pool.end();
    process.exit(0);
  });
}

startWorker().catch((error) => {
  console.error("Failed to start photo-worker:", error);
  process.exit(1);
});
