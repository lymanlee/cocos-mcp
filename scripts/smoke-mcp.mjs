import http from "node:http";

const requests = [
  {
    name: "initialize",
    body: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: {
          name: "cocos-mcp-smoke",
          version: "0.1.0",
        },
      },
    },
  },
  {
    name: "tools/list",
    body: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    },
  },
];

function postJson(body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        host: "127.0.0.1",
        port: 3000,
        path: "/mcp",
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
        },
        timeout: 5000,
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode,
            body: raw,
          });
        });
      }
    );

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("Request timed out"));
    });
    req.write(payload);
    req.end();
  });
}

for (const request of requests) {
  const response = await postJson(request.body);
  console.log(`--- ${request.name} ---`);
  console.log(`status=${response.statusCode}`);
  console.log(response.body);
}
