export const template = `
  <section class="wrap">
    <header class="header">
      <h2>Cocos MCP Status</h2>
      <div class="actions">
        <ui-button id="refresh">Refresh</ui-button>
        <ui-button id="start">Start</ui-button>
        <ui-button id="stop">Stop</ui-button>
      </div>
    </header>
    <div class="grid">
      <div><strong>Running</strong><div id="running">-</div></div>
      <div><strong>Endpoint</strong><div id="endpoint">-</div></div>
      <div><strong>Revision</strong><div id="revision">-</div></div>
      <div><strong>Dirty</strong><div id="dirty">-</div></div>
      <div><strong>Plan</strong><div id="plan">-</div></div>
      <div><strong>Features</strong><div id="features">-</div></div>
    </div>
    <div class="tools">
      <strong>Enabled Tools</strong>
      <pre id="tools">-</pre>
    </div>
    <div class="tools">
      <strong>Last Error</strong>
      <pre id="error">none</pre>
    </div>
  </section>
`;

export const style = `
  .wrap {
    padding: 16px;
    color: #d6d7db;
    background: linear-gradient(180deg, #18202b 0%, #11161d 100%);
    min-height: 100%;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }
  .grid strong, .tools strong {
    color: #8fd3ff;
    display: block;
    margin-bottom: 4px;
  }
  .tools {
    margin-bottom: 16px;
  }
  pre {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
  }
`;

export const $ = {
  refresh: "#refresh",
  start: "#start",
  stop: "#stop",
  running: "#running",
  endpoint: "#endpoint",
  revision: "#revision",
  dirty: "#dirty",
  plan: "#plan",
  features: "#features",
  tools: "#tools",
  error: "#error",
};

async function render(panel: any) {
  try {
    const status = await Editor.Message.request(
      "cocos-mcp-extension",
      "get-server-status"
    );
    panel.$.running.innerText = status.transport.running ? "yes" : "no";
    panel.$.endpoint.innerText = `${status.transport.host}:${status.transport.port}`;
    panel.$.revision.innerText = String(status.scene.revision);
    panel.$.dirty.innerText = status.scene.dirty ? "yes" : "no";
    panel.$.plan.innerText = status.entitlement.plan;
    panel.$.features.innerText = status.entitlement.features.join(", ");
    panel.$.tools.innerText = status.tools.join("\n");
    panel.$.error.innerText = "none";
  } catch (error) {
    panel.$.error.innerText =
      error instanceof Error ? error.message : String(error);
  }
}

export function ready(this: any) {
  this.$.refresh.addEventListener("confirm", () => {
    render(this);
  });
  this.$.start.addEventListener("confirm", async () => {
    await Editor.Message.request("cocos-mcp-extension", "start-server");
    await render(this);
  });
  this.$.stop.addEventListener("confirm", async () => {
    await Editor.Message.request("cocos-mcp-extension", "stop-server");
    await render(this);
  });
  render(this);
}
