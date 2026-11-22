import { useEffect, useState } from 'react';

/**
 * Fio de Pisca-Pisca Natalino Exclusivo da Barra Superior
 * - Percorre toda a extensão da barra de cima (de ponta a ponta), apoiado de cima para baixo,
 *   com trechos passando por trás e pela frente na barra superior.
 * - Ao mudar de uma sessão para outra (currentPath), os arcos do fio e as lâmpadas
 *   balançam com física de corda/pêndulo (onda elástica nos fios).
 */

const FESTOONS = [
    {
        id: 0,
        left: '0%',
        width: '26%',
        layer: 'front', // passa pela frente na barra
        delay: '0s',
        bulbs: [
            { x: '26%', y: '10px', color: '#EF4444', glow: 'rgba(239,68,68,0.75)', cls: 'pisca-bulb-1', angle: '6deg' },
            { x: '54%', y: '15px', color: '#FACC15', glow: 'rgba(250,204,21,0.8)', cls: 'pisca-bulb-2', angle: '-3deg' },
            { x: '80%', y: '10px', color: '#22C55E', glow: 'rgba(34,197,94,0.75)', cls: 'pisca-bulb-3', angle: '-6deg' },
        ],
    },
    {
        id: 1,
        left: '24%',
        width: '28%',
        layer: 'back', // passa mais alto / por trás e desce na borda
        delay: '0.07s',
        bulbs: [
            { x: '25%', y: '9px', color: '#38BDF8', glow: 'rgba(56,189,248,0.75)', cls: 'pisca-bulb-4', angle: '5deg' },
            { x: '52%', y: '14px', color: '#EF4444', glow: 'rgba(239,68,68,0.75)', cls: 'pisca-bulb-1', angle: '2deg' },
            { x: '78%', y: '9px', color: '#FACC15', glow: 'rgba(250,204,21,0.8)', cls: 'pisca-bulb-3', angle: '-5deg' },
        ],
    },
    {
        id: 2,
        left: '50%',
        width: '26%',
        layer: 'front',
        delay: '0.14s',
        bulbs: [
            { x: '24%', y: '10px', color: '#22C55E', glow: 'rgba(34,197,94,0.75)', cls: 'pisca-bulb-2', angle: '6deg' },
            { x: '52%', y: '15px', color: '#38BDF8', glow: 'rgba(56,189,248,0.75)', cls: 'pisca-bulb-4', angle: '-2deg' },
            { x: '80%', y: '10px', color: '#EF4444', glow: 'rgba(239,68,68,0.75)', cls: 'pisca-bulb-1', angle: '-6deg' },
        ],
    },
    {
        id: 3,
        left: '74%',
        width: '26%',
        layer: 'back',
        delay: '0.21s',
        bulbs: [
            { x: '26%', y: '9px', color: '#FACC15', glow: 'rgba(250,204,21,0.8)', cls: 'pisca-bulb-3', angle: '5deg' },
            { x: '55%', y: '14px', color: '#22C55E', glow: 'rgba(34,197,94,0.75)', cls: 'pisca-bulb-2', angle: '-3deg' },
            { x: '82%', y: '8px', color: '#EF4444', glow: 'rgba(239,68,68,0.75)', cls: 'pisca-bulb-4', angle: '-6deg' },
        ],
    },
];

const LedBulb = ({ color, glow, cls, angle = '0deg', swingKey }) => {
    return (
        <div
            key={swingKey}
            className={`pointer-events-none flex flex-col items-center origin-top bulb-pendulum-swing ${cls}`}
            style={{
                '--base-angle': angle,
                color: color,
            }}
        >
            {/* Soquete Metálico Dourado/Verde preso ao fio */}
            <div className="w-[4.5px] h-[3.5px] rounded-t-[1px] bg-gradient-to-r from-[#14532D] via-[#EAB308] to-[#14532D] shadow-2xs" />
            {/* Bulbo LED em formato de gota pendurado de cima para baixo */}
            <div
                className="w-[6.5px] h-[9.5px] rounded-b-full rounded-t-[2px] relative flex items-center justify-center"
                style={{
                    background: `radial-gradient(circle at 38% 35%, #FFFFFF 0%, ${color} 58%, ${color} 100%)`,
                    boxShadow: `0 0 8px 2px ${glow}`,
                }}
            />
        </div>
    );
};

