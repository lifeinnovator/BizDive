
import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const serviceNeutrals = {
  '50': 'hsl(var(--slate-50))',
  '100': 'hsl(var(--slate-100))',
  '200': 'hsl(var(--slate-200))',
  '300': 'hsl(var(--slate-300))',
  '400': 'hsl(var(--slate-400))',
  '500': 'hsl(var(--slate-500))',
  '600': 'hsl(var(--slate-600))',
  '700': 'hsl(var(--slate-700))',
  '800': 'hsl(var(--slate-800))',
  '900': 'hsl(var(--slate-900))',
  '950': 'hsl(var(--slate-950))'
};

const config: Config = {
    darkMode: ["class"],
    content: [
        "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    prefix: "",
    theme: {
    	container: {
    		center: true,
    		padding: '2rem',
    		screens: {
    			'2xl': '1400px'
    		}
    	},
    	extend: {
    		fontFamily: {
    			sans: [
                    'Pretendard Local',
    				'Pretendard',
    				'-apple-system',
    				'BlinkMacSystemFont',
    				'system-ui',
    				'sans-serif'
    			]
    		},
    		colors: {
    			border: 'hsl(var(--border))',
    			input: 'hsl(var(--input))',
    			ring: 'hsl(var(--ring))',
    			background: 'hsl(var(--background))',
    			foreground: 'hsl(var(--foreground))',
    			primary: {
    				DEFAULT: 'hsl(var(--primary))',
    				foreground: 'hsl(var(--primary-foreground))'
    			},
    			secondary: {
    				DEFAULT: 'hsl(var(--secondary))',
    				foreground: 'hsl(var(--secondary-foreground))'
    			},
    			destructive: {
    				DEFAULT: 'hsl(var(--destructive))',
    				foreground: 'hsl(var(--destructive-foreground))'
    			},
    			muted: {
    				DEFAULT: 'hsl(var(--muted))',
    				foreground: 'hsl(var(--muted-foreground))'
    			},
    			accent: {
    				DEFAULT: 'hsl(var(--accent))',
    				foreground: 'hsl(var(--accent-foreground))'
    			},
    			popover: {
    				DEFAULT: 'hsl(var(--popover))',
    				foreground: 'hsl(var(--popover-foreground))'
    			},
    			card: {
    				DEFAULT: 'hsl(var(--card))',
    				foreground: 'hsl(var(--card-foreground))'
    			},
    			sidebar: {
    				DEFAULT: 'hsl(var(--sidebar-background))',
    				foreground: 'hsl(var(--sidebar-foreground))',
    				primary: 'hsl(var(--sidebar-primary))',
    				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
    				accent: 'hsl(var(--sidebar-accent))',
    				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
    				border: 'hsl(var(--sidebar-border))',
    				ring: 'hsl(var(--sidebar-ring))'
    			},
    			indigo: {
    				'50': 'hsl(var(--indigo-50))',
    				'100': 'hsl(var(--indigo-100))',
                    '200': 'hsl(var(--indigo-200))',
                    '300': 'hsl(var(--indigo-300))',
                    '400': 'hsl(var(--indigo-400))',
    				'500': 'hsl(var(--indigo-500))',
    				'600': 'hsl(var(--indigo-600))',
                    '700': 'hsl(var(--indigo-700))',
                    '800': 'hsl(var(--indigo-800))',
                    '900': 'hsl(var(--indigo-900))',
                    '950': 'hsl(var(--indigo-950))'
    			},
    			emerald: {
    				'50': 'hsl(var(--emerald-50))',
    				'500': 'hsl(var(--emerald-500))',
    				'600': 'hsl(var(--emerald-600))'
    			},
    			amber: {
    				'50': 'hsl(var(--amber-50))',
    				'500': 'hsl(var(--amber-500))'
    			},
    			rose: {
    				'50': 'hsl(var(--rose-50))',
    				'500': 'hsl(var(--rose-500))',
    				'600': 'hsl(var(--rose-600))'
    			},
                slate: serviceNeutrals,
                gray: serviceNeutrals,
    			chart: {
    				'1': 'hsl(var(--chart-1))',
    				'2': 'hsl(var(--chart-2))',
    				'3': 'hsl(var(--chart-3))',
    				'4': 'hsl(var(--chart-4))',
    				'5': 'hsl(var(--chart-5))'
    			}
    		},
    		borderRadius: {
    			lg: 'var(--radius)',
    			md: 'calc(var(--radius) - 2px)',
    			sm: 'calc(var(--radius) - 4px)',
                '2xl': 'var(--bd-card-radius)',
    			'3xl': '1.5rem'
    		},
    		boxShadow: {
    			soft: 'var(--shadow-soft)',
    			card: 'var(--shadow-card)',
    			elevated: 'var(--shadow-elevated)'
    		},
    		keyframes: {
    			'accordion-down': {
    				from: {
    					height: '0'
    				},
    				to: {
    					height: 'var(--radix-accordion-content-height)'
    				}
    			},
    			'accordion-up': {
    				from: {
    					height: 'var(--radix-accordion-content-height)'
    				},
    				to: {
    					height: '0'
    				}
    			}
    		},
    		animation: {
    			'accordion-down': 'accordion-down 0.2s ease-out',
    			'accordion-up': 'accordion-up 0.2s ease-out'
    		}
    	}
    },
    plugins: [animate],
};
export default config;
