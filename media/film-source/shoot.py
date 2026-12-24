# stills:  shoot.py stills out.png N t t t ...     render: shoot.py render f0 f1 N out.mp4
import sys,os,threading,subprocess,time,base64
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from playwright.sync_api import sync_playwright
FPS=60
ff=None
class H(SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(s,*a):pass
    def do_POST(s):
        d=s.rfile.read(int(s.headers['content-length'])); ff.stdin.write(d); s.send_response(200); s.send_header('content-length','0'); s.end_headers()
def serve():
    h=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory='web')); threading.Thread(target=h.serve_forever,daemon=True).start(); return h.server_port
def page(pw,port,w=1920,h=1080):
    b=pw.chromium.launch(channel='chrome',args=['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--disable-gpu-watchdog'])
    p=b.new_page(viewport=dict(width=w,height=h)); p.on('console',lambda m:print('console',m.type,m.text[:600]) if m.type in('error','warning') else None); p.on('pageerror',lambda e:print('ERR',str(e)[:900]))
    p.goto(f'http://127.0.0.1:{port}/film.html?w={w}&h={h}'); p.wait_for_function('window.ready',timeout=90000); print(p.evaluate('gpu')); return b,p
if __name__=='__main__':
    port=serve()
    with sync_playwright() as pw:
        if sys.argv[1]=='stills':
            out,N=sys.argv[2],int(sys.argv[3]); ts=[float(x) for x in sys.argv[4:]]; b,p=page(pw,port,960,540)
            from PIL import Image; import io
            cols=4 if len(ts)>6 else 3 if len(ts)>4 else 2; ims=[]
            for t in ts:
                a=time.time(); u=p.evaluate("([t,N])=>{frame(t,N);return document.querySelector('canvas').toDataURL('image/png')}",[t,N]); ims.append(Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGB')); print(t,round(time.time()-a,2))
            k=640 if cols>2 else 960; hh=k*9//16; W=Image.new('RGB',(cols*k,((len(ims)+cols-1)//cols)*hh))
            for i,im in enumerate(ims): W.paste(im.resize((k,hh),Image.LANCZOS),(i%cols*k,i//cols*hh))
            W.save(out)
        else:
            f0,f1,N,out=int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
            ff=subprocess.Popen([os.path.abspath('ffmpeg.exe'),'-v','error','-y','-f','image2pipe','-c:v','mjpeg','-framerate',str(FPS),'-i','-','-vf','scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv','-c:v','libx264','-preset','veryfast','-crf','8','-pix_fmt','yuv420p','-threads','6',out],stdin=subprocess.PIPE)
            b,p=page(pw,port); a=time.time(); p.set_default_timeout(0)
            for i in range(f0,f1,60):
                p.evaluate('([a,b,f,N])=>renderRange(a,b,f,N,"/f")',[i,min(f1,i+60),FPS,N]); print(i,round(time.time()-a),flush=True)
            ff.stdin.close(); print('ffmpeg',ff.wait())
        b.close()
