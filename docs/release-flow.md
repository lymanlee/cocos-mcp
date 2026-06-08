# Release And Install Flow

## Package a deployable extension

From the repo root:

```bash
npm run package:extension
```

This creates:

```text
artifacts/cocos-mcp-extension/
```

The packaged directory contains:

- `package.json`
- `dist/`
- `node_modules/@cocos-mcp/shared/dist`

This matters because the extension runtime currently imports `@cocos-mcp/shared`, and a raw copy of only `dist/` would fail at runtime.

## Install into a Cocos project

```bash
npm run install:extension -- --target=/absolute/path/to/your-cocos-project
```

That copies the packaged extension into:

```text
<project>/extensions/cocos-mcp-extension
```

## Manual install

If you prefer manual installation, copy:

```text
artifacts/cocos-mcp-extension
```

into the target project's `extensions/` directory.

## Verify after install

1. Restart or refresh Cocos Creator
2. Confirm the extension loads
3. Open `扩展 > Cocos MCP`
4. Click `Start Server`
5. Check that `127.0.0.1:3000/health` responds
6. Run the local smoke request script:

```bash
npm run smoke:mcp
```

7. Run the V2 smoke script if you want tool-surface and preview validation:

```bash
npm run smoke:v2
```

For a scene node plus component preview check:

```bash
npm run smoke:v2 -- --node-path=Canvas --component-type=cc.Widget
```
