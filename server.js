import http from "node:http";
import { parse } from "node:url";
import { config as loadEnv } from "dotenv";
import next from "next";

loadEnv({ path: ".env.local" });
loadEnv();

const port = Number.parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOSTNAME || "0.0.0.0";

const app = next({ dev: false, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const server = http.createServer((req, res) => {
      const parsedUrl = parse(req.url || "/", true);
      handle(req, res, parsedUrl);
    });

    server.listen(port, hostname, () => {
      console.log(`> Finance Reporting server ready on http://${hostname}:${port}`);
    });
  })
  .catch((err) => {
    console.error("Failed to start Finance Reporting server:", err);
    process.exit(1);
  });
