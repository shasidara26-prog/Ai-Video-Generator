from PIL import Image,ImageDraw,ImageFont
from functools import lru_cache
import sys,math
@lru_cache(None)
def font(size,k):
 return ImageFont.truetype(['LiberationSans-Bold.ttf','LiberationSans-Regular.ttf','DejaVuSansMono-Bold.ttf'][k],size)
navy='#102942';green='#007950';lime='#bdff75';bg='#f2f4ea';white='#ffffff';pale='#d4f6de'
base=Image.new('RGB',(1080,1920),bg)
d=ImageDraw.Draw(base)
for x in range(0,1080,42):
 for y in range(0,1920,42):d.ellipse((x,y,x+3,y+3),'#cedbd3')
def txt(x,y,s,n,c=navy,k=0,a='mm',w=885):
 while font(n,k).getlength(s)>w:n-=1
 d.text((x,y),s,fill=c,font=font(n,k),anchor=a)
def box(x,y,X,Y,c,r=24,o=None,b=3):d.rounded_rectangle((x,y,X,Y),r,c,o,b)
def ease(v):
 v=min(1,max(0,v));return v*v*(3-2*v)
def p(start,dur=.5):return ease((t-start)/dur)
def pointer(x,y):
 pts=[(x+i,y+j) for i,j in [(0,0),(7,75),(25,57),(46,89),(61,79),(40,47),(66,44),(0,0)]]
 d.polygon(pts,navy);d.line(pts,white,5)
import json,textwrap,bisect,subprocess,os
data=json.load(open('output/timing.json'))
starts=[0]+data['starts'][1:]+[data['end']]
marks=[0,3.85,7.65,11.95,15.95,19.95,24.5,28.4,32.1,36.8,39.2,42]
captions=[]
for mark,line in zip(marks,data['lines']):
 words=line.split()
 split=min(range(1,len(words)), key=lambda j: abs(len(' '.join(words[:j]))-len(' '.join(words[j:])))) if len(words)>1 else 1
 parts=[' '.join(words[:split]),' '.join(words[split:])] if len(line)>31 else [line]
 captions.append((mark,parts[0],' '.join(parts[1:])))
