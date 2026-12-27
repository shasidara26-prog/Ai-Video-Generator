import { Queue, QueueEvents } from "bullmq";
import { queueName, connection } from "./queue.ts";
import assert from "node:assert/strict";
const timer = setTimeout(() => {
  console.error("Queue unavailable");
  process.exit(1);
}, 15000);
const queue = new Queue(queueName, { connection });
const events = new QueueEvents(queueName, { connection });
try {
  await events.waitUntilReady();
  const job = await queue.add(
    "ping",
    {},
    { removeOnComplete: { age: 60 }, removeOnFail: { age: 60 } },
  );
  assert.equal(await job.waitUntilFinished(events, 8000), "pong");
  await job.remove();
  console.log("Worker round trip passed");
} finally {
  await Promise.all([events.close(), queue.close()]);
  clearTimeout(timer);
}
