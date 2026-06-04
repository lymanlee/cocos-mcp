# Save Scene Notes

`project_save_scene` now uses the confirmed save message for the current target editor setup.

## Verified public API reference

The Cocos Creator message API documentation publicly shows:

- `Editor.Message.request(...)`
- `Editor.Message.request('scene', 'query-dirty')`

This is the documented basis for checking whether the active scene is dirty before and after save.

## Save strategy

The current target editor setup has confirmed that the correct scene save message is:

1. `scene:save-scene`

In code this is implemented as:

```ts
await Editor.Message.request('scene', 'save-scene');
```

## Recommendation

If another editor build differs, re-check `Developer -> Message Manager` before widening the fallback logic again.
