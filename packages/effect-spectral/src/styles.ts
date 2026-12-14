export const styles = `
*{box-sizing:border-box}body{margin:0;background:#f7f8fc;color:#181933;font:15px/1.5 system-ui,sans-serif}
a{color:#5144b9;text-decoration:none;font-weight:600}a:hover{text-decoration:underline}button,input{font:inherit;border-radius:8px;padding:10px 16px;border:1px solid #d9dce7}button{font-weight:600;cursor:pointer;background:#5444ce;color:white;border-color:#5444ce}button:hover{background:#3827ae}
header{background:white;border-bottom:1px solid #dedfea}nav,main{width:min(100% - 36px,982px);margin:auto}nav,.heading,.tools,aside,.filters,form,.brand{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
nav{min-height:74px;font-size:14px;padding:12px 0}.brand{margin-right:auto;gap:10px;color:inherit;font-size:18px;letter-spacing:-.6px}
i{width:28px;height:28px;display:inline-block;background:repeating-linear-gradient(115deg,#5744e4 0 4px,transparent 4px 7px);border-radius:50%}
.heading,.tools,aside{justify-content:space-between}.heading{margin:52px 0 24px}small,code,.route,footer{font:13px/1.6 ui-monospace,monospace;color:#565e78;overflow-wrap:anywhere}
small{display:block}.heading small{letter-spacing:1.5px;font-size:11px;color:#5346bd;font-weight:700}h1,h2{margin:0;letter-spacing:-.028em}h1{font-size:clamp(38px,6vw,54px);line-height:1.17}h2{font-size:24px}h2 span,.filters span{color:#646982;font-size:14px}
aside{background:#eeedff;padding:20px 24px;border-radius:12px;border-left:4px solid #6455d4}aside[data-state=failed]{background:#fff0ee;border-color:#b92719}aside small{margin-top:4px}
.tools{margin:38px 0 16px}.tools form{gap:6px}.tools button{background:white;color:#4335a3;border-color:#d9dce7}.tools button:hover{background:#eeedff}input{width:235px;min-width:0;flex:1}
.filters{font-size:14px;gap:6px;margin-bottom:12px}.filters a{padding:7px 10px;border-radius:6px;color:#4b536b}.filters [aria-current=true]{background:#e6e4ff;color:#3827ae}.filters a:last-child{margin-left:auto}
article{border:1px solid #dcdfed;border-radius:12px;background:white;overflow:hidden}details+details{border-top:1px solid #e4e6ef}summary{display:grid;grid-template-columns:30% 1fr auto 20px;align-items:center;gap:15px;padding:21px;cursor:pointer;overflow-wrap:anywhere}
summary::-webkit-details-marker{display:none}summary:hover,details[open]{background:#fafaff}.route{color:#232744}b,.severity{font-size:11px;letter-spacing:.04em;border-radius:5px;padding:4px 7px;background:#e3f6f2;color:#156450}.severity{text-transform:uppercase;background:#fff1cd;color:#805000;font-weight:700}
.arrow{font-size:20px}details[open] .arrow{transform:rotate(180deg)}section{padding:0 22px 20px}section p{margin:0 0 4px}.empty{text-align:center;padding:30px}footer{padding:24px 0 44px}
:focus-visible{outline:3px solid #5640c9;outline-offset:-3px}
@media(max-width:650px){.brand{width:100%}.heading{margin:30px 0 18px;gap:8px}.heading small{font-size:10px;letter-spacing:.5px}.heading button{padding:9px 12px}.tools form{width:100%}summary{grid-template-columns:1fr auto 18px;padding:16px;gap:10px}summary span:nth-child(2){grid-column:1/-1;grid-row:2}.filters{font-size:12px}.filters a{padding:6px}.filters span{font-size:11px}aside{padding:16px}}

.coverage{padding:0;margin-top:28px}.coverage dl{display:grid;grid-template-columns:repeat(5,1fr);gap:18px;margin:12px 0;background:white;border:1px solid #dcdfed;border-radius:12px;padding:20px}
.coverage dt{font-size:13px;color:#4b536b}.coverage dd{margin:5px 0 0;font-size:18px;font-variant-numeric:tabular-nums}.coverage dd span{color:#656c82;font-size:15px}
.coverage progress{display:block;accent-color:#5640c9;width:100%;height:9px;margin-top:5px}
@media(max-width:900px){.coverage dl{grid-template-columns:repeat(2,minmax(0,1fr));padding:14px;gap:12px}.coverage dt{font-size:12px}}
.severity[data-level=error]{background:#ffe4e3;color:#9b1b12}.severity[data-level=info],.severity[data-level=hint]{background:#e9ecff;color:#434597}
`
