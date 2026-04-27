import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./authSlice";
import schemaReducer from "./schemaSlice";
import filterReducer from "./filterSlice";
import dashboardReducer from "./dashboardSlice";
import { dashbuildApi } from "./dashbuildApi";
import { configureApi } from "../lib/api";

export const store = configureStore({
  reducer: {
    auth: authReducer,
    schema: schemaReducer,
    filter: filterReducer,
    dashboard: dashboardReducer,
    [dashbuildApi.reducerPath]: dashbuildApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(dashbuildApi.middleware),
});

// Wire token getter into the api module (no circular import — api.ts has no
// import from this file; it only receives a closure).
configureApi(() => store.getState().auth.token);

// Persist auth to localStorage on every state change.
store.subscribe(() => {
  try {
    localStorage.setItem("dashbuild-auth", JSON.stringify(store.getState().auth));
  } catch {
    // quota exceeded or SSR — ignore
  }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
