import "@fontsource/vt323/400.css";
import "@fontsource-variable/jetbrains-mono/wght.css"; // the wordmark only
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