def frame(time):
 global d,t
 i=bisect.bisect_right(starts,time)-1
 t=marks[i]+(time-starts[i])/(starts[i+1]-starts[i])*(marks[i+1]-marks[i]);im=base.copy();d=ImageDraw.Draw(im)
 phase=sum(t>=v for v in [7.65,11.95,15.95,19.95,24.5,28.4,32.1,36.8])
 box(85,145,145,205,green,14);txt(115,175,'X',42,white)
 txt(168,175,'EXCEL   /   VBA',33,green,2,'lm')
 txt(970,175,'01   •   BASICS',28,navy,2,'rm')
 titles=['One macro.','Open the editor','Add a module','Name the macro','Which cells?','What changes?','Close the macro','Run it','Three bold headers']
 txt(540,322,titles[phase],100,w=916)
 sub=['Three bold headers.','Excel desktop  /  Windows','Insert  →  Module','BoldHeaders','A1  →  C1','Font.Bold = True','End Sub','Press F5','Same data.'][phase]
 txt(540,427,sub,64,green)
 y=int(605-65*p(7.3)+8*math.sin(2*t)*(1-p(7)))
 box(80,y+12,1000,y+452,'#cbd7cf',32)
 box(80,y,1000,y+440,white,32,navy,4)
 box(82,y+2,998,y+79,green,28);d.rectangle((82,y+40,998,y+79),green)
 txt(122,y+41,'Weekly sales',39,white,0,'lm')
 txt(946,y+41,'Sheet 1',30,white,2,'rm')
 d.rectangle((84,y+79,996,y+140),'#e3ece7')
 strong=t>=37.55
 q=p(.65,1.7)*(1-p(5.5)) + p(20.75,2.2)*(1-p(31.9))+p(37.15,.4)
 if q>0:d.rectangle((164,y+140,164+830*q,y+214),lime if strong else pale)
 for i,row in enumerate([['Item','Units','Sales'],['Tea','18','$54'],['Coffee','24','$96'],['Juice','12','$60']]):
  yy=y+140+74*i
  d.line((84,yy,996,yy),'#c8d6d3',3)
  txt(124,yy+37,str(i+1),29,green)
  for j,s in enumerate(row):
   x=164+j*277
   if not i:
    d.line((x,y+80,x,y+436),'#c8d6d3',3);txt(x+138,y+110,'ABC'[j],30,green)
   txt(x+138,yy+37,s,45 if not i else 39,navy,0 if strong and not i else 1)
 if q>0:
  X=164+830*q
  d.rectangle((164,y+140,X,y+214),outline=green,width=6);d.rectangle((X-9,y+206,X+6,y+221),green)
 if phase==0:
  box(165,1130,915,1320,navy,36)
  txt(540,1190,'VBA',67,lime,2)
  txt(540,1268,'Visual Basic for Applications',44,white)
  pointer(218+706*p(.65,1.7),y+194+94*p(3))
 elif phase==1:
  for i,s in enumerate(['Alt','F11']):
   x=231+i*355;dy=int(14*(p(9.7+i*.48,.13)-p(10.6+i*.48,.18)))
   box(x,1120,x+257,1288,navy);box(x,1100+dy,x+257,1270+dy,lime if dy else white,24,navy,4);txt(x+128,1184+dy,s,80)
  txt(537,1190,'+',68)
 elif phase==2 and t<14:
  box(140,1050,940,1350,navy);txt(540,1114,'File      Edit      View      Insert',47,white)
  box(553,1168,895,1280,lime);txt(724,1224,'Module',46)
  pointer(800-72*p(12.5),1124+113*p(12.5))
 else:
  box(76,1035,1004,1385,navy,32)
  txt(116,1083,'Module1',32,'#a6bfcd',2,'lm')
  txt(956,1083,'VBA',30,lime,2,'rm')
  active=0 if phase==3 else 1 if phase in (4,5,7) else 2 if phase==6 else -1
  for i,s in enumerate(['Sub BoldHeaders()','  Range("A1:C1").Font.Bold = True','End Sub']):
   yy=1160+81*i
   if active==i:box(96,yy-35,984,yy+35,'#21495b',12)
   txt(128,yy,str(i+1),29,'#8ca9b9',2)
   n=int(len(s)*p(14+i*.56,.56))
   for j,ch in enumerate(s[:n]):
    hit=active==i and (i!=1 or (j<16 if phase==4 else j>=16))
    txt(170+j*24,yy,ch,40,lime if hit else white,2)
   if i==1 and phase==7 and int(t*3)%2:d.rectangle((555,yy-25,559,yy+25),white)
  if strong:
   box(695,1050,971,1114,lime,25);txt(833,1082,'✓  Applied',33,navy,2)
   r=140*p(37.55,.62)
   if 0<r<140:d.ellipse((800-r,y+180-r,800+r,y+180+r),outline=green,width=6)
 a,s,u=[z for z in captions if z[0]<=t][-1]
 cy=1510+int(15*(1-p(a,.2)))
 txt(522,cy+(32 if not u else 0),s,55,w=868);txt(522,cy+68,u,55,green,w=868)
 box(108,1690,972,1702,'#ceddd7',6);box(108,1690,128+844*t/42,1702,green,6)
 return im
ff=os.getenv("FFMPEG","ffmpeg")
cmd=[ff,"-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","1080x1920","-r","30","-i","-","-i","output/voice.mp3","-pix_fmt","yuv420p","-c:v","libx264","-preset","veryfast","-crf","16","-c:a","aac","-movflags","+faststart","output/VBA-India.mp4"]
with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
 for i in range(math.ceil(starts[-1]*30)):
  proc.stdin.write(frame(i/30).tobytes())
 proc.stdin.close()
 sys.exit(proc.wait())
