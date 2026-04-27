# /new-liveboard — Register a new Liveboard (MFE remote) into DashBuild

Use this command when a team wants to integrate their dashboard into DashBuild as a dynamic remote.

## What this command does

Guides you through the 4 steps to register a new Liveboard:
1. Scaffold the remote's vite federation config
2. Create the required `./manifest` exposure
3. Call the registration API (or insert the DB record directly)
4. Verify the shell discovers and loads the remote

---

## Step 1 — Collect info

Ask the user for:
- `remote_name` — unique snake_case identifier (e.g. `acme_sales`)
- `remote_url` — where the `remoteEntry.js` will be served (e.g. `https://sales.acme.internal/remoteEntry.js`)
- `route_path` — path in shell (e.g. `/sales`)
- `label` — sidebar display label (e.g. `Sales`)
- `icon` — lucide-react icon name (e.g. `bar-chart-2`)
- `min_role` — minimum DashBuild role required (`viewer` | `analyst` | `app_admin`)
- Exposed pages/routes with their component file paths

---

## Step 2 — Scaffold remote vite.config.ts

Generate or update the remote app's `vite.config.ts`. It **must**:

```ts
import { federation } from '@module-federation/vite';

federation({
  name: '<remote_name>',          // must match registered remote_name exactly
  filename: 'remoteEntry.js',     // must be remoteEntry.js
  exposes: {
    './manifest': './src/manifest.ts',   // REQUIRED
    // one entry per route component:
    './<PageName>': './src/pages/<PageName>.tsx',
  },
  shared: {
    // Must include ALL of these as singletons — versions must be compatible with shell:
    react: { singleton: true, requiredVersion: '^19.0.0' },
    'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
    'react-router-dom': { singleton: true },
    '@reduxjs/toolkit': { singleton: true },
    'react-redux': { singleton: true },
  },
})
```

---

## Step 3 — Create src/manifest.ts

```ts
import type { LiveboardManifest } from '@dashbuild/shared';

export const manifest: LiveboardManifest = {
  name: '<remote_name>',
  version: '1.0.0',
  routes: [
    {
      path: '/<route>',
      component: './<PageName>',
      label: '<Label>',
      minRole: '<min_role>',
    },
  ],
  sharedDependencies: ['react', 'react-dom', 'react-router-dom', '@reduxjs/toolkit', 'react-redux'],
};
```

---

## Step 4 — Use @dashbuild/embed in the remote

The remote should install `@dashbuild/embed` and wrap chart/dashboard components:

```tsx
import { DashBuildProvider, DashBuildChart } from '@dashbuild/embed';

export default function Overview() {
  return (
    <DashBuildProvider
      baseUrl={window.__DASHBUILD_API__ ?? '/api'}
      getToken={() => window.__DASHBUILD_TOKEN__ ?? ''}
    >
      <DashBuildChart chartId="<published-chart-uuid>" height={400} />
    </DashBuildProvider>
  );
}
```

The shell injects `__DASHBUILD_API__` and `__DASHBUILD_TOKEN__` before loading remotes.

---

## Step 5 — Register the app

Option A — via API (preferred in production):
```bash
curl -X POST https://<dashbuild-host>/api/apps/register \
  -H "Authorization: Bearer <platform_admin_token>" \
  -H "Content-Type: application/json" \
  -d '{
    "remote_name": "<remote_name>",
    "remote_url": "<remote_url>",
    "route_path": "<route_path>",
    "label": "<label>",
    "icon": "<icon>",
    "min_role": "<min_role>"
  }'
```

Option B — direct DB insert (local dev):
```sql
INSERT INTO registered_apps (remote_name, remote_url, route_path, label, icon, min_role)
VALUES ('<remote_name>', '<remote_url>', '<route_path>', '<label>', '<icon>', '<min_role>');
```

---

## Step 6 — Verify

1. Shell fetches `GET /api/apps` at boot — confirm the new app appears
2. Shell's sidebar shows the new route
3. Navigate to `<route_path>` — remote loads without errors
4. Open browser console — confirm no duplicate React/Redux instances (singleton check)
5. Auth: verify RBAC gate blocks users below `min_role`

---

## Common Issues

| Symptom | Fix |
|---------|-----|
| `Shared module ... is not available for eager consumption` | Add `eager: false` or check that all shared deps match shell's versions |
| White screen on navigation | Remote's `./manifest` export is missing or malformed — validate against `LiveboardManifest` type |
| Charts show no data | `DashBuildProvider` baseUrl is wrong, or `getToken` returns empty string — check `window.__DASHBUILD_TOKEN__` is set by shell |
| CORS error loading remoteEntry.js | Remote's dev server / CDN must allow `Access-Control-Allow-Origin: *` |
| Role gate not working | `min_role` in both the manifest route AND the `registered_apps` row must agree |

---

## Checklist for Integration Teams

- [ ] `remoteEntry.js` served at the registered URL
- [ ] `./manifest` exposed and valid against `LiveboardManifest`
- [ ] All shared singletons declared with correct version ranges
- [ ] `@dashbuild/embed` installed and wrapping all chart components
- [ ] Published chart UUIDs obtained from DashBuild Studio (analyst or higher)
- [ ] Registration API call made with `platform_admin` token
- [ ] Verified in shell staging before production
