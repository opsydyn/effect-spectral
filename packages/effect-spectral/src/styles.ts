export const styles = `
*{box-sizing:border-box}
:root{--ink:#181a2d;--soft:#565d74;--line:#dde0eb;--accent:#5540c8;--tint:#efedff;--mono:ui-monospace,SFMono-Regular,Consolas,monospace}
body{margin:0;background:#f7f8fc;color:var(--ink);font:15px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
a,button{display:inline-flex;align-items:center;justify-content:center;gap:8px;color:var(--accent);text-decoration:none;font-weight:600;font-size:14px;min-height:40px}
a:hover{text-decoration:underline;text-underline-offset:4px}
svg{flex:none}
button,input{font-family:inherit;border:1px solid #969cb0;border-radius:8px;padding:9px 15px;color:inherit;background:white}
button{cursor:pointer;white-space:nowrap}
button:hover{background:var(--tint)}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.skip{position:absolute;left:12px;top:-100px;background:white;padding:10px;border-radius:6px}
.skip:focus{top:8px}
header{background:#18192d}
.views{display:flex;gap:24px;border-bottom:1px solid var(--line)}
.views a{min-height:48px;color:var(--soft);border-bottom:3px solid transparent;padding-top:3px}
.views [aria-current=true]{color:var(--accent);border-color:currentColor}
.versions{display:flex;align-items:center;gap:20px;margin-left:auto}
.versions span{color:var(--soft);font-size:22px}
.versions code{font-weight:600;font-size:15px}
[role=alert]{color:#a1221e}
header nav,main,.views{width:min(1080px,100% - 64px);margin:auto}
header nav,.heading,form,.notice,.metadata,.tools,.filters,label{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header nav{min-height:66px;gap:24px}
header a{color:#e5e5fa;font-size:13px;gap:4px}
header a:focus-visible{outline-color:#bfbcff}
header svg{width:15px;height:15px}
.brand{margin-right:auto;color:white;font-size:18px;letter-spacing:-.6px;gap:10px}
.brand svg{color:#b7a6ff;width:31px;height:31px}
.heading,.tools{justify-content:space-between}
.heading{margin:34px 0 24px}
small,footer{display:block;font-size:13px;color:var(--soft)}
.heading small{font-size:14px;font-weight:600;color:var(--accent);margin-bottom:3px}
h1,h2,h3,dl,dd,p{margin:0}
h1{font-size:clamp(32px,4vw,42px);letter-spacing:-.05em;line-height:1.15}
h2{font-size:23px;letter-spacing:-.035em;scroll-margin-top:16px}
.heading form{gap:20px}
.heading button{background:var(--accent);color:white;border-color:transparent;padding:11px 18px}
.heading button:hover{background:#3827a7}
.heading form a{color:#414760}
.overview,.rows{border:1px solid var(--line);border-radius:14px;background:white;box-shadow:0 2px 4px #22224405}
.notice{padding:22px 24px;gap:16px}
.notice strong{font-size:18px;letter-spacing:-.025em}
.signal{display:grid;place-items:center;border-radius:50%;width:40px;height:40px;background:#fff0ce;color:#915006}
.signal svg{width:24px;height:24px;stroke-width:2.6}
.metadata{gap:10px;margin-top:5px}
.policy,.severity,b{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border-radius:6px;font-size:12px;font-weight:650}
.policy,[data-state=failed] .signal,.severity[data-level=error]{background:#ffe8e6;color:#a1221e}
.policy[data-pass=true],[data-state=clean] .signal,b{background:#e1f7ef;color:#04654d}
.run{margin-left:auto;font-variant-numeric:tabular-nums}
.coverage{border-top:1px solid var(--line);padding:18px 24px 24px}
.coverage h2,h3{font-size:14px;letter-spacing:-.01em}
.coverage dl{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:30px;margin-top:14px}
.coverage dt{font-size:13px;color:var(--soft)}
.coverage dd{margin-top:4px;font-size:18px;font-variant-numeric:tabular-nums}
.coverage dd span{color:var(--soft);font-size:14px}
progress{display:block;appearance:none;border:none;width:100%;height:6px;margin-top:9px;border-radius:6px;background:#ebebf5;accent-color:var(--accent)}
progress::-webkit-progress-bar{background:#ebebf5;border-radius:6px}
progress::-webkit-progress-value{background:var(--accent);border-radius:6px}
progress::-moz-progress-bar{background:var(--accent);border-radius:6px}
.tools{margin:32px 0 10px}
.tools form{flex-wrap:nowrap;gap:8px}
label{position:relative;flex:1;min-width:0;color:var(--soft)}
label svg{position:absolute;left:12px;pointer-events:none}
input{min-width:0;width:265px;max-width:100%;color:var(--ink);font-size:14px;min-height:40px;padding-left:37px}
input::placeholder{color:var(--soft)}
.filters{gap:6px;margin-bottom:12px}
.filters a{padding:6px 12px;border-radius:8px;color:var(--soft)}
.filters [aria-current=true]{background:var(--tint);color:#4631b4}
.filters .reset{margin-left:auto}
h2 span,.filters span{display:inline-block;font-size:12px;letter-spacing:0;min-width:22px;padding:2px 6px;background:#e7e9f1;border-radius:20px;text-align:center;vertical-align:middle}
[aria-current=true] span{background:#dcd7ff}
details+details{border-top:1px solid var(--line)}
summary{display:grid;grid-template-columns:25% 1fr auto 20px;align-items:center;gap:18px;padding:18px 24px;cursor:pointer;border-radius:12px}
summary:focus-visible{outline-offset:-3px}
summary::-webkit-details-marker{display:none}
summary:hover,details[open] summary{background:#f6f5ff}
summary small,.route,code,footer{font:13px/1.6 var(--mono)}
summary small{margin-top:2px}
.route{font-size:14px;font-weight:600}
b{margin-right:5px}
.severity{background:var(--tint);color:#4534a1}
.severity[data-level=warn]{background:#fff3d9;color:#82500b}
.severity:before{content:"";height:6px;width:6px;border-radius:50%;background:currentColor}
.arrow{display:flex;color:var(--soft)}
details[open] .arrow{transform:rotate(180deg)}
.advice{padding:18px 24px 22px}
.kind{display:block;color:var(--accent);font-size:12px;font-weight:700;letter-spacing:.03em;margin-bottom:3px}
.standard{margin-top:6px;text-decoration:underline;text-underline-offset:3px}
.gaps{margin-top:24px;border:1px solid var(--line);border-left:4px solid #b36110;border-radius:12px;background:white;padding:18px}
.gaps ul{list-style:none;padding:0;margin:0}
.gaps li{border-top:1px solid var(--line);padding-top:12px}
.gaps p{margin:5px 0;color:var(--soft)}
.gaps>p{margin-bottom:14px}
.advice h3{color:var(--accent)}
.advice p,.empty p{margin:4px 0 12px}
.advice dl{display:grid;grid-template-columns:auto 1fr;gap:5px 16px;color:var(--soft);font-size:13px}
.empty{text-align:center;padding:28px}
footer{padding:24px 0 44px}
.runtime-summary{border-top:1px solid var(--line);padding:14px 20px;overflow-wrap:anywhere;font-size:14px;line-height:1.6}
.past-runs{display:none;margin-top:12px;background:#f7f8fc;border-radius:8px;padding:14px;scroll-margin-top:14px}
.past-runs:target{display:block}
.past-runs ul+ul{border-top:1px solid var(--line);padding-top:10px}
.runtime-summary ul{padding-left:18px}
.consumer{overflow-wrap:anywhere}
.service-filter{padding:0 22px 16px}
.service-filter select{font:inherit;font-size:14px;color:inherit;background:white;border:1px solid #969cb0;border-radius:8px;padding:9px;min-height:40px;max-width:100%}
.service-age{font-weight:600;color:var(--soft)}
.service-age[data-age=fresh]{color:#04654d}
.service-age[data-age=stale],.service-age[data-age=future]{color:#884804}
.consumer ul{padding-left:18px}
.runtime,.trust{margin-top:20px}
.trust-source{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:0 22px 16px;font-size:14px}
.trust-source small{margin-left:auto}
.trust-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:1px;background:var(--line);border-block:1px solid var(--line)}
.trust-grid>div{background:#fafbff;padding:16px 20px;font-size:13px;line-height:1.8}
.trust-grid h3{color:var(--accent);margin-bottom:4px}
.trust-grid a{font-size:13px;margin-right:8px}
.trust-gaps{color:var(--soft);font-size:13px;padding-right:16px}
.trust-action{display:none;padding:20px;background:var(--tint);border-radius:0 0 14px 14px;font-size:14px;scroll-margin:16px}
.trust-action:target{display:block}
.trust-action code{display:block;background:var(--ink);color:white;padding:12px;border-radius:8px;user-select:all;margin:10px 0}

.runtime-head,.runtime article{padding:16px 24px;align-items:center;gap:12px}
.runtime-head{display:flex;justify-content:space-between;flex-wrap:wrap}
.runtime-head h2{font-size:19px}
.runtime article{display:grid;grid-template-columns:minmax(0,1fr) 116px minmax(0,1fr) 132px;border-top:1px solid var(--line)}
.runtime-name small{margin-top:3px}
.runtime-name p{color:var(--soft);font-size:13px}
.outcome{justify-self:start;font-size:12px;font-weight:650;border-radius:6px;background:#eff0f5;color:var(--soft);padding:4px 9px}
[data-result=passed]{background:#e1f7ef;color:#04654d}
[data-result=failed]{background:#ffe8e6;color:#a1221e}
[data-result=detected]{background:var(--tint);color:#4534a1}
.runtime-metrics{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:14px}
.runtime-metrics>div{display:flex;flex-direction:column;justify-content:space-between}
.runtime dt{color:var(--soft);font-size:12px}
.runtime dd{font-variant-numeric:tabular-nums;font-size:14px}
.runtime progress{height:4px;margin-top:4px}
.inspect{grid-column:4;justify-self:end;font-size:13px}
.runtime-warning,.runtime-empty{padding:12px 24px;border-top:1px solid var(--line)}
.runtime-warning{background:#fff3d9;color:#82500b}
.runtime-detail{display:none;grid-column:1/-1;background:#f7f8fc;border-radius:8px;padding:18px;scroll-margin-top:14px}
.runtime-detail:target{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.runtime-detail h4{margin:0 0 8px;color:var(--accent)}
.runtime-detail ol{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}
.runtime-detail li+li:before{content:"→";margin-right:8px}
.runtime-detail dl>div{display:grid;grid-template-columns:80px minmax(0,1fr);gap:10px;margin:4px 0}
.runtime-detail a{grid-column:1/-1;justify-self:start;font-size:13px}
@media(max-width:960px){
 .runtime-detail:target{grid-template-columns:1fr}
 .runtime article{grid-template-columns:1fr auto}
 .runtime-metrics{grid-column:1/-1;grid-row:2}
 .inspect{grid-column:1/-1;justify-self:start}
 .runtime-head,.runtime article{padding:14px 16px}
 .coverage dl{grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
 .versions{margin:0;width:100%;border-top:1px solid var(--line);padding-top:12px;grid-column:1/-1}
 .run{margin-left:56px;flex-basis:100%}
}
@media(max-width:700px){
 header nav,main,.views{width:calc(100% - 32px)}
 header nav{gap:12px;min-height:58px}
 header a{font-size:12px}
 header a:not(.brand) svg{display:none}
 .brand{font-size:15px;gap:6px}
 .brand svg{width:24px}
 .heading{margin:22px 0 16px}
 .notice{padding:16px}
 .notice[role=status]{display:grid;grid-template-columns:28px 1fr;align-items:start;gap:10px}
 .signal{width:28px;height:28px}
 .notice strong{font-size:16px}
 .metadata{gap:6px}
 .metadata small,.run{font-size:12px}
 .run{margin:0;grid-column:1/-1}
 .coverage{padding:16px}
 .coverage dl{grid-template-columns:repeat(2,minmax(0,1fr))}
 .coverage dt{font-size:12px}
 .tools{margin:22px 0 12px}
 .tools form,input{width:100%}
 input{font-size:16px}
 .filters{gap:4px}
 .filters a{padding:6px;font-size:13px;gap:4px}
 summary{grid-template-columns:1fr auto 18px;padding:16px;gap:10px}
 summary span:nth-child(2){grid-column:1/-1;grid-row:2}
 .advice{padding:16px}
 .advice dl{grid-template-columns:1fr}
}
@media(max-width:399px){
 .filters a{font-size:12px;padding:4px}
 .filters .reset{padding-inline:0}
 .filters span{min-width:16px;font-size:11px;padding:1px 4px}
 .brand{font-size:14px}
 header nav{gap:8px}
}
`;
