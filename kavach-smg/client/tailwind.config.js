/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#163244',
          hover: '#1F4258',
          deep: '#102533',
        },
        gold: {
          DEFAULT: '#C99A2E',
          hover: '#B38620',
          tint: '#FAF3E1',
        },
        action: {
          DEFAULT: '#163244',
          hover: '#1F4258',
          tint: '#EEF3F5',
        },
        canvas: '#EBF1F3',
        surface: '#FFFFFF',
        pill: '#EEF3F5',
        line: '#DCE5E9',
        ink: {
          DEFAULT: '#162B3A',
          secondary: '#5B7080',
          muted: '#7C909E',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        xs: '0 1px 3px 0 rgba(15, 35, 50, 0.04)',
        card: '0 4px 20px rgba(15, 35, 50, 0.05)',
        pill: '0 2px 10px rgba(15, 35, 50, 0.05)',
      },
    },
  },
  plugins: [],
};
