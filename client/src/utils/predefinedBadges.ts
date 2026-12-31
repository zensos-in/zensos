/**
 * Predefined Trust Badges Generator & Templates
 * Generates vector SVG data URIs with rich styling, crisp typography, and high-DPI clarity.
 */

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export function generateMakeInIndiaBadge(): string {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 70" width="164" height="70" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="mii-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#fffaf5"/>
    </linearGradient>
    <filter id="mii-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
  </defs>

  <rect x="2" y="2" width="160" height="66" rx="14" fill="url(#mii-bg)" stroke="#fed7aa" stroke-width="1.5" filter="url(#mii-shadow)"/>

  <!-- Make in India Lion Vector -->
  <g transform="translate(20.2, 4.5) scale(0.273)">
    <path fill="#0f172a" fill-rule="evenodd" d="M375,13.9L368,14.9L361,14.4L357,14.7L351,16.7L342,21.1L339,21.9L326,21.1L317,22.8L312,25.5L308.6,29L304.9,34L298,39.3L294.8,43L290.8,50L288.9,56L286.4,68L284.1,74L281,78.9L278.4,81L278.1,82L278.1,117L278.1,118L277,118.5L271,118.4L270.5,118L270.4,80L271,79.3L278,79.4L279,78.9L281.3,76L284.4,68L287.9,52L290.7,46L296.7,39L296,38.4L282,41.3L257,45.2L233,48.2L211,48.2L173,46.1L154,46.6L143,48.7L124,55L113,58L105,59.3L70,61.6L57,63.6L49,65.7L39,69.5L28,75.8L20.4,82L15.8,88L12.7,95L11.4,102L11.1,111L12.8,120L15.5,126L18.5,130L23,134.2L33,139.9L33.6,144L34.6,146L37,148.6L40,150.4L48,153.2L53,153.7L59,153.4L71,150.6L71.6,150L68.4,146L62,139.6L57,135.7L53,133.5L48,131.9L37,130.4L32,127.2L26.8,122L23.6,117L21.9,110L22.7,102L25.8,94L30.5,88L37,82.8L47,77.8L58,74.7L70,73.7L112,73.3L113,74L106.3,88L93.8,108L83.8,134L82.6,139L82.2,147L74,150.8L71.5,153L70.5,155L70.4,158L72.2,166L70.7,178L70.8,182L71.8,185L75.3,191L78.6,204L81,207.3L85,209.1L90,209.6L99,209.3L107,208.1L109,207.4L110.7,206L112.3,203L112.4,200L111.2,196L109,193.2L104,189.8L101,188.8L99,188.7L95,190.1L93.6,190L93.5,185L96.7,172L98.9,168L102,164.4L104,162.9L112,160.1L115,158.2L118.4,155L124,147.9L128,145.8L137,144.2L139,143.3L143,139.8L144.6,141L146.3,144L148.4,151L148.7,159L147.5,168L147.8,173L149.8,177L155,182.3L168,193.4L178,199.5L183.4,205L186,206.4L190,206.8L196,206.5L213,204.6L216,203.5L218,200.9L218.2,198L216.5,194L214,191.2L211,189.6L200,189.4L195,187.2L184,177.8L181.8,175L180.8,172L180.8,170L181.7,167L186.4,159L188.4,154L191.7,139L197,130.7L199,129.4L201,129.1L207,130.8L227,138.5L238,139.4L246,139.3L252,138.6L253.3,139L253.8,140L253.3,144L248.7,161L247.4,172L242.6,185L242.7,190L243.8,192L246.6,194L246.7,195L244.7,199L244.5,203L246,205.3L249,207.5L253,209.3L257,210.1L265,210.2L276,208.1L278,207.3L280.3,205L280.3,201L277.9,198L271,195.4L269,192.5L265.9,191L265.4,189L266.8,183L269.9,177L278.4,165L285.7,152L289.9,146L294,141.9L302,137.3L304.9,135L308,131.8L311,127.4L311.3,129L310.4,131L306.9,136L303,139.2L295.1,143L294.1,144L296.6,147L299,149.3L304,152.3L308,153.4L315,153.7L319,156.5L327.7,171L331.7,176L338.3,182L341.8,189L344,191.2L351.3,196L353.7,203L356.3,206L359,207.3L363,207.8L377,208.5L383,207.6L385.8,206L387.1,204L387.4,201L386.4,198L383.1,192L382,191.3L380,190.5L370.9,189L369.3,184L361.9,172L360.9,168L359.3,156L358.6,154L357.6,153L363,149.1L365.7,146L370,135.2L370.7,136L370.9,140L372,142.3L380.7,134L385,127.9L388.7,135L392,138.2L393,138.5L393.6,135L400,129.6L402.1,127L402.8,124L402.1,120L403,119.4L405,121.1L406,125.3L414,125.8L417,124.4L418.5,122L418.8,114L420.9,109L420.6,107L419,104.9L415,102.4L414,102.5L411,104.5L408,104.3L406.9,103L406.7,102L407.5,100L409,98.8L414,97.9L427,97.1L431,96.1L434.3,94L436,90.6L440.2,88L441.4,86L441.7,83L440.3,80L435,74.9L423.7,62L422.6,60L421.1,54L418.5,50L414.5,46L416.4,43L417.1,40L416.3,36L412,40L409,40.4L406.8,38L404.2,29L402.3,26L400,23.8L398,22.6L393,21.2L390.4,17L387,14.5L382,13.4Z M319.7,46L320,45.3L320.7,46L319.4,54L319.7,64L321.8,71L324.7,76L327.3,79L332,79.8L332.4,84L334,85.5L334.7,85L334.8,83L335.7,81L338,79.5L350,79.4L352,80.4L353.6,83L353.8,101L364.1,111L369.2,118L371.1,122L371,126.1L370.5,123L366.3,116L355,104.5L354,104.1L353.6,105L353.6,117L353,118.5L347,118.5L346.1,118L346.1,108L345,107.2L343,107.2L342.4,108L342.3,118L338,118.5L337.3,119L347.4,128L350.3,132L352.2,136L353.5,140L354.3,146L353.4,151L351.7,154L352,156.1L350,156.5L348.7,156L350.4,154L352.4,149L352.4,143L351.4,139L349.2,134L347.2,131L340,123.9L333,118.7L325,118.4L324.5,117L324.5,113L322,110.4L321.4,111L321,115.5L320,117L318,118.3L304,118.5L302.6,118L302.5,80L303,79.4L308.3,79L309,72.5L309.7,79L318,79.4L320,80.6L321,82.1L321.3,106L321.5,107L324,109.2L324.5,108L324.4,79L321.7,75L319.7,71L317.7,62L317.8,55Z M404.7,49L406,48.6L406.4,49L403,51.2L392,53.7L388,55.6L384.7,59L383,64.7L382.4,62L382.9,59L384.6,56L387,53.7L391,51.8L401,50.2Z M388.7,71L389,70.2L389.8,71L384.6,86L384.6,93L385.7,96L387.8,99L398.1,108L400.5,112L400.8,113L400,113.8L398.5,111L396,108.2L385.8,100L383.7,97L382.6,94L382.2,90L382.7,85Z M127.6,80L129,79.3L135,79.6L140,95L141,94.7L141.3,94L146,79.5L152,79.3L153.3,80L153,118.3L147,118.5L145.7,118L145.6,108L145,106L144.1,109L143,109.4L137,109.2L136,106.3L135.3,108L135.2,118L134,118.5L129,118.5L127.7,118Z M158.6,80L161,79.3L172,79.4L174,80.6L175.1,82L175.7,115L175.3,118L174,118.5L169,118.5L167,117.9L163,119.7L158,122.8L153,126.9L147,133.5L146.3,133L146.7,132L151,126.5L156,121.9L160.4,119L157,118.4L156.5,117L156.6,83Z M178.3,80L180,79.1L185,79.3L185.7,80L186,91.4L187.3,89L190.1,80L191,79.3L197,79.3L197.9,80L191.9,99L197.9,118L197,118.5L192,118.4L190.7,119L195.4,124L195,124.9L186,116.5L185,118.5L179,118.5L178.3,118Z M198.3,80L200,79.3L217,79.3L217.6,80L217.6,86L217,86.9L207.1,87L206.3,88L206.4,94L207,94.8L214,94.8L215,95L215.4,96L215,102.4L207,102.6L206.5,103L206.4,110L207,110.7L217.4,111L217.6,117L217,118.4L200,118.5L198.3,118L198.7,116L198.7,82Z M228.7,80L230,79.3L235,79.3L236.4,80L236.4,117L236,118.3L230,118.5L228.8,118Z M239.1,80L240,79.3L246,79.4L247.1,81L248.7,87L250,89.6L250.4,80L251,79.3L257,79.3L258.1,80L258.1,117L257.9,118L257,118.5L251,118.4L250.5,118L248.2,110L247,107.6L246.6,118L246,118.4L240,118.5L239.2,118Z M280.6,80L281,79.1L288,79.5L290.7,88L292,89.1L291.9,80L293,79.3L299,79.3L299.6,80L299.6,117L299,118.4L293,118.5L292.2,118L289,107.8L288.4,110L288.3,118L287,118.5L282,118.5L280.8,118Z M165,86.9L164.1,88L164.3,99L165,99.5L167,99.5L167.7,98L167.7,88L167,87Z M312,86.9L310.9,88L313,93.7L313.5,93L313.7,88L312.9,87Z M344,86.9L343,87L342.4,88L342.5,92L345,94.3L345.9,94L346.1,88L345,86.9Z M333,87.4L332.1,88L332.1,114L332.8,116L334,116.8L334.8,116L334.8,90L334.6,89Z M310,93.3L310.1,110L311,110.7L313,110.7L313.6,110L313.6,100L311,93.2Z M343,95.4L342.4,96L342.5,99L345,99.5L345.9,99L345.9,98L345.3,97Z M186,105.9L185.7,111L189,116.8L189.6,116L189.4,115L187.2,108Z M165,107.2L164.2,108L164.1,116L165,117.2L167.6,116L167.7,115L167.7,108L167,107.2Z M260.8,120L261.3,120L259.7,128L260.5,142L259.3,148L258,151.6L257.6,150L258.5,140L257.9,128L258.9,123Z"/>
  </g>
</svg>`;
  return svgToDataUrl(svg);
}

export function generateSecuredCheckoutBadge(): string {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 70" width="240" height="70">
  <defs>
    <linearGradient id="sec-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#f0fdf4"/>
    </linearGradient>
    <linearGradient id="sec-shield" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#22c55e"/>
      <stop offset="100%" stop-color="#15803d"/>
    </linearGradient>
    <filter id="sec-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
  </defs>
  
  <rect x="2" y="2" width="236" height="66" rx="14" fill="url(#sec-bg)" stroke="#bbf7d0" stroke-width="1.5" filter="url(#sec-shadow)"/>
  
  <!-- Left Shield Icon -->
  <g transform="translate(18, 14)">
    <circle cx="21" cy="21" r="20" fill="#dcfce7"/>
    <path d="M21 7l11 4.5v9c0 8.5-4.8 14.5-11 16.5-6.2-2-11-8-11-16.5v-9L21 7z" fill="url(#sec-shield)"/>
    <path d="M16 20.5l3.5 3.5 7-7" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </g>

  <!-- Typography -->
  <text x="68" y="27" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="10" font-weight="800" letter-spacing="0.8" fill="#15803d">100% SAFE &amp; SECURE</text>
  <text x="68" y="44" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="900" letter-spacing="0.4" fill="#0f172a">SECURED CHECKOUT</text>
  <text x="68" y="56" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="9" font-weight="600" fill="#64748b">256-BIT SSL ENCRYPTION</text>
</svg>`;
  return svgToDataUrl(svg);
}

