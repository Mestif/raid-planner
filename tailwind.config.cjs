/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx,jsx,js}"],
  theme: {
    extend: {
      colors: {
        // Приглушённый текст на тёмном фоне: светлее стандартных gray-500/600, чтобы мелкие подписи читались (контраст ≥ 4.5:1 у gray-500).
        gray: {
          500: "#8b919c",
          600: "#6f7682"
        },
        background: "#1a1a1a",
        surface: "#252525",
        accent: {
          DEFAULT: "#3b82f6"
        }
      },
      boxShadow: {
        "soft-lg": "0 10px 25px rgba(0,0,0,0.45)"
      }
    }
  },
  plugins: []
};

