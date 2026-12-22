import "@fontsource/vt323/400.css";
import "@fontsource-variable/jetbrains-mono/wght.css"; // the lines around the dive title
import "@fontsource-variable/pixelify-sans/wght.css"; // the two wordmarks
import "@fontsource/jersey-25/400.css"; // the dive wordmark
import "@fontsource-variable/hanken-grotesk/wght.css"; // the two lines around the wordmark
import "./styles.css";
import "./dive.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
