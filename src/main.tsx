import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { loadSeasonStatus } from "./services/sports/nba/data";
import "./index.css";

// Antes de dibujar nada se averigua cuál es la temporada en curso: todas las páginas parten de ahí.
loadSeasonStatus().then(() => createRoot(document.getElementById("root")!).render(<App />));
