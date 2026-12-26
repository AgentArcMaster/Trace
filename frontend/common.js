export const $ = selector => document.querySelector(selector)
export const all = selector => [...document.querySelectorAll(selector)]
const paths = {
  focus:'M3 12h4m10 0h4M12 3v4m0 10v4M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M11 12h2',
  branch:'M6 17V7m0 10q0-5 6-5t6-5M4 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M16 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  arrow:'M4 12h16m-7-7 7 7-7 7', down:'M12 3v18m-7-7 7 7 7-7',
  pause:'M9 6v12M15 6v12', play:'M8 5v14l11-7Z',
  close:'m5 5 14 14M5 19 19 5', plus:'M12 4v16M4 12h16', minus:'M4 12h16',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  upload:'M12 16V3M6 9l6-6 6 6M4 15v5h16v-5',
  download:'M12 3v12M6 9l6 6 6-6M4 16v5h16v-5',
  back:'M20 12H4m7 7-7-7 7-7',list:'M8 5h13M8 12h13M8 19h13M3 5h.5m-.5 7h.5m-.5 7h.5',
  reset:'M4 11a8 8 0 1 1 2 6M4 4v7h7', check:'m4 13 5 5L20 6'
}
export const icon = key => `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="${key==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${key==='pause'?3:1.65}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
const logo = `<svg aria-hidden="true" viewBox="0 0 153 31" fill="currentColor">
  <path d="M7 2h29l-3 5H4zm-2 9h24l-3 5H2zm-2 9h15l-3 5H0z"/>
  <g stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" fill="none">
    <path d="M42 7h20M52 7v17M66 24V7h11q6 0 6 4.6t-6 4.6H66m10 0 8 7.8M86 24 96 7h1l10 17m-17-6h13M129 11.2c-2.6-6.5-19.6-6.9-19.6 3.9S126 26.2 129 19M152 7h-17.6v16H152m-17.6-8h16"/>
  </g></svg>`
all('[data-brand]').forEach(el=>el.innerHTML=logo)
all('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
export const money = n => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR', minimumFractionDigits:n%100?2:0}).format(n/100)
export function range(bounds) {
  const {minimum_paise:min, maximum_paise:max}=bounds
  return min===max ? money(min) : money(min)+' – '+money(max)
}
export const time = iso => new Date(iso).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})