const TopBarChristmasLights = ({ currentPath }) => {
    const [waveKey, setWaveKey] = useState(0);

    useEffect(() => {
        // Dispara a animação de balanço dos fios sempre que mudar entre as sessões
        setWaveKey((prev) => prev + 1);
    }, [currentPath]);

    return (
        <div className="pointer-events-none select-none">
            <style>
                {`
                @keyframes wireSessionBounce {
                    0% {
                        transform: scaleY(1) translateY(0px) rotate(0deg);
                    }
                    20% {
                        transform: scaleY(1.42) translateY(2px) rotate(1.8deg);
                    }
                    42% {
                        transform: scaleY(0.68) translateY(-1.5px) rotate(-1.6deg);
                    }
                    64% {
                        transform: scaleY(1.22) translateY(1px) rotate(1deg);
                    }
                    82% {
                        transform: scaleY(0.9) translateY(-0.5px) rotate(-0.5deg);
                    }
                    100% {
                        transform: scaleY(1) translateY(0px) rotate(0deg);
                    }
                }

                @keyframes wireIdleBreeze {
                    0%, 100% {
                        transform: scaleY(1) rotate(0deg);
                    }
                    50% {
                        transform: scaleY(1.07) rotate(0.4deg);
                    }
                }

                @keyframes bulbSessionSwing {
                    0% {
                        transform: rotate(var(--base-angle, 0deg));
                    }
                    20% {
                        transform: rotate(calc(var(--base-angle, 0deg) + 22deg));
                    }
                    45% {
                        transform: rotate(calc(var(--base-angle, 0deg) - 18deg));
                    }
                    68% {
                        transform: rotate(calc(var(--base-angle, 0deg) + 11deg));
                    }
                    85% {
                        transform: rotate(calc(var(--base-angle, 0deg) - 5deg));
                    }
                    100% {
                        transform: rotate(var(--base-angle, 0deg));
                    }
                }

                .wire-festoon-animate {
                    transform-origin: top center;
                    animation:
                        wireSessionBounce 0.95s cubic-bezier(0.34, 1.56, 0.64, 1) var(--festoon-delay, 0s) forwards,
                        wireIdleBreeze 3.2s ease-in-out 1s infinite;
                }

                .bulb-pendulum-swing {
                    animation: bulbSessionSwing 1.05s cubic-bezier(0.36, 0.07, 0.19, 0.97) var(--festoon-delay, 0s) forwards;
                }
                `}
            </style>

            {FESTOONS.map((festoon) => (
                <div
                    key={`${festoon.id}-${waveKey}`}
                    style={{
                        left: festoon.left,
                        width: festoon.width,
                        '--festoon-delay': festoon.delay,
                    }}
                    className={`absolute top-0 h-7 wire-festoon-animate ${
                        festoon.layer === 'front' ? 'z-30' : 'z-10 opacity-90'
                    }`}
                >
                    {/* Fio curvo apoiado de cima para baixo */}
                    <svg
                        viewBox="0 0 120 24"
                        preserveAspectRatio="none"
                        className="w-full h-full overflow-visible"
                        fill="none"
                    >
                        {/* Sombra suave do fio */}
                        <path
                            d="M 0 1 Q 60 22, 120 1"
                            stroke="rgba(0,0,0,0.1)"
                            strokeWidth="2"
                            strokeLinecap="round"
                        />
                        {/* Fio Verde-Pinheiro fino e nítido */}
                        <path
                            d="M 0 0 Q 60 20, 120 0"
                            stroke="#14532D"
                            strokeWidth="1.4"
                            strokeLinecap="round"
                        />
                    </svg>

                    {/* Lâmpadas LED penduradas neste arco do fio */}
                    {festoon.bulbs.map((b, idx) => (
                        <div
                            key={idx}
                            className="absolute"
                            style={{ left: b.x, top: b.y }}
                        >
                            <LedBulb
                                color={b.color}
                                glow={b.glow}
                                cls={b.cls}
                                angle={b.angle}
                                swingKey={`${waveKey}-${idx}`}
                            />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
};

export default TopBarChristmasLights;
