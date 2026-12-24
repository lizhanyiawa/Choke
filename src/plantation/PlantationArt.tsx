/** 立体木栅栏 + 夜晚霓虹灯串装饰条 */
export function CourtyardFenceBanner({ isNight }: { isNight: boolean }) {
  const posts = Array.from({ length: 14 }, (_, i) => i)
  const bulbs = [
    { x: 55, y: 20, c: "#d9488a", cls: "animate-fairy-a" },
    { x: 135, y: 25, c: "#3cbadb", cls: "animate-fairy-b" },
    { x: 215, y: 20, c: "#facc15", cls: "animate-fairy-a" },
    { x: 295, y: 26, c: "#d9488a", cls: "animate-fairy-b" },
    { x: 375, y: 20, c: "#4ade80", cls: "animate-fairy-a" },
    { x: 455, y: 25, c: "#3cbadb", cls: "animate-fairy-b" },
    { x: 535, y: 20, c: "#facc15", cls: "animate-fairy-a" },
    { x: 615, y: 25, c: "#d9488a", cls: "animate-fairy-b" },
    { x: 695, y: 20, c: "#3cbadb", cls: "animate-fairy-a" },
    { x: 775, y: 25, c: "#facc15", cls: "animate-fairy-b" },
  ]

  return (
    <div className="w-full overflow-hidden select-none pointer-events-none">
      <svg viewBox="0 0 840 44" preserveAspectRatio="none" className="w-full h-9 sm:h-11 block" aria-hidden="true">
        <rect x="0" y="16" width="840" height="7" rx="2" fill={isNight ? "#3f2a47" : "#a96b38"} stroke={isNight ? "#1e1226" : "#6b3e19"} strokeWidth="2" />
        <rect x="0" y="31" width="840" height="7" rx="2" fill={isNight ? "#34223b" : "#965c2e"} stroke={isNight ? "#1e1226" : "#6b3e19"} strokeWidth="2" />
        {posts.map((i) => {
          const x = 14 + i * 60
          return (
            <g key={i}>
              <path
                d={`M${x} 44 V11 L${x + 13} 3 L${x + 26} 11 V44 Z`}
                fill={isNight ? "#56395f" : "#d6975c"}
                stroke={isNight ? "#1c1024" : "#6b3e19"}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <path d={`M${x + 5} 13 V40`} stroke={isNight ? "#7d568a" : "#f3c694"} strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
              <circle cx={x + 13} cy="19" r="2" fill={isNight ? "#1f1529" : "#6b3e19"} />
              <circle cx={x + 13} cy="34" r="2" fill={isNight ? "#1f1529" : "#6b3e19"} />
            </g>
          )
        })}
        {isNight && (
          <g>
            <path d="M0 14 Q95 32 190 14 T380 14 T570 14 T760 14 L840 22" fill="none" stroke="#1e1b4b" strokeWidth="2.5" />
            {bulbs.map((b, idx) => (
              <g key={idx} className={b.cls}>
                <circle cx={b.x} cy={b.y} r="10" fill={b.c} fillOpacity="0.32" />
                <circle cx={b.x} cy={b.y} r="4.5" fill={b.c} stroke="#ffffff" strokeWidth="1.2" />
              </g>
            ))}
          </g>
        )}
      </svg>
    </div>
  )
}

/** 荒地帆布 + 交叉铁链 */
export function LockedTarpSvg() {
  return (
    <svg viewBox="0 0 220 120" className="w-full h-full absolute inset-0 pointer-events-none" preserveAspectRatio="none" aria-hidden="true">
      <path d="M8 14 Q110 4 212 16 L206 108 Q110 118 14 106 Z" fill="#78716c" fillOpacity="0.28" />
      <line x1="16" y1="18" x2="204" y2="104" stroke="#475569" strokeWidth="6" strokeDasharray="11 5" strokeLinecap="round" />
      <line x1="16" y1="18" x2="204" y2="104" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="11 5" strokeLinecap="round" />
      <line x1="204" y1="18" x2="16" y2="104" stroke="#475569" strokeWidth="6" strokeDasharray="11 5" strokeLinecap="round" />
      <line x1="204" y1="18" x2="16" y2="104" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="11 5" strokeLinecap="round" />
      <circle cx="18" cy="20" r="4.5" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
      <circle cx="202" cy="20" r="4.5" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
      <circle cx="18" cy="102" r="4.5" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
      <circle cx="202" cy="102" r="4.5" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
    </svg>
  )
}
