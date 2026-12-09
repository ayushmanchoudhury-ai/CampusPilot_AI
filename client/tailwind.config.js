/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        navy: {
          950: '#050811',
          900: '#070b17',
          850: '#0b1021',
          800: '#10172b',
          700: '#17203a',
        },
      },
      boxShadow: {
        glow: '0 0 30px -10px rgba(139, 92, 246, 0.35)',
        'glow-cyan': '0 0 28px -10px rgba(6, 182, 212, 0.3)',
      },
    },
  },
  plugins: [],
};
