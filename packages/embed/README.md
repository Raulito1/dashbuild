# 👀 @dashbuild/embed

Drop DashBuild charts and dashboards into any React 19 app with a single component.

## Installation

```bash
npm install @dashbuild/embed
```

## Quick start

### 1. Wrap your app with `DashBuildProvider`

```tsx
import { DashBuildProvider } from "@dashbuild/embed";

function App() {
  return (
    <DashBuildProvider
      config={{
        baseUrl: "https://your-dashbuild-bff.example.com",
        getToken: () => localStorage.getItem("peekr_token") ?? "",
        theme: "light",
      }}
    >
      <YourApp />
    </DashBuildProvider>
  );
}
```

### 2. Embed a chart by ID

```tsx
import { DashBuildChart } from "@dashbuild/embed";

function SalesPage() {
  return (
    <DashBuildChart
      chartId="abc-123"
      height={400}
      onPointClick={(point) => console.log("clicked", point)}
    />
  );
}
```

### 3. Embed a full dashboard

```tsx
import { DashBuildDashboard } from "@dashbuild/embed";
import type { Filter } from "@dashbuild/embed";

function ReportPage() {
  const filters: Filter[] = [
    { column: "REGION", op: "=", value: "EMEA", scope: "dashboard" },
  ];

  return <DashBuildDashboard dashboardId="dash-456" globalFilters={filters} />;
}
```

### 4. Fetch data yourself with `useDashBuildData`

```tsx
import { useDashBuildData } from "@dashbuild/embed";

function CustomViz({ chartId }: { chartId: string }) {
  const { data, columns, isLoading, isError, refetch } = useDashBuildData(chartId);

  if (isLoading) return <p>Loading…</p>;
  if (isError) return <button onClick={refetch}>Retry</button>;

  return (
    <ul>
      {data?.map((row, i) => <li key={i}>{JSON.stringify(row)}</li>)}
    </ul>
  );
}
```

## API

### `<DashBuildProvider config={...}>`

| Prop | Type | Description |
|------|------|-------------|
| `baseUrl` | `string` | URL of the DashBuild BFF (e.g. `https://bff.dashbuild.internal`) |
| `getToken` | `() => string \| Promise<string>` | Returns the current JWT |
| `theme` | `"light" \| "dark"` | Optional theme hint |

### `<DashBuildChart>`

| Prop | Type | Default |
|------|------|---------|
| `chartId` | `string` | required |
| `filters` | `Filter[]` | `[]` |
| `height` | `number` | `300` |
| `onPointClick` | `(point: DataPoint) => void` | — |
| `className` | `string` | — |

### `<DashBuildDashboard>`

| Prop | Type | Default |
|------|------|---------|
| `dashboardId` | `string` | required |
| `globalFilters` | `Filter[]` | `[]` |
| `className` | `string` | — |

### `useDashBuildData(chartId, filters?)`

Returns `{ data, columns, chartConfig, isLoading, isError, error, refetch }`.
