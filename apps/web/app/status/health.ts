export async function readHealth(response: Response) {
  if (!response.ok && response.status !== 503) throw Error("API unavailable");
  const data = await response.json();
  if (
    !["connected", "disabled", "unavailable"].includes(data?.mongo) ||
    !["ok", "degraded"].includes(data?.status)
  )
    throw Error("Unexpected response");
  return {
    mongo: data.mongo as string,
    degraded:
      !response.ok ||
      data.status === "degraded" ||
      data.mongo === "unavailable",
  };
}
