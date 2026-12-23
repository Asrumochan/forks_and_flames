import animate from 'tailwindcss-animate';
import typography from '@tailwindcss/typography';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // hover: styles only apply on devices that can hover, so they don't "stick" after a tap on phones.
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'ui-serif', 'Georgia', 'serif'],
        hand: ['"Caveat Variable"', 'cursive'],
      },
      colors: {
        // Accent colours come from CSS variables so the user can switch themes live.
        brand: {
          DEFAULT: 'rgb(var(--brand) / <alpha-value>)',
          2: 'rgb(var(--brand-2) / <alpha-value>)',
        },
        cream: {
          50: '#fdfbf8',
          100: '#f8f3ec',
          200: '#f1e7da',
          300: '#e6d6c1',
        },
        espresso: {
          600: '#3a322c',
          700: '#2a2420',
          800: '#1f1b18',
          900: '#171310',
          950: '#100d0b',
        },
      },
      boxShadow: {
        soft: '0 1px 2px rgba(70, 45, 20, 0.04), 0 10px 30px -12px rgba(70, 45, 20, 0.16)',
        lift: '0 2px 6px rgba(70, 45, 20, 0.06), 0 24px 48px -16px rgba(70, 45, 20, 0.28)',
        glow: '0 10px 30px -10px rgb(var(--brand) / 0.6)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        blob: {
          '0%, 100%': { transform: 'translate(0px, 0px) scale(1)' },
          '33%': { transform: 'translate(40px, -60px) scale(1.12)' },
          '66%': { transform: 'translate(-30px, 30px) scale(0.92)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        'gradient-x': {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        wiggle: {
          '0%, 100%': { transform: 'rotate(-3deg)' },
          '50%': { transform: 'rotate(3deg)' },
        },
      },
      animation: {
        blob: 'blob 22s ease-in-out infinite',
        float: 'float 4.5s ease-in-out infinite',
        'gradient-x': 'gradient-x 8s ease infinite',
        shimmer: 'shimmer 2.2s infinite',
        wiggle: 'wiggle 0.6s ease-in-out infinite',
      },
    },
  },
  plugins: [animate, typography],
};
