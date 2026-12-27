import { Worker } from "bullmq";
import { queueName, connection } from "./queue.ts";

// Never consume production video jobs in this diagnostic worker.
const worker = new Worker(
  queueName,
  async (job) => {
    if (job.name !== "ping") throw new Error("Unknown diagnostic");
    return "pong";
  },
  { connection, concurrency: 1 },
);
worker.on("error", () =>
  console.error("Worker connection error. Check REDIS_URL."),
);
worker.on("ready", () => console.log("Diagnostic worker ready"));
function stop() {
  void worker.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
