import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { installAppearance } from "./lib/appearance";
import { watchInstallPrompt } from "./lib/shortcut";
import "./fonts.css";
import "./index.css";

installAppearance();
watchInstallPrompt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
