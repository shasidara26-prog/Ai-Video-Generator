"""Draw the solar lesson. Run at the repo root. BGRA frames on stdout."""
import cairo as C,sys,json,re,math,random
from math import sin,cos,pi
from pathlib import Path
src=Path('outputs/b1b85c9c25e2dd30')
words=[]
for name,offset in [('capture',0),('transform',7.198),('light',15.558)]:
 a=json.loads((src/(name+'.timing.json')).read_text())
 for m in re.finditer(r'\S+',''.join(a['characters'])):
  words.append((m.group(),offset+a['character_start_times_seconds'][m.start()]))
cuts=[0,6,13,18,23,28,33,36,40,44,47,50,55,59,63,67]
W,H=1080,1920
ink='081932';blue='184890';ice='eafaff';mint='52efcf';gold='ffcf4a';peach='ff865f';fog='93b9d4';sky='6bc7ff'
def rgb(col):return [v/255 for v in bytes.fromhex(col)]
def color(s,a=1):c.set_source_rgba(*rgb(s),a)
def grad(x,y,X,Y,a,b):
 g=C.LinearGradient(x,y,X,Y)
 for i,v in enumerate([a,b]):g.add_color_stop_rgb(i,*rgb(v))
 return g
def fill(s,a=1):
 if isinstance(s,str):color(s,a)
 else:c.set_source(s)
 c.fill()
def rect(x,y,w,h,s,r=0,a=1):
 c.new_path()
 if r:
  r=min(w/2,h/2,r)
  for i,(X,Y) in enumerate([(x+w-r,y+r),(x+w-r,y+h-r),(x+r,y+h-r),(x+r,y+r)]):c.arc(X,Y,r,(i-1)*pi/2,i*pi/2)
  c.close_path()
 else:c.rectangle(x,y,w,h)
 fill(s,a)
def dot(x,y,r,s,a=1):
 c.new_path();c.arc(x,y,r,0,2*pi);fill(s,a)
def glow(x,y,r,s,a):
 g=C.RadialGradient(x,y,0,x,y,r);g.add_color_stop_rgba(0,*rgb(s),a);g.add_color_stop_rgba(1,*rgb(s),0);dot(x,y,r,g)
def path(pts,s,w=0,a=1):
 c.move_to(*pts[0])
 for v in pts[1:]:c.line_to(*v)
 if w:
  color(s,a);c.set_line_width(w);c.stroke()
 else:c.close_path();fill(s,a)
def line(x,y,X,Y,s,w=6,a=1):path([(x,y),(X,Y)],s,w,a)
def font(n,b=True):
 c.select_font_face('Ubuntu',C.FONT_SLANT_NORMAL,C.FONT_WEIGHT_BOLD if b else C.FONT_WEIGHT_NORMAL);c.set_font_size(n)
def label(x,y,s,n,col=ice,b=True):
 font(n,b);l,u,w,h,_,_=c.text_extents(s);c.move_to(x-l-w/2,y-u-h/2);color(col);c.show_text(s)
def easy(x):
 x=max(0,min(1,x));return x*x*(3-2*x)
def at(x,d=.45):return easy((t-x)/d)
def local(x,y,k=1):
 c.save();c.translate(x,y);c.scale(k,k)
def sun(x,y,k):
 local(x,y,k);glow(0,0,295,gold,.33)
 for i in range(12):
  c.rotate(pi/6);r=119+6*sin(3*t+i);line(0,r,0,r+27,gold,11)
 dot(0,0,94,grad(0,-90,0,90,'fff89a','ffac31'));c.restore()
def rays(x,y,X,Y):
 for i in [-1,0,1]:
  u=x+i*55;v=X+i*93
  line(u,y,v,Y,gold,5,.25)
  f=(t*1.1+i*.31)%1
  px=u+(v-u)*f;py=y+(Y-y)*f
  glow(px,py,32,gold,.65);dot(px,py,8,'fff8ac')
def panel(x,y,k):
 local(x,y,k);c.transform(C.Matrix(1,0,-.36,1,0,0))
 rect(-245,-145,510,310,ink,14);rect(-255,-159,510,310,ice,14);rect(-246,-150,492,292,'659dde',9)
 for j in range(3):
  for i in range(5):
   a=-241+i*97;b=-145+j*96
   rect(a,b,93,90,grad(a,b,a+85,b+85,'3065c1','122b6a'),10)
   for dx in [23,46,69]:line(a+dx,b+3,a+dx,b+87,sky,1.6,.6)
   if 3.4<t<7.4:rect(a,b,93,90,mint,10,.6*max(0,1-abs(5*(t-4.25)-i-.45*j)))
 c.restore()
