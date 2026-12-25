"""Lay a spoken take (AI or a phone recording) under the film.
voice.py film.mp4 take.mp3 out.mp4 '[[film_start, take_start, take_end], ...]'
The voice is barely processed; the music sits at one low level while someone is talking instead of bouncing on every line."""
import subprocess as sp,sys,re,json
L=float(sp.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",sys.argv[1]],capture_output=True,text=True).stdout)
film,take,out,cuts=sys.argv[1:5];C=json.loads(cuts);n=len(C)
def ff(*a):
    r=sp.run(['ffmpeg','-hide_banner','-y',*a],capture_output=True,text=True);assert r.returncode==0,r.stderr[:500]+r.stderr[-500:];return r.stderr
lufs=lambda e:float(re.findall(r'Input Integrated:\s+(-?[\d.]+)',e)[-1])
f=f'[0]aresample=48000,aformat=channel_layouts=mono,asplit={n}'+''.join(f'[i{k}]'for k in range(n))+';'
for k,(t,a,b) in enumerate(C):
    a=max(0,a-.06);b+=.15;d=b-a
    if k+1<n: assert t+d<=C[k+1][0]+.05,('overlap',k,t+d,C[k+1][0])
    f+=f'[i{k}]atrim={a}:{b},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st={d-.1}:d=0.1,adelay={round(t*1000)}[l{k}];'
f+=''.join(f'[l{k}]'for k in range(n))+f'amix={n}:normalize=0:duration=longest,highpass=f=70,acompressor=threshold=-20dB:ratio=1.8:attack=12:release=200,apad=whole_dur={L},atrim=0:{L}[o]'
ff('-i',take,'-filter_complex',f,'-map','[o]','-c:a','pcm_f32le','raw.wav')
g=-15-lufs(ff('-i','raw.wav','-af','loudnorm=print_format=summary','-f','null','-'))
ff('-i','raw.wav','-af',f'volume={g}dB,alimiter=limit=0.8:level=0','-c:a','pcm_f32le','vo.wav')
# music gain: 1 when nobody talks, 0.3 across each talking stretch; gaps under 1.6 s stay down
sp_=[]
for t,a,b in C:
    e=t+b-a
    if sp_ and t-sp_[-1][1]<1.6: sp_[-1][1]=e
    else: sp_.append([t,e])
tent='+'.join(f'clip(min((t-{s-.5})/0.5\\,({e+.9}-t)/0.9)\\,0\\,1)'for s,e in sp_)
ff('-vn','-i',film,'-af',f"asetnsamples=256,volume=-1dB,volume='1-0.7*min(1\\,{tent})':eval=frame",'-c:a','pcm_f32le','bed.wav')
ff('-i','bed.wav','-i','vo.wav','-filter_complex','[1]aformat=channel_layouts=stereo[v];[0][v]amix=2:normalize=0,alimiter=limit=0.84:level=0[o]','-map','[o]','-c:a','pcm_s24le','mix.wav')
ff('-i',film,'-i','mix.wav','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart',out)
def rms(w,t,d):return float(re.findall(r'mean_volume: (-?[\d.]+)',ff('-ss',str(t),'-t',str(d),'-i',w,'-vn','-af','highpass=f=300,lowpass=f=4000,volumedetect','-f','null','-'))[0])
print(out,'talking stretches',[[round(x,1)for x in s]for s in sp_])
for t,a,b in C:
    d=b-a;print(f'{t:5.1f}-{t+d:5.1f} voice over music {rms("vo.wav",t,d)-rms("bed.wav",t,d):+.1f} dB')
