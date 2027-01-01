import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { initPwaInstall } from "./lib/pwa-install";
import { initEnterNavigation } from "./lib/enter-navigation";

initPwaInstall();
initEnterNavigation();

createRoot(document.getElementById("root")!).render(<App />);
