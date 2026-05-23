import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        app: {
          bg: "var(--bg)",
          surface: "var(--surface)",
          text: "var(--text)",
          muted: "var(--muted)",
          primary: "var(--primary)",
          danger: "var(--danger)",
          border: "var(--border)"
        }
      },
      borderRadius: {
        app: "8px"
      },
      boxShadow: {
        soft: "0 14px 30px rgba(17, 24, 39, 0.08)"
      }
    }
  },
  plugins: []
};

export default config;
