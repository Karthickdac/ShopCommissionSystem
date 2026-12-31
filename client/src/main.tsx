import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { initPwaInstall } from "./lib/pwa-install";

initPwaInstall();

createRoot(document.getElementById("root")!).render(<App />);
