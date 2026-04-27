import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiGet } from "../lib/api";
import type { ColumnMeta } from "../types";

interface SchemaState {
  tables: string[];
  columnsByTable: Record<string, ColumnMeta[]>;
  loading: boolean;
  error: string | null;
}

const initialState: SchemaState = {
  tables: [],
  columnsByTable: {},
  loading: false,
  error: null,
};

export const fetchSchema = createAsyncThunk("schema/fetchSchema", async () => {
  return apiGet<string[]>("/api/schema/tables");
});

export const fetchColumns = createAsyncThunk(
  "schema/fetchColumns",
  async (tableName: string, { getState }) => {
    // Avoid redundant fetches
    const state = getState() as { schema: SchemaState };
    if (state.schema.columnsByTable[tableName]) {
      return { tableName, columns: state.schema.columnsByTable[tableName] };
    }
    const columns = await apiGet<ColumnMeta[]>(
      `/api/schema/tables/${tableName}/columns`,
    );
    return { tableName, columns };
  },
);

const schemaSlice = createSlice({
  name: "schema",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchSchema.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchSchema.fulfilled, (state, action) => {
        state.loading = false;
        state.tables = action.payload;
      })
      .addCase(fetchSchema.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message ?? "Failed to load tables";
      })
      .addCase(fetchColumns.fulfilled, (state, action) => {
        state.columnsByTable[action.payload.tableName] =
          action.payload.columns;
      });
  },
});

export default schemaSlice.reducer;
