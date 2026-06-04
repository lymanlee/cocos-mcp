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
3. Check that `127.0.0.1:3000/health` responds after startup
4. Run the local smoke request script if the extension is active:

```bash
npm run smoke:mcp
```