export function generateCodAvailableBadge(): string {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 70" width="240" height="70">
  <defs>
    <linearGradient id="cod-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#eff6ff"/>
    </linearGradient>
    <linearGradient id="cod-icon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#1d4ed8"/>
    </linearGradient>
    <filter id="cod-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
  </defs>
  
  <rect x="2" y="2" width="236" height="66" rx="14" fill="url(#cod-bg)" stroke="#bfdbfe" stroke-width="1.5" filter="url(#cod-shadow)"/>
  
  <!-- Cash & Hand Icon -->
  <g transform="translate(18, 14)">
    <circle cx="21" cy="21" r="20" fill="#dbeafe"/>
    <!-- Banknote / Rupee Box -->
    <rect x="10" y="11" width="22" height="15" rx="3" fill="url(#cod-icon)"/>
    <circle cx="21" cy="18.5" r="3.5" fill="#ffffff"/>
    <text x="21" y="21" font-family="system-ui, sans-serif" font-size="7" font-weight="bold" fill="#1d4ed8" text-anchor="middle">₹</text>
    <!-- Hand receiving cash -->
    <path d="M8 29h8l4-2 6 1.5c1.5.4 2.5 1.8 2.5 3.3v.2H8v-3z" fill="#60a5fa"/>
  </g>

  <!-- Typography -->
  <text x="68" y="27" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="10" font-weight="800" letter-spacing="0.8" fill="#1d4ed8">PAY ON DELIVERY</text>
  <text x="68" y="44" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="900" letter-spacing="0.4" fill="#0f172a">COD AVAILABLE</text>
  <text x="68" y="56" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="9" font-weight="600" fill="#64748b">CASH / UPI AT DOORSTEP</text>
</svg>`;
  return svgToDataUrl(svg);
}

export function generateFreeShippingBadge(): string {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 70" width="240" height="70">
  <defs>
    <linearGradient id="fs-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#fdf4ff"/>
    </linearGradient>
    <linearGradient id="fs-icon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#7e22ce"/>
    </linearGradient>
    <filter id="fs-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
  </defs>
  
  <rect x="2" y="2" width="236" height="66" rx="14" fill="url(#fs-bg)" stroke="#f0abfc" stroke-width="1.5" filter="url(#fs-shadow)"/>
  
  <!-- Fast Truck Icon -->
  <g transform="translate(18, 14)">
    <circle cx="21" cy="21" r="20" fill="#f3e8ff"/>
    <g transform="translate(9, 10)">
      <!-- Truck Body -->
      <path d="M2 4h14v12H2z" fill="url(#fs-icon)"/>
      <path d="M16 7h5l3 4.5V16h-8V7z" fill="#9333ea"/>
      <!-- Speed motion lines -->
      <line x1="0" y1="6" x2="3" y2="6" stroke="#c084fc" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="-1" y1="10" x2="2" y2="10" stroke="#c084fc" stroke-width="1.5" stroke-linecap="round"/>
      <!-- Wheels -->
      <circle cx="6" cy="17" r="3" fill="#334155"/>
      <circle cx="6" cy="17" r="1" fill="#ffffff"/>
      <circle cx="19" cy="17" r="3" fill="#334155"/>
      <circle cx="19" cy="17" r="1" fill="#ffffff"/>
    </g>
  </g>

  <!-- Typography -->
  <text x="68" y="27" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="10" font-weight="800" letter-spacing="0.8" fill="#7e22ce">FAST &amp; RELIABLE</text>
  <text x="68" y="44" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="900" letter-spacing="0.4" fill="#0f172a">FREE SHIPPING</text>
  <text x="68" y="56" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="9" font-weight="600" fill="#64748b">DELIVERY ALL OVER INDIA</text>
</svg>`;
  return svgToDataUrl(svg);
}

