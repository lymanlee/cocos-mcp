import http from "node:http";

function usage() {
  console.error(
    "Usage: node scripts/call-mcp.mjs <method> [params-json] [--port=3000] [--host=127.0.0.1]"
  );
  process.exit(2);
}

const args = process.argv.slice(2);
const method = args[0];

if (!method) {
  usage();
}

let host = "127.0.0.1";
let port = 3000;
let params = {};

for (const arg of args.slice(1)) {
  if (arg.startsWith("--host=")) {
    host = arg.slice("--host=".length);
    continue;
  }

  if (arg.startsWith("--port=")) {
    port = Number(arg.slice("--port=".length));
    continue;
  }

  params = JSON.parse(arg);
}

const body = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: {
    name: method,
    arguments: params,
  },
});

const req = http.request(
  {
    host,
    port,
    path: "/mcp",
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(body),
    },
  },
  (res) => {
    let raw = "";
    res.setEncoding("utf8");
    res.on("data", (chunk) => {
      raw += chunk;
    });
    res.on("end", () => {
      console.log(raw);
    });
  }
);

req.on("error", (error) => {
  console.error(error.message);
  process.exit(1);
});

req.write(body);
req.end();