def lamp(x,y,k,on):
 local(x,y,k)
 if on:
  glow(0,-145,448,gold,.55*on)
  path([(-104,-105),(104,-105),(232,94),(-232,94)],gold,0,.16*on)
 rect(-11,-117,22,198,gold,8)
 rect(-84,70,168,23,'ff9650',10);rect(-63,51,126,24,gold,12)
 dot(0,-111,38,'fff6be' if on else fog)
 path([(-70,-248),(70,-248),(130,-112),(-130,-112)],grad(-100,0,115,0,'ff9d48','eb593b'))
 path([(-27,-248),(27,-248),(51,-112),(-51,-112)],gold,0,.3)
 rect(-133,-118,266,15,'ffbc60',7)
 dot(0,-254,11,gold)
 if on:
  for i in [-1,1]:
   for j in [-1,0,1]:
    l=182+8*sin(6*t);line(l*i,-175+j*70,(l+42)*i,-175+j*88,gold,10,on)
 c.restore()
def house():
 sun(274,625+10*sin(t*1.8),.88);rays(350,765,478,870)
 for i in range(2):
  x=763+sin(t*.65+i)*36-i*138;y=625+i*106
  for dx,r in [(-53,28),(-18,54),(37,39)]:dot(x+dx,y,r,'315784')
  rect(x-82,y,160,27,'315784',14)
 rect(132,1322,805,30,'07152b',15)
 rect(218,956,644,365,'f1b085',8);rect(240,982,600,320,grad(0,982,0,1302,'324677','182948'))
 rect(288,1020,180,185,ice,9);rect(299,1032,158,162,blue)
 line(378,1034,378,1192,ice,8);line(300,1113,456,1113,ice,8)
 rect(278,1220,308,82,'177575',29);rect(295,1170,128,80,mint,20);rect(430,1170,128,80,'37bcb0',20)
 rect(305,1239,257,28,'289a93',10)
 rect(646,1254,149,47,'ae604d',6)
 lamp(720,1210,.47,at(1.92,.3))
 path([(126,992),(327,776),(757,776),(951,992)],'cf5239')
 path([(136,984),(329,784),(740,784),(551,984)],peach)
 rect(114,981,849,23,'ffab6a',8)
 panel(451,879,.59)
def dots(x,y,X,Y,col,speed=1):
 line(x,y,X,Y,col,8,.35)
 for i in range(3):
  f=(t*speed+i/3)%1
  dot(x+(X-x)*f,y+(Y-y)*f,8,col)
def cells():
 sun(370,615,.82);rays(422,765,532,880);panel(531,973,1.16)
 if t>5:
  local(535,1200+80*(1-at(5)))
  dots(-240,26,240,26,mint)
  path([(239,2),(278,26),(239,50)],mint)
  label(0,111,'DC   •   ONE DIRECTION',37,mint)
  c.restore()
def socket():
 rect(116,510,850,805,grad(150,510,870,1320,'244b73','122f55'),46)
 for i in range(7):line(130+i*122,530,130+i*122,1300,ice,2,.06)
 rect(654,727,226,278,ink,33);rect(644,715,226,275,ice,33)
 dot(757,853,91,'b0d0df');dot(757,853,77,'d4ebf7')
 for y in [820,882]:dot(742,y,14,ink)
 rect(166,1183,749,49,'d97953',9);rect(165,1177,752,19,'ffba77',8)
 lamp(401,1093,.94,0)
 x=467+232*at(8.48,.72)
 c.move_to(453,1161);c.curve_to(590,1180,434,859,x-70,850);color(ink);c.set_line_width(23);c.stroke()
 for y in [820,882]:rect(x,y-9,61,18,gold,7)
 rect(x-104,824,50,54,'116579',9);rect(x-78,783,90,134,mint,16)
 for i in range(3):line(x-55+i*16,811,x-55+i*16,889,'158f85',6)
 label(752,651,'AC SOCKET',36,ice)
def inverter():
 for j in range(2):
  y=623+568*j;col=[mint,gold][j]
  rect(139,y-123,802,247,'142f54',29)
  for i in range(13):line(411+i*39,y-94,411+i*39,y+94,fog,2,.16)
  line(399,y,893,y,fog,3,.38)
  label(267,y-21,['DC','AC'][j],76,col)
  label(267,y+52,['INPUT','OUTPUT'][j],29,ice)
  f=at([10.55,12.31][j],.82)
  if f>0:
   pts=[(405+i,y-70*(sin(i*pi/114-5*t) if j else .72)) for i in range(int(480*f)+1)]
   path(pts,col,9);dot(*pts[-1],11,col)
 dots(535,747,535,808,mint,1.3)
 if t>12.25:dots(535,1006,535,1064,gold,1.3)
 rect(267,831,544,183,ink,28);rect(267,809,544,183,ice,28)
 rect(293,835,135,131,'164673',17)
 path([(367,849),(319,909),(354,909),(344,950),(399,889),(362,889)],gold)
 label(608,887,'INVERTER',52,ink)
 for i in range(7):rect(484+i*31,936,18,8,'9dbacf',4)
 dot(747,940,12,mint if t>11 else fog)
