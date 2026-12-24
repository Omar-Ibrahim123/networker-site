from capture import *
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome');c=ctx(b,900,1165,2,{});p=c.new_page()
    go(p,'/demo/report',CSS+'.noprint,#when,details,.axis{display:none!important}body{padding:48px!important;background:#fff!important}.kpi:nth-child(5){display:none!important}.kpis{grid-template-columns:1fr 1fr 1fr!important}')
    r=p.evaluate("()=>{const f=s=>[...document.querySelectorAll(s)].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]});return {kpi:f('.kpi').filter(r=>r[2]),bars:f('.bars i'),chart:f('.chartbox')}}")
    json.dump(r,open('web/rects.json','w'));print(r);b.close()
