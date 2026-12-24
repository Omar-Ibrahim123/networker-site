import json,mimetypes,sys,os
from concurrent.futures import ProcessPoolExecutor
from playwright.sync_api import sync_playwright
PUB='../../cloudflare/public/'  # run from this folder
OUT='web/shots/'
EV='Spring Mixer'
def P(code,name,h,o,look='',note='',how='you',links=None):
    return dict(code=code,name=name,headline=h,org=o,lookingFor=look,note=note,how=how,savedAt=1766500000000,links=links or {'linkedin':'https://linkedin.com/in/x','website':'x','email':'a@example.com'})
priya=P('8FT5ED','Priya Nair','Product designer','Lakeshore Studio','Founders who care about design')
daniel=P('93RGHE','Daniel Osei','Analyst','Grand River Capital',how='them')
others=[P('A','Mei Tanaka','Robotics engineer','Maple Robotics',note='Wants to see the prototype'),P('B','Sam Okafor','Data analyst','Fieldnote'),P('C','Aisha Rahman','Partnerships lead','Brightpath Health',note='Coffee next week'),P('D','Lucas Meyer','Founder','Northwind Labs',how='them'),P('E','Hana Sato','Researcher','Civic Lab')]
Q=[3,7,12,16,14,18,9]
CSS='''*{animation:none!important;transition:none!important;caret-color:transparent!important}.foot{display:none!important}'''
PH=CSS+'''body{padding:62px 18px 90px!important}.addr{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:#fff;border:1px solid #D9DED9;border-radius:99px;padding:10px 26px;font:500 15px "IBM Plex Sans";color:#121A16;box-shadow:0 6px 20px rgba(18,26,22,.12)}'''
def api(state):
    def h(route):
        rq=route.request;u=rq.url
        path=u.split('nw.test')[1].split('?')[0]
        if path.startswith('/api'):
            a='stats' if 'action=stats' in u else json.loads(rq.post_data or '{}').get('action')
            if a=='connect': b=dict(status='connected',isNew=True,how='you',note='',profile=state.get('p',priya))
            elif a=='list': b=dict(contacts=state['list'])
            elif a=='note': b=dict(ok=True)
            elif a=='stats':
                n=state['n']; import time
                q0=int(time.time()//900)*900
                from datetime import datetime,timezone
                iso=lambda s:datetime.fromtimestamp(s,timezone.utc).isoformat()
                qs=[];left=n
                full=Q+[21]
                for i,v in enumerate(full):
                    qs.append(dict(at=iso(q0-900*(7-i)),n=round(v*n/100)))
                qs[-1]['n']=max(0,n-sum(x['n'] for x in qs[:-1]))
                b=dict(eventName=EV,connections=n,claimed=round(20+38*n/100) if n else 20,perQuarterHour=qs)
            elif a=='admin-report':
                import time
                b=dict(eventName=EV,firstActivity='2026-05-01T22:00:00Z',lastActivity='2026-05-02T00:00:00Z',claimed=58,connections=112,perActive=3.9,pctAtLeast3=62,busiest=dict(at='2026-05-02T00:00:00Z',n=26),views=dict(owner=60,paired=231,public=50),perQuarterHour=[dict(at='2026-05-02T0%d:00:00Z'%(i%9),n=v) for i,v in enumerate([3,8,13,17,15,20,26,10])])
            else: b={}
            return route.fulfill(status=200,content_type='application/json',body=json.dumps(b))
        f={'/s/8FT5ED':'s.html','/list':'list.html','/demo/live':'live.html','/demo/report':'report.html'}.get(path,path.strip('/'))
        fp=PUB+f
        if not os.path.exists(fp): return route.fulfill(status=404,body='')
        route.fulfill(status=200,content_type=mimetypes.guess_type(fp)[0] or 'text/plain',body=open(fp,'rb').read())
    return h
def ctx(b,w,h,s,state,scheme='light'):
    c=b.new_context(viewport=dict(width=w,height=h),device_scale_factor=s,color_scheme=scheme)
    c.route('**/nw.test/**',api(state))
    c.add_init_script("localStorage.setItem('nw_me_v1',JSON.stringify({code:'93RGHE',key:'k'}));sessionStorage.setItem('nw_admin_v1','k')")
    return c
def go(p,path,css):
    p.goto('http://nw.test'+path); p.wait_for_load_state('networkidle'); p.add_style_tag(content=css); p.evaluate('document.fonts.ready')
ADDR="""()=>{const a=document.createElement('div');a.className='addr';a.textContent='net-worker.ca';document.body.appendChild(a);
document.querySelectorAll('.eyebrow').forEach(e=>{if(/prototype/i.test(e.textContent))e.textContent='%s'});
document.querySelectorAll('.how').forEach(e=>e.textContent=e.textContent.split(' \\u00b7 ')[0])}"""%EV
def phones(_):
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        c=ctx(b,390,844,2.6,{}) ;p=c.new_page(); go(p,'/s/8FT5ED',PH); p.evaluate(ADDR)
        p.screenshot(path=OUT+'connected.png')
        y=p.evaluate("document.getElementById('note').getBoundingClientRect().top"); pass
        # scroll so the note is visible
        p.evaluate("()=>{document.body.style.paddingBottom='400px';window.scrollTo(0,Math.max(0,document.getElementById('note').getBoundingClientRect().top-430))}")
        T='Send her the deck on Monday'
        for i in range(len(T)+1):
            p.evaluate("t=>{const n=document.getElementById('note');n.value=t;n.style.borderColor='#F2C230';n.style.boxShadow='0 0 0 4px rgba(242,194,48,.3)';document.getElementById('notestatus').textContent=t.length==27?'Note saved. Only you can see it.':(t.length?'Saving\u2026':'Only you can see this note.')}",T[:i])
            p.screenshot(path=OUT+f'note_{i:02d}.png')
        for nm,l in (('list_before',others[1:4]),('list_after',[daniel]+others[1:4]),('list_full',[dict(priya,note=T)]+others)):
            c=ctx(b,390,844,2.6,{'list':l}); p=c.new_page(); go(p,'/list',PH); p.evaluate(ADDR); p.screenshot(path=OUT+nm+'.png')
        c=ctx(b,900,1165,2,{}); p=c.new_page(); go(p,'/demo/report',CSS+'.noprint,#when,details,.axis{display:none!important}body{padding:48px!important;background:#fff!important}.kpi:nth-child(5){display:none!important}.kpis{grid-template-columns:1fr 1fr 1fr!important}')
        p.screenshot(path=OUT+'report.png'); b.close()
LC=CSS+'.fs,.axis{display:none!important}'
LJ="()=>{document.getElementById('thisqlabel').textContent='connections in this 15 minutes'}"
def live(r):
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome')
        for n in r:
            c=ctx(b,1600,900,1.2,{'n':n},'dark'); 
            p=c.new_page(); p.emulate_media(reduced_motion='reduce'); go(p,'/demo/live',LC); p.evaluate(LJ); p.wait_for_timeout(60)
            p.screenshot(path=OUT+f'live_{n:03d}.jpg',type='jpeg',quality=92)
            if n==100:
                p.evaluate("()=>{document.getElementById('celebratesub').textContent='100 connections made';document.getElementById('celebrate').classList.add('show')}"); p.screenshot(path=OUT+'live_goal.jpg',type='jpeg',quality=92)
            c.close()
        b.close()
if __name__=='__main__':
    with ProcessPoolExecutor(9) as ex:
        fs=[ex.submit(phones,0)]+[ex.submit(live,list(range(k,101,8))) for k in range(8)]
        for f in fs: f.result()
    print(len(os.listdir(OUT)))