def circuit():
 f=at(16.03,.54);on=at(16.55,.28)
 if t<20.35:
  line(255,651,255,1207,sky,13);line(825,651,825,841,sky,13);line(825,967,825,1207,sky,13)
  line(255,1207,825,1207,sky,13)
  line(255,651,444,651,sky,13);line(636,651,825,651,sky,13)
  if on:
   for x,y,X,Y in [(255,651,255,1207),(825,1207,825,651),(825,651,255,651),(255,1207,825,1207)]:
    for j in range(5):
     u=(j+.5+.38*sin(6*t))/5
     dot(x+(X-x)*u,y+(Y-y)*u,10,gold,on)
  angle=-.69*(1-f)
  line(444,651,444+192*cos(angle),651+192*sin(angle),gold,22)
  for x in [444,636]:dot(x,651,27,ink);dot(x,651,17,ice)
  rect(365,1140,350,135,'215087',28);label(540,1207,'AC SUPPLY',43,ice)
  label(540,503,'CLOSED' if f==1 else 'OPEN',36,mint if f==1 else fog)
  rect(780,836,90,135,ink,15)
  dot(825,903,73,ice)
  dot(825,903,62,gold if on else ink)
  line(790,868,860,938,ink if on else ice,10)
  line(860,868,790,938,ink if on else ice,10)
  line(698,903,742,903,fog,4,.65)
 k=1+at(19.92,.44)*.41
 lamp(540,996+at(19.92,.44)*69,k,on)
 if t>=20.35:
  for i in range(3):
   path([(454+84*i+10*sin(j*.1+t*4),659-j) for j in range(96)],peach,9,at(21.85))
  label(540,505,'HEAT',43,peach if t>=21.85 else fog)
  label(540,1290,'LIGHT',43,gold)
def captions():
 active=max(i for i,(_,start) in enumerate(words) if start<=t+.035)
 k=max(i for i,v in enumerate(cuts) if v<=active)
 start,end=cuts[k:k+2]
 ids=list(range(start,end))
 font(57)
 def width(row):return sum(c.text_extents(words[i][0])[4]+15 for i in row)-15
 split=min(range(1,len(ids)),key=lambda j:max(width(ids[:j]),width(ids[j:])))
 rows=[ids] if width(ids)<823 else [ids[:split],ids[split:]]
 for j,row in enumerate(rows):
  x=527-width(row)/2;y=1525+74*j-37*(len(rows)-1)
  for i in row:
   s=words[i][0];w=c.text_extents(s)[4]
   if active==i:rect(x-6,y-56,w+12,74,mint,13)
   c.move_to(x,y);color(ink if active==i else ice);c.show_text(s);x+=w+15
scenes=[(0,'From sunlight','to lamplight',house),(3.52,'Solar cells','make DC',cells),(7.17,'The lamp','uses AC',socket),(10.25,'Converting','DC to AC',inverter),(15.52,'Complete','the circuit',circuit),(20.35,'Electricity into','light and heat',circuit)]
def scene(i,dt):
 local(dt,0)
 _,a,b,draw=scenes[i]
 label(535,288,a,88)
 label(535,391,b,98,gold)
 draw()
 c.restore()
def frame(time):
 global c,t
 t=time
 out=C.ImageSurface(C.FORMAT_RGB24,W,H);c=C.Context(out);c.set_line_cap(C.LINE_CAP_ROUND);c.set_line_join(C.LINE_JOIN_ROUND)
 rect(0,0,W,H,grad(0,0,0,1920,'102346','050f23'))
 glow(543,1010,762,'21558d',.4)
 rng=random.Random(11)
 for _ in range(103):
  x,y=rng.randint(0,1080),rng.randint(440,1390)
  dot(x,y,rng.randint(1,3),ice,.23+.16*sin(x+2*t))
 i=max(j for j,v in enumerate(scenes) if v[0]<=t+.17)
 label(537,149,'S O L A R    /    E N E R G Y',31,mint)
 f=at(scenes[i][0]-.17,.34) if i else 1
 if f<1:scene(i-1,-f*1080)
 scene(i,(1-f)*1080)
 captions()
 for j in range(6):
  x=110+143*j;rect(x,1683,128,8,'254365',4)
  s=scenes[j][0];e=scenes[j+1][0] if j<5 else 23.65
  if t>s:rect(x,1683,128*min(1,(t-s)/(e-s)),8,gold,4)
 return out
if len(sys.argv)>1:
 for i,x in enumerate([2.6,5.9,9.3,14,16,18,22.6]):frame(x).write_to_png('/tmp/reel/s%d.png'%i)
else:
 for i in range(711):
  out=frame(i/30);sys.stdout.buffer.write(out.get_data())
