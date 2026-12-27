export function SampleCup({ code }: { code: string }) {
  return (
    <svg viewBox="0 0 230 151" aria-hidden="true" className="mx-auto w-40 max-w-full">
      <defs>
        <linearGradient id="nfib">
          <stop stopColor="#a4b5b5" />
          <stop offset=".08" stopColor="#d7e2df" />
          <stop offset=".24" stopColor="#f5f8f5" />
          <stop offset=".52" stopColor="#fff" />
          <stop offset=".83" stopColor="#d2dddb" />
          <stop offset="1" stopColor="#94aaa9" />
        </linearGradient>
        <linearGradient id="nfil" x2=".12" y2="1">
          <stop stopColor="#f9fff9" />
          <stop offset=".54" stopColor="#e6f0ee" />
          <stop offset="1" stopColor="#c7d7d5" />
        </linearGradient>
        <radialGradient id="nfis">
          <stop stopColor="#164f44" stopOpacity=".35" />
          <stop offset="1" stopColor="#164f44" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nfish" x2="0" y2="1">
          <stop stopColor="#294f56" stopOpacity=".33" />
          <stop offset=".5" stopColor="#3a5b5a" stopOpacity="0" />
          <stop offset="1" stopColor="#476f6a" stopOpacity=".16" />
        </linearGradient>
      </defs>
      <ellipse cx="123" cy="128" rx="106" ry="22" fill="url(#nfis)" />
      <path d="M33 41L49 118C52 142 178 142 181 118L197 41Z" fill="url(#nfib)" stroke="#9eafaa" />
      <path d="M33 41L49 118C52 142 178 142 181 118L197 41Z" fill="url(#nfish)" />
      <path d="M49 115C53 136 177 136 181 115" fill="none" stroke="#fbfffe" strokeWidth="2" opacity=".8" />
      <path d="M23 33V45C28 78 202 78 207 45V33Z" fill="url(#nfib)" stroke="#9aadaa" />
      <ellipse cx="115" cy="33" rx="92" ry="25" fill="url(#nfil)" stroke="#ffffff" strokeWidth="2" />
      <ellipse cx="115" cy="34" rx="79" ry="18.5" fill="none" stroke="#aabeb9" strokeWidth="2" />
      <ellipse cx="115" cy="35" rx="75" ry="17" fill="#dae6e3" stroke="#fff" strokeWidth="1.5" />
      <path d="M75 71Q115 77 155 71L151 111Q115 116 79 111Z" fill="#172734" />
      <text
        x="115"
        y="103"
        fontFamily="system-ui"
        fontSize="29"
        fontWeight="700"
        letterSpacing="2"
        textAnchor="middle"
        fill="white"
      >
        {code}
      </text>
    </svg>
  );
}
