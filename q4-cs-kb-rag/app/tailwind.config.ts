import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#f0f2f5",
        surface: "#ffffff",
        "bg-hover": "#fafafa",
        ink: "rgba(0,0,0,0.85)",
        "ink-body": "rgba(0,0,0,0.65)",
        muted: "rgba(0,0,0,0.45)",
        line: "#d9d9d9",
        "line-light": "#f0f0f0",
        "dark-nav": "#1f1f1f",
        accent: {
          DEFAULT: "#006665",
          hover: "#26a8a6",
          active: "#005251",
          deep: "#003e3d",
          soft: "#e6f7f7",
          border: "#b3e6e5",
        },
        ok: {
          DEFAULT: "#52c41a",
          bg: "#f6ffed",
          border: "#b7eb8f",
        },
        warn: {
          DEFAULT: "#faad14",
          text: "#ad6800",
          bg: "#fffbe6",
          border: "#ffe58f",
        },
        err: {
          DEFAULT: "#f5222d",
          text: "#cf1322",
          bg: "#fff1f0",
          border: "#ffa39e",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.03), 0 1px 6px -1px rgba(0,0,0,0.02)",
        focus: "0 0 0 2px rgba(0,102,101,0.2)",
      },
    },
  },
  plugins: [],
};

export default config;
