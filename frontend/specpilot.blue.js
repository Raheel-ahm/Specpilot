import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        stone: { ...colors.slate, 500: '#475569' },
        mist: colors.slate,
        berry: colors.blue,
        ai: '#5145A5',
        brand: {
          primary: 'rgb(var(--sp-primary) / <alpha-value>)', dark: 'rgb(var(--sp-dark) / <alpha-value>)', accent: 'rgb(var(--sp-accent) / <alpha-value>)',
          bg: 'rgb(var(--sp-bg) / <alpha-value>)', surface: 'rgb(var(--sp-surface) / <alpha-value>)', text: 'rgb(var(--sp-text) / <alpha-value>)', muted: 'rgb(var(--sp-muted) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