export function generateFssaiBadge(licenseNumber = ""): string {
  const cleanLic = (licenseNumber || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  const licDisplay = cleanLic ? `Lic. No: ${cleanLic}` : "FOOD SAFETY CERTIFIED";

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 70" width="250" height="70">
  <defs>
    <linearGradient id="fssai-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#fffbeb"/>
    </linearGradient>
    <filter id="fssai-shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#0f172a" flood-opacity="0.08"/>
    </filter>
  </defs>
  
  <rect x="2" y="2" width="246" height="66" rx="14" fill="url(#fssai-bg)" stroke="#fde68a" stroke-width="1.5" filter="url(#fssai-shadow)"/>
  
  <!-- FSSAI Logo Area -->
  <g transform="translate(14, 15)">
    <rect x="0" y="0" width="54" height="40" rx="8" fill="#ffffff" stroke="#f59e0b" stroke-width="1"/>
    <g transform="translate(-2.23, 3.5) scale(0.1392)">
      <path fill="#22246a" fill-rule="evenodd" d="M143,40.5L142,41.5L135,41.5L134,42.5L131,42.5L130,43.5L128,43.5L127,44.5L125,44.5L124,45.5L123,45.5L122,46.5L119,47.5L117,49.5L116,49.5L113,52.5L112,52.5L106.5,58L106.5,59L103.5,62L102.5,65L100.5,67L100.5,68L99.5,69L99.5,71L98.5,72L98.5,73L97.5,74L97.5,76L96.5,77L96.5,80L95.5,81L95.5,83L96,83.5L108,83.5L108.5,83L108.5,79L109.5,78L109.5,73L110.5,72L110.5,68L111.5,67L111.5,64L112.5,63L112.5,62L113.5,61L114.5,58L116.5,56L116.5,55L120,51.5L121,51.5L123,49.5L124,49.5L125,48.5L127,48.5L128,47.5L137,47.5L138,48.5L140,48.5L145,51.5L154.5,42L154,41.5L149,41.5L148,40.5Z M77,84.5L76.5,85L76.5,90L77,90.5L93,90.5L93.5,91L93.5,96L92.5,97L92.5,101L91.5,102L91.5,107L90.5,108L90.5,112L89.5,113L89.5,118L88.5,119L88.5,124L87.5,125L87.5,129L86.5,130L86.5,135L85.5,136L85.5,140L84.5,141L84.5,146L83.5,147L83.5,152L82.5,153L82.5,157L81.5,158L81.5,163L80.5,164L80.5,169L79.5,170L79.5,173L78.5,174L78.5,176L77.5,177L77.5,179L76.5,180L76.5,181L75.5,182L74.5,185L72.5,187L72.5,188L71,189.5L70,189.5L68,191.5L67,191.5L64,193.5L51,193.5L50,192.5L47,192.5L46,191.5L44,191.5L43.5,193L36.5,200L37,201.5L55,201.5L56,200.5L59,200.5L60,199.5L62,199.5L63,198.5L65,198.5L66,197.5L67,197.5L69,195.5L70,195.5L72,193.5L73,193.5L78.5,188L78.5,187L82.5,183L82.5,182L83.5,181L83.5,180L85.5,178L85.5,177L88.5,172L88.5,170L90.5,167L90.5,165L91.5,164L91.5,162L92.5,161L92.5,159L93.5,158L93.5,155L94.5,154L94.5,151L95.5,150L95.5,147L96.5,146L96.5,143L97.5,142L97.5,138L98.5,137L98.5,133L99.5,132L99.5,127L100.5,126L100.5,122L101.5,121L101.5,116L102.5,115L102.5,111L103.5,110L103.5,106L104.5,105L104.5,100L105.5,99L105.5,95L106.5,94L106.5,92L106,91.5L96,91.5L94.5,90L94.5,85L94,84.5Z M144,105.5L143,106.5L139,106.5L138,107.5L136,107.5L135,108.5L134,108.5L133,109.5L130,110.5L122.5,118L122.5,119L120.5,122L120.5,125L119.5,126L119.5,130L120.5,131L120.5,134L121.5,135L121.5,136L123.5,138L123.5,139L131.5,147L131.5,148L138.5,155L138.5,156L141.5,161L141.5,166L140.5,167L140.5,169L137,172.5L136,172.5L133,174.5L126,174.5L125,173.5L122,173.5L119,171.5L117,171.5L116,170.5L115,170.5L114,169.5L111,168.5L102.5,177L103,177.5L105,177.5L106,178.5L108,178.5L109,179.5L113,179.5L114,180.5L129,180.5L130,179.5L133,179.5L134,178.5L136,178.5L137,177.5L140,176.5L142,174.5L143,174.5L147.5,170L147.5,169L149.5,167L149.5,166L150.5,165L150.5,163L151.5,162L151.5,155L150.5,154L150.5,152L149.5,151L148.5,148L144.5,144L144.5,143L139.5,138L139.5,137L131.5,128L131.5,127L130.5,126L130.5,124L129.5,123L129.5,119L130.5,118L130.5,116L134,112.5L135,112.5L138,110.5L147,110.5L148,111.5L150,111.5L154.5,116L154.5,122L155,122.5L158,122.5L158.5,122L158.5,120L159.5,119L159.5,116L160.5,115L160.5,111L161.5,110L161.5,108L161,107.5L159,107.5L158,106.5L155,106.5L154,105.5Z M205,105.5L204,106.5L200,106.5L199,107.5L198,107.5L197,108.5L195,108.5L194,109.5L193,109.5L191,111.5L190,111.5L184.5,117L184.5,118L182.5,121L182.5,123L181.5,124L181.5,132L182.5,133L182.5,135L183.5,136L183.5,137L189.5,143L189.5,144L198.5,153L198.5,154L200.5,156L200.5,157L202.5,160L202.5,163L203.5,164L202.5,165L202.5,168L201.5,169L201.5,170L199,172.5L198,172.5L197,173.5L195,173.5L194,174.5L188,174.5L187,173.5L184,173.5L183,172.5L181,172.5L180,171.5L179,171.5L174,168.5L172,168.5L167.5,173L167.5,174L164.5,177L165,177.5L167,177.5L168,178.5L170,178.5L171,179.5L175,179.5L176,180.5L190,180.5L191,179.5L194,179.5L195,178.5L197,178.5L198,177.5L199,177.5L200,176.5L203,175.5L206,172.5L207,172.5L207.5,171L210.5,168L210.5,167L212.5,164L212.5,160L213.5,159L213.5,157L212.5,156L212.5,153L211.5,152L210.5,149L208.5,147L208.5,146L204.5,142L204.5,141L199.5,136L199.5,135L194.5,130L194.5,129L192.5,127L192.5,125L191.5,124L191.5,118L192.5,117L192.5,116L197,111.5L199,111.5L200,110.5L209,110.5L210,111.5L213,112.5L215.5,115L215.5,116L216.5,117L216.5,122L217,122.5L219,122.5L220.5,121L220.5,118L221.5,117L221.5,114L222.5,113L222.5,110L223.5,109L223.5,108L223,107.5L221,107.5L220,106.5L217,106.5L216,105.5Z M284,106.5L283,107.5L277,107.5L276,108.5L273,108.5L272,109.5L270,109.5L269,110.5L268,110.5L267,111.5L266,111.5L265,112.5L262,113.5L259,116.5L258,116.5L254,120.5L253,120.5L248.5,125L248.5,126L244.5,130L244.5,131L240.5,136L240.5,137L237.5,142L237.5,144L235.5,147L235.5,150L234.5,151L234.5,154L233.5,155L233.5,168L234.5,169L234.5,172L235.5,173L236.5,176L241,180.5L243,180.5L244,181.5L249,181.5L250,180.5L253,180.5L254,179.5L257,178.5L259,176.5L260,176.5L263,173.5L264,173.5L274.5,163L274.5,162L278.5,158L278.5,157L282.5,152L283.5,149L285.5,147L286,145.5L286.5,146L286.5,150L285.5,151L285.5,155L284.5,156L284.5,160L283.5,161L283.5,165L282.5,166L282.5,174L283.5,175L283.5,177L287,180.5L289,180.5L290,181.5L294,181.5L295,180.5L298,180.5L299,179.5L300,179.5L301,178.5L302,178.5L303,177.5L306,176.5L309,173.5L310,173.5L317.5,166L317.5,165L318.5,164L318.5,161L318,160.5L317.5,162L313,166.5L312,166.5L308,170.5L307,170.5L305,172.5L304,172.5L301,174.5L298,174.5L295.5,172L295.5,164L296.5,163L296.5,159L297.5,158L297.5,154L298.5,153L298.5,150L299.5,149L299.5,145L300.5,144L300.5,140L301.5,139L301.5,135L302.5,134L302.5,131L303.5,130L303.5,126L304.5,125L304.5,121L305.5,120L305.5,116L306.5,115L306.5,111L307.5,110L307.5,108L307,107.5L303,107.5L302,106.5Z M273.5,114L274,113.5L281,113.5L282,114.5L286,114.5L287,115.5L290,115.5L291,116.5L292,116.5L292.5,117L292.5,122L291.5,123L291.5,127L290.5,128L290.5,130L289.5,131L289.5,132L288.5,133L288.5,134L287.5,135L286.5,138L284.5,140L283.5,143L281.5,145L281.5,146L279.5,148L279.5,149L276.5,152L276.5,153L271.5,158L271.5,159L263,167.5L260,168.5L258,170.5L256,170.5L255,171.5L252,171.5L248.5,169L248.5,168L247.5,167L247.5,164L246.5,163L246.5,159L247.5,158L247.5,152L248.5,151L248.5,148L249.5,147L249.5,144L250.5,143L250.5,141L251.5,140L251.5,138L254.5,133L254.5,131L256.5,129L257.5,126L258.5,125L258.5,124L260.5,122L260.5,121L264,117.5L265,117.5L267,115.5L269,115.5L270,114.5L273,114.5Z"/>
      <path fill="#ef6c29" fill-rule="evenodd" d="M96,83.5L95.5,84L95.5,90L96,90.5L382,90.5L383.5,88L383.5,87L384.5,86L384.5,84L384,83.5L108,83.5L107,84.5L106,83.5Z M366,97.5L365,98.5L363,98.5L362,99.5L359,99.5L358,100.5L356,100.5L355,101.5L353,101.5L352,102.5L350,102.5L349,103.5L347,103.5L346,104.5L344,104.5L343,105.5L340,105.5L339,106.5L337,106.5L336,107.5L334,107.5L333,108.5L331,108.5L330,109.5L328,109.5L326.5,111L326.5,113L325.5,114L326,114.5L330,114.5L331,113.5L334,113.5L335,112.5L341,112.5L344.5,116L344.5,125L343.5,126L343.5,130L342.5,131L342.5,135L341.5,136L341.5,141L340.5,142L340.5,146L339.5,147L339.5,151L338.5,152L338.5,156L337.5,157L337.5,161L336.5,162L336.5,167L335.5,168L335.5,172L334.5,173L334.5,183L335.5,184L336.5,187L340,190.5L341,190.5L342,191.5L351,191.5L352,190.5L354,190.5L355,189.5L357,189.5L358,188.5L361,187.5L366,183.5L367,183.5L370,180.5L371,180.5L374.5,177L374.5,172L374,171.5L368,177.5L367,177.5L362,181.5L360,181.5L359,182.5L354,182.5L351.5,179L351.5,171L352.5,170L352.5,166L353.5,165L353.5,162L354.5,161L354.5,157L355.5,156L355.5,152L356.5,151L356.5,147L357.5,146L357.5,142L358.5,141L358.5,137L359.5,136L359.5,132L360.5,131L360.5,127L361.5,126L361.5,122L362.5,121L362.5,118L363.5,117L363.5,113L364.5,112L364.5,108L365.5,107L365.5,103L366.5,102L366.5,98Z"/>
      <path fill="#007e3c" fill-rule="evenodd" d="M371,34.5L369.5,37L369.5,38L368.5,39L368.5,40L366.5,42L366.5,43L360.5,49L360.5,50L349.5,61L349.5,62L347.5,64L347.5,65L346.5,66L346.5,68L345.5,69L345.5,75L346.5,76L346.5,77L343,80.5L342,80.5L341.5,81L342,81.5L343,81.5L345,79.5L346,79.5L349,77.5L353,77.5L354,76.5L356,76.5L357,75.5L358,75.5L364.5,69L364.5,68L365.5,67L365.5,66L368.5,61L368.5,58L369.5,57L369.5,54L370.5,53L370.5,48L371.5,47L371.5,35Z M70,197.5L65,200.5L63,200.5L62,201.5L60,201.5L59,202.5L54,202.5L53.5,203L54,203.5L358,203.5L359.5,202L359.5,201L361.5,198L361,197.5Z"/>
      <path fill="#86451e" fill-rule="evenodd" d="M336,67.5L335,68.5L334,68.5L332.5,71L332.5,76L333.5,77L333.5,78L336,79.5L341,79.5L344.5,76L344.5,71L341,67.5Z"/>
    </g>
  </g>

  <!-- Typography -->
  <text x="76" y="25" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="9" font-weight="800" letter-spacing="0.8" fill="#d97706">STANDARDS &amp; QUALITY</text>
  <text x="76" y="42" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="900" letter-spacing="0.3" fill="#0f172a">FSSAI CERTIFIED</text>
  <text x="76" y="56" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="${cleanLic.length > 13 ? 8 : 9}" font-weight="700" fill="#003399" font-mono="true">${licDisplay}</text>
</svg>`;
  return svgToDataUrl(svg);
}

export interface PredefinedBadgeTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  badgeType: "make_in_india" | "secured_checkout" | "cod_available" | "free_shipping" | "fssai";
  hasInput?: boolean;
  inputPlaceholder?: string;
  inputLabel?: string;
}

export const PREDEFINED_BADGES: PredefinedBadgeTemplate[] = [
  {
    id: "make_in_india",
    name: "Make In India",
    description: "100% Authentic Indian-made quality assurance",
    icon: "🇮🇳",
    badgeType: "make_in_india",
  },
  {
    id: "secured_checkout",
    name: "Secured Checkout",
    description: "100% Safe 256-Bit SSL Encrypted checkout guarantee",
    icon: "🔒",
    badgeType: "secured_checkout",
  },
  {
    id: "cod_available",
    name: "COD Available",
    description: "Cash on Delivery / Pay on Delivery support",
    icon: "💵",
    badgeType: "cod_available",
  },
  {
    id: "free_shipping",
    name: "Free Shipping",
    description: "Fast and reliable free delivery across India",
    icon: "🚚",
    badgeType: "free_shipping",
  },
  {
    id: "fssai",
    name: "FSSAI Food Safety",
    description: "Official Food Safety Standards certification badge with custom license number",
    icon: "🛡️",
    badgeType: "fssai",
    hasInput: true,
    inputLabel: "14-digit FSSAI License Number",
    inputPlaceholder: "e.g. 11223344556677",
  },
];
