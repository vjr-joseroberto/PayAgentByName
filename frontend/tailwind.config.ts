import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg0: '#07090F',
        bg1: '#0D111B',
        bg2: '#141A28',
        line: 'rgba(255,255,255,0.08)',
        text0: '#F2F5FA',
        text1: '#A3ACBF',
        brand: '#7C5CFF',
        brand2: '#22D3EE',
        ok: '#34D399',
        warn: '#FBBF24',
        bad: '#F87171',
      },
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Inter Tight Variable', 'Inter Tight', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        focus: '0 0 0 2px #22D3EE',
        glow: '0 20px 60px -20px rgba(124,92,255,0.35)',
      },
      borderRadius: { card: '16px', btn: '12px' },
      keyframes: {
        rise: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.35' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-3px)' }, '75%': { transform: 'translateX(3px)' } },
      },
      animation: {
        rise: 'rise 240ms cubic-bezier(.2,.8,.2,1) both',
        pulseDot: 'pulseDot 1.2s ease-in-out infinite',
        shake: 'shake 200ms ease-in-out',
      },
    },
  },
  plugins: [],
} satisfies Config;
