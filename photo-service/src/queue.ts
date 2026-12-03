import amqp, { type ConfirmChannel } from "amqplib";

export const ANALYSIS_EXCHANGE = "photos.analysis";
export const ANALYSIS_QUEUE = "photos.analysis.process";
export const RETRY_EXCHANGE = "photos.analysis.retry";
export const RETRY_QUEUE = "photos.analysis.retry.30s";
export const FAILED_QUEUE = "photos.analysis.failed";
export const RETRY_DELAY_MS = 30_000;
export const MAX_ATTEMPTS = 3;

export type PhotoAnalysisMessage = {
  photoId: number;
};

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

export async function connectToBroker(serviceName: string) {
  const connectionOptions = {
    protocol: "amqp" as const,
    hostname: required("RABBITMQ_HOST"),
    port: Number(process.env.RABBITMQ_PORT ?? 5672),
    username: required("RABBITMQ_USER"),
    password: required("RABBITMQ_PASSWORD"),
    vhost: "/"
  };

  while (true) {
    try {
      const connection = await amqp.connect(connectionOptions);
      const channel = await connection.createConfirmChannel();
      await declareTopology(channel);
      connection.on("error", (error) => {
        console.error(`${serviceName} RabbitMQ connection error:`, error);
      });
      connection.on("close", () => {
        console.error(`${serviceName} RabbitMQ connection closed; restarting process`);
        process.exit(1);
      });
      return { connection, channel };
    } catch (error) {
      console.error(`${serviceName} cannot connect to RabbitMQ; retrying in 2 seconds:`, error);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

async function declareTopology(channel: ConfirmChannel) {
  await channel.assertExchange(ANALYSIS_EXCHANGE, "direct", { durable: true });
  await channel.assertExchange(RETRY_EXCHANGE, "direct", { durable: true });
  await channel.assertQueue(ANALYSIS_QUEUE, {
    durable: true,
    deadLetterExchange: RETRY_EXCHANGE,
    deadLetterRoutingKey: "retry"
  });
  await channel.assertQueue(RETRY_QUEUE, {
    durable: true,
    messageTtl: RETRY_DELAY_MS,
    deadLetterExchange: ANALYSIS_EXCHANGE,
    deadLetterRoutingKey: "process"
  });
  await channel.assertQueue(FAILED_QUEUE, { durable: true });
  await channel.bindQueue(ANALYSIS_QUEUE, ANALYSIS_EXCHANGE, "process");
  await channel.bindQueue(RETRY_QUEUE, RETRY_EXCHANGE, "retry");
}

export async function publishPhotoAnalysis(
  channel: ConfirmChannel,
  message: PhotoAnalysisMessage
) {
  const body = Buffer.from(JSON.stringify(message));
  await new Promise<void>((resolve, reject) => {
    channel.publish(
      ANALYSIS_EXCHANGE,
      "process",
      body,
      {
        persistent: true,
        contentType: "application/json",
        messageId: String(message.photoId),
        timestamp: Date.now()
      },
      (error) => (error ? reject(error) : resolve())
    );
  });
}
