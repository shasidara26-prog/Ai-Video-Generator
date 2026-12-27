import { workerConfig } from "@video/runtime";
export const queueName = "video-diagnostics";
export const connection = { url: workerConfig.parse(process.env).REDIS_URL };
