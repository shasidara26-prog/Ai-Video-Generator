"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { configureStore, createSlice } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { useState, type ReactNode } from "react";

const ui = createSlice({
  name: "ui",
  initialState: { details: false },
  reducers: {
    toggleDetails(state) {
      state.details = !state.details;
    },
  },
});
export const { toggleDetails } = ui.actions;
function makeStore() {
  return configureStore({ reducer: { ui: ui.reducer } });
}
export type RootState = ReturnType<ReturnType<typeof makeStore>["getState"]>;
export function Providers({ children }: { children: ReactNode }) {
  const [store] = useState(makeStore);
  const [client] = useState(() => new QueryClient());
  return (
    <Provider store={store}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Provider>
  );
}
