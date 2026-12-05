import "maplibre-gl/dist/maplibre-gl.css";
import "./main.css";
import { createApp } from "vue";
import App from "./App.vue";

// Dynamic so the fake API is dropped from the real build entirely.
if (import.meta.env.MODE === "demo") await import("./demo");

createApp(App).mount("#app");
