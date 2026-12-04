import { handleApiRequest } from "../server/handler.js";

export default function handler(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  const route = req.query?.__route ?? url.searchParams.get("__route");
  if (typeof route !== "string" || !route || route.startsWith("/")) {
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Not found" }));
  }
  url.searchParams.delete("__route");
  req.url = `/api/${route}${url.search}`;
  return handleApiRequest(req, res);
}
