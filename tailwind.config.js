/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            colors: {
                light: {
                    bg: '#F7FAF8',
                    surface: '#FFFFFF',
                    text: '#162A1E',
                    muted: '#536B5C',
                    border: '#D5E3DA'
                },
                brand: {
                    orange: '#D42426',
                    yellow: '#D97706',
                    brown: '#14532D',
                    green: '#15803D'
                }
            },
            fontFamily: {
                sans: ['Inter', 'sans-serif'],
            }
        },
    },
    plugins: [],
}
