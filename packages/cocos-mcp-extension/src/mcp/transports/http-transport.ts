import type { JsonRpcRequest } from "@cocos-mcp/shared";
import type { Logger } from "../../core/logger";
import type { EmbeddedMcpServer } from "../server";

const { createServer } = require("http");

export interface HttpTransportOptions {
  host: string;
  port: number;
}

export class EmbeddedHttpTransport {
  private server: any | null = null;

  constructor(
    private readonly mcpServer: EmbeddedMcpServer,
    private readonly logger: Logger,
    private readonly options: HttpTransportOptions
  ) {}

  async start(): Promise<void> {
    if (this.server) {
      return;
    }

    this.server = createServer(async (req: any, res: any) => {
      if (req.url === "/health") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            host: this.options.host,
            port: this.options.port,
          })
        );
        return;
      }

      if (req.method !== "POST" || req.url !== "/mcp") {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Not found" }));
        return;
      }

      let rawBody = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        rawBody += chunk;
      });

      req.on("end", async () => {
        let payload: JsonRpcRequest;

        try {
          payload = JSON.parse(rawBody) as JsonRpcRequest;
        } catch (error) {
          this.logger.warn("Invalid JSON payload", error);
          res.writeHead(400, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              error: "Invalid JSON payload",
            })
          );
          return;
        }

        const response = await this.mcpServer.handle(payload);

        if (response === null) {
          res.writeHead(200, { "content-type": "application/json" });
          res.end("{}");
          return;
        }

        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(response));
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server?.once("error", (error: unknown) => reject(error));
      this.server?.listen(this.options.port, this.options.host, () => {
        this.logger.info("Embedded MCP server listening", this.options);
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    const server = this.server;
    this.server = null;
    await new Promise<void>((resolve, reject) => {
      server.close((error: unknown) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }

  getStatus(): { running: boolean; host: string; port: number } {
    return {
      running: this.server !== null,
      host: this.options.host,
      port: this.options.port,
    };
  }
}
